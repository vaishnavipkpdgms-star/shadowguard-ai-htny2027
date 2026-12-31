import {
  BypassCounterState,
  createBypassCounterState,
  markLocalNudge,
  recordRawBypassAttempt,
  resetBypassCounter,
} from '../../src/engine/bypassCounter';
import { CATEGORY_LABELS } from '../../src/engine/defaultRules';
import { runLocalMasking } from '../../src/engine/maskingEngine';
import { MaskingResult, RuleCategory } from '../../src/engine/types';
import {
  BYPASS_THRESHOLD,
  EscalationMetadataPreview,
  ExtensionSettings,
  getActiveRulesFromSettings,
  isPlaceholderNebiusUrl,
  loadExtensionSettings,
  saveExtensionSettings,
} from './shared';

/**
 * AegisMask Content Script (MV3)
 * Scoped strictly to the documented local test AI webpage.
 *
 * Security invariants:
 * - Reuses the exact tested local masking engine from src/engine/maskingEngine.ts.
 * - Never transmits raw prompts, secrets, or temporary mappings externally.
 * - Never persists raw prompts, secrets, or temporary mappings in storage.
 * - Never sends routine employee activity to the dashboard.
 */

const HOST_ID = 'aegismask-nudge-host';

let currentSettings: ExtensionSettings | null = null;
let bypassState: BypassCounterState = createBypassCounterState(BYPASS_THRESHOLD);
let allowNextSubmitOnce = false;
let pendingTarget: HTMLTextAreaElement | HTMLInputElement | null = null;
let pendingForm: HTMLFormElement | null = null;

function setExtensionIcon(state: 'active' | 'nudge' | 'alert'): void {
  try {
    void chrome.runtime.sendMessage({ type: 'SET_ICON_STATE', state });
  } catch {
    // Ignore disconnected service worker edge cases
  }
}

function findPromptField(
  form?: HTMLFormElement | null
): HTMLTextAreaElement | HTMLInputElement | null {
  if (form) {
    const inside = form.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      'textarea, input[type="text"], [data-aegis-prompt]'
    );
    if (inside) return inside;
  }
  return (
    document.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      '[data-aegis-prompt], textarea'
    ) ?? null
  );
}

function removeBanner(): void {
  const existing = document.getElementById(HOST_ID);
  if (existing) existing.remove();
}

function buildCounterBars(count: number, threshold: number, escalated: boolean): string {
  const bars: string[] = [];
  for (let i = 0; i < threshold; i += 1) {
    const filled = i < count;
    const bg = filled ? (escalated ? '#DC2626' : '#D97706') : '#E2E8F0';
    bars.push(
      `<span style="display:inline-block;width:20px;height:7px;border-radius:2px;background:${bg};"></span>`
    );
  }
  return bars.join('');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerFormSubmit(
  form: HTMLFormElement | null,
  input: HTMLTextAreaElement | HTMLInputElement | null
): void {
  allowNextSubmitOnce = true;
  if (form) {
    const submitBtn = form.querySelector<HTMLButtonElement>(
      'button[type="submit"], [data-aegis-submit]'
    );
    if (submitBtn) {
      submitBtn.click();
    } else if (typeof form.requestSubmit === 'function') {
      form.requestSubmit();
    } else {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }
  } else if (input) {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
  }
  window.setTimeout(() => {
    allowNextSubmitOnce = false;
  }, 150);
}

function showNudgeBanner(
  result: MaskingResult,
  settings: ExtensionSettings,
  escalationPreview?: EscalationMetadataPreview | null
): void {
  removeBanner();

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.position = 'fixed';
  host.style.bottom = '20px';
  host.style.right = '20px';
  host.style.zIndex = '2147483647';
  host.style.maxWidth = '440px';
  host.style.width = 'calc(100vw - 40px)';

  const shadow = host.attachShadow({ mode: 'open' });

  const isEscalated = bypassState.escalated;
  const borderColor = isEscalated ? '#FCA5A5' : '#FCD34D';
  const accentBg = isEscalated ? '#FEF2F2' : '#FFFBEB';
  const accentText = isEscalated ? '#991B1B' : '#92400E';
  const dotColor = isEscalated ? '#DC2626' : '#D97706';

  const categoryRows = Object.entries(result.categoryCounts)
    .map(
      ([cat, count]) =>
        `<span style="display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid #CBD5E1;border-radius:6px;background:#FFFFFF;font-size:11px;color:#0F172A;">
          <span>${escapeHtml(CATEGORY_LABELS[cat] ?? cat)}</span>
          <strong style="font-family:ui-monospace,monospace;color:#059669;">${count}</strong>
        </span>`
    )
    .join('');

  const nebiusPlaceholder = isPlaceholderNebiusUrl(settings.nebiusUrl);

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: "DM Sans", system-ui, -apple-system, sans-serif; }
      .card {
        background: #FFFFFF;
        border: 1px solid ${borderColor};
        border-radius: 12px;
        box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
        overflow: hidden;
        color: #0F172A;
      }
      .top {
        background: ${accentBg};
        padding: 14px 16px;
        border-bottom: 1px solid ${borderColor};
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .title {
        font-size: 13px;
        font-weight: 700;
        color: ${accentText};
        margin: 0;
        line-height: 1.35;
      }
      .subtitle {
        font-size: 12px;
        color: #334155;
        margin: 4px 0 0;
        line-height: 1.45;
      }
      .close {
        border: none;
        background: transparent;
        color: #64748B;
        font-size: 18px;
        line-height: 1;
        cursor: pointer;
        padding: 2px 4px;
      }
      .close:hover { color: #0F172A; }
      .body { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
      .cats { display: flex; flex-wrap: wrap; gap: 6px; }
      .preview {
        background: #F8FAFC;
        border: 1px solid #CBD5E1;
        border-radius: 8px;
        padding: 10px 12px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        line-height: 1.5;
        color: #0F172A;
        max-height: 100px;
        overflow-y: auto;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .meter {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        color: #475569;
      }
      .bars { display: inline-flex; align-items: center; gap: 4px; margin-left: 6px; }
      .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 2px; }
      .btn-safe {
        flex: 1;
        min-width: 150px;
        border: none;
        border-radius: 8px;
        background: #059669;
        color: #FFFFFF;
        padding: 9px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-safe:hover { background: #047857; }
      .btn-nebius {
        flex: 1;
        min-width: 165px;
        border: none;
        border-radius: 8px;
        background: #1D4ED8;
        color: #FFFFFF;
        padding: 9px 12px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-nebius:hover { background: #1E40AF; }
      .btn-bypass {
        width: 100%;
        border: 1px solid ${isEscalated ? '#FCA5A5' : '#CBD5E1'};
        border-radius: 8px;
        background: #FFFFFF;
        color: ${isEscalated ? '#DC2626' : '#64748B'};
        padding: 7px 10px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-bypass:hover {
        background: ${isEscalated ? '#FEF2F2' : '#F8FAFC'};
        color: ${isEscalated ? '#991B1B' : '#0F172A'};
      }
      .note {
        font-size: 11px;
        color: #64748B;
        line-height: 1.4;
        margin: 0;
      }
      .status-msg {
        font-size: 11px;
        font-weight: 600;
        color: #1D4ED8;
        background: #EFF6FF;
        border: 1px solid #BFDBFE;
        border-radius: 6px;
        padding: 7px 10px;
        margin: 0;
        line-height: 1.4;
      }
      .esc-box {
        font-size: 11px;
        color: #7F1D1D;
        background: #FEF2F2;
        border: 1px solid #FCA5A5;
        border-radius: 6px;
        padding: 8px 10px;
        font-family: ui-monospace, monospace;
        line-height: 1.45;
      }
    </style>
    <div class="card" role="dialog" aria-label="AegisMask Local Privacy Warning">
      <div class="top">
        <div>
          <p class="title">
            <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:${dotColor};margin-right:6px;vertical-align:middle;"></span>
            ${
              isEscalated
                ? `Strike ${bypassState.consecutiveCount}/${bypassState.threshold} — Metadata-Only Escalation`
                : 'Hey! Confidential data detected locally'
            }
          </p>
          <p class="subtitle">
            ${
              isEscalated
                ? 'Three consecutive raw bypass attempts reached. Only validated metadata (categories, counts, domain, strike count) is sent to the local dashboard — never your prompt or secrets.'
                : 'Submission paused locally. We replaced sensitive details with safe numbered placeholders.'
            }
          </p>
        </div>
        <button class="close" id="am-close" aria-label="Dismiss warning">&times;</button>
      </div>
      <div class="body">
        <div class="cats">${categoryRows}</div>
        <div class="preview">${escapeHtml(result.maskedText)}</div>
        <div class="meter">
          <span>Consecutive bypass attempts:</span>
          <span>
            <span class="bars">${buildCounterBars(
              bypassState.consecutiveCount,
              bypassState.threshold,
              isEscalated
            )}</span>
            <strong style="margin-left:6px;font-family:ui-monospace,monospace;color:#0F172A;">
              ${bypassState.consecutiveCount}/${bypassState.threshold}
            </strong>
          </span>
        </div>
        ${
          escalationPreview
            ? (() => {
                const catsSummary = Object.entries(escalationPreview.patternCounts)
                  .map(([cat, count]) => `${cat} (${count})`)
                  .join(', ');
                const statusLabel =
                  escalationPreview.deliveryStatus === 'delivered'
                    ? 'Delivered to local dashboard (metadata only)'
                    : escalationPreview.deliveryStatus === 'queued_offline'
                      ? `Queued offline — ${escalationPreview.lastDeliveryError ?? 'retry from popup when backend is online'}`
                      : 'Local preview only';
                return `<div class="esc-box"><strong>${escapeHtml(statusLabel)}</strong><br/>eventId: ${escapeHtml(escalationPreview.eventId)}<br/>domain: ${escapeHtml(escalationPreview.domain)}<br/>patterns: ${escapeHtml(catsSummary)}<br/>strikes: ${escalationPreview.strikeCount}/${bypassState.threshold}</div>`;
              })()
            : ''
        }
        <div id="am-feedback"></div>
        <div class="actions">
          <button class="btn-safe" id="am-use-safe">Use Safe Prompt</button>
          <button class="btn-nebius" id="am-nebius">Open Safely in Nebius</button>
          <button class="btn-bypass" id="am-bypass">
            ${
              isEscalated
                ? 'Proceed Unmasked (Escalated Locally)'
                : `Bypass Warning &amp; Send Raw (${bypassState.consecutiveCount + 1}/${bypassState.threshold})`
            }
          </button>
        </div>
        <p class="note">
          Processed 100% locally in ${result.executionMs}ms · Raw prompts and mappings are never stored or sent.
          ${nebiusPlaceholder ? ' Nebius URL is currently a placeholder (no API connected).' : ''}
        </p>
      </div>
    </div>
  `;

  shadow.getElementById('am-close')?.addEventListener('click', () => {
    removeBanner();
  });

  // Action 1: Use Safe Prompt (submits masked text & resets consecutive bypass counter)
  shadow.getElementById('am-use-safe')?.addEventListener('click', () => {
    void (async () => {
      if (pendingTarget) {
        pendingTarget.value = result.maskedText;
        pendingTarget.dispatchEvent(new Event('input', { bubbles: true }));
      }
      bypassState = resetBypassCounter(bypassState);
      await saveExtensionSettings({
        consecutiveBypassCount: 0,
        iconState: 'active',
        lastEscalationMetadata: null,
      });
      setExtensionIcon('active');
      removeBanner();
      triggerFormSubmit(pendingForm, pendingTarget);
    })();
  });

  // Action 2: Open Safely in Nebius (prepares masked prompt, resets bypass counter, opens configurable destination)
  shadow.getElementById('am-nebius')?.addEventListener('click', () => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(result.maskedText);
      } catch {
        // Ignore clipboard errors if blocked by browser policy
      }
      bypassState = resetBypassCounter(bypassState);
      await saveExtensionSettings({
        consecutiveBypassCount: 0,
        iconState: 'active',
        lastEscalationMetadata: null,
      });
      setExtensionIcon('active');

      const feedback = shadow.getElementById('am-feedback');
      if (isPlaceholderNebiusUrl(settings.nebiusUrl)) {
        if (feedback) {
          feedback.innerHTML = `<p class="status-msg">Safe masked prompt copied to clipboard! Nebius destination is currently a placeholder (<strong>${escapeHtml(settings.nebiusUrl)}</strong>). Configure your real enterprise URL in the extension popup when ready.</p>`;
        }
        return;
      }

      window.open(settings.nebiusUrl, '_blank', 'noopener,noreferrer');
      removeBanner();
    })();
  });

  // Explicit Bypass Test Control: increments consecutive bypass counter; escalates ONLY at Strike 3
  shadow.getElementById('am-bypass')?.addEventListener('click', () => {
    void (async () => {
      if (bypassState.escalated) {
        removeBanner();
        triggerFormSubmit(pendingForm, pendingTarget);
        return;
      }

      const step = recordRawBypassAttempt(bypassState);
      bypassState = step.nextState;

      if (step.shouldEscalate) {
        const patternCounts: Record<string, number> = {};
        const detectedPatternTypes: RuleCategory[] = [];
        for (const [cat, count] of Object.entries(result.categoryCounts)) {
          if (typeof count === 'number' && count >= 1) {
            detectedPatternTypes.push(cat as RuleCategory);
            patternCounts[cat] = count;
          }
        }

        const uniqueId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

        const rawHostname = (window.location.hostname || 'localhost').toLowerCase();
        const safeDomain =
          rawHostname === '127.0.0.1' || rawHostname === 'localhost'
            ? rawHostname
            : rawHostname.replace(/[^a-z0-9.-]/g, '') || 'localhost';

        const meta: EscalationMetadataPreview = {
          eventId: `evt-${uniqueId}`,
          timestamp: new Date().toISOString(),
          domain: safeDomain,
          detectedPatternTypes,
          patternCounts,
          strikeCount: bypassState.consecutiveCount,
          status: 'pending',
          deliveryStatus: 'local_only',
        };

        let finalMeta: EscalationMetadataPreview = meta;
        try {
          const response = (await chrome.runtime.sendMessage({
            type: 'SEND_ESCALATION_METADATA',
            payload: meta,
          })) as { metadata?: EscalationMetadataPreview } | undefined;
          if (response?.metadata) {
            finalMeta = response.metadata;
          }
        } catch {
          finalMeta = {
            ...meta,
            deliveryStatus: 'queued_offline',
            lastDeliveryError: 'Extension worker unavailable — retry from popup.',
          };
          await saveExtensionSettings({
            consecutiveBypassCount: bypassState.consecutiveCount,
            iconState: 'alert',
            lastEscalationMetadata: finalMeta,
          });
          setExtensionIcon('alert');
        }

        showNudgeBanner(result, settings, finalMeta);
      } else {
        await saveExtensionSettings({
          consecutiveBypassCount: bypassState.consecutiveCount,
          iconState: 'nudge',
        });
        setExtensionIcon('nudge');
        showNudgeBanner(result, settings, null);
      }
    })();
  });

  document.body.appendChild(host);
}

async function handlePotentialSubmit(
  event: Event,
  form: HTMLFormElement | null,
  input: HTMLTextAreaElement | HTMLInputElement | null
): Promise<void> {
  if (allowNextSubmitOnce) return;
  if (!input) return;

  const text = input.value ?? '';
  if (!text.trim()) return;

  const settings = currentSettings ?? (await loadExtensionSettings());
  currentSettings = settings;

  if (!settings.enabled) {
    return;
  }

  bypassState = {
    ...bypassState,
    consecutiveCount: settings.consecutiveBypassCount,
    escalated: settings.consecutiveBypassCount >= bypassState.threshold,
    iconState: settings.iconState,
  };

  const activeRules = getActiveRulesFromSettings(settings);
  const result = runLocalMasking(text, activeRules);

  if (!result.hasSensitiveData) {
    // Routine clean prompt: do nothing, do not log, do not report to dashboard
    if (bypassState.iconState !== 'active' && bypassState.consecutiveCount === 0) {
      setExtensionIcon('active');
    }
    return;
  }

  event.preventDefault();
  event.stopImmediatePropagation();

  pendingTarget = input;
  pendingForm = form;

  bypassState = markLocalNudge(bypassState);
  await saveExtensionSettings({ iconState: bypassState.iconState });
  setExtensionIcon(bypassState.iconState);

  showNudgeBanner(result, settings, settings.lastEscalationMetadata);
}

// Intercept form submissions in capture phase before host page handlers run
document.addEventListener(
  'submit',
  (event) => {
    const form = event.target instanceof HTMLFormElement ? event.target : null;
    const input = findPromptField(form);
    void handlePotentialSubmit(event, form, input);
  },
  true
);

// Intercept Enter key submission inside prompt textareas
document.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const target = event.target;
    if (
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement && target.hasAttribute('data-aegis-prompt'))
    ) {
      const form = target.closest('form');
      void handlePotentialSubmit(event, form, target);
    }
  },
  true
);

// Keep settings synchronized when changed from popup
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if ('aegismask_extension_settings_v1' in changes) {
    void loadExtensionSettings().then((updated) => {
      currentSettings = updated;
      bypassState = {
        ...bypassState,
        consecutiveCount: updated.consecutiveBypassCount,
        escalated: updated.consecutiveBypassCount >= bypassState.threshold,
        iconState: updated.iconState,
      };
      if (!updated.enabled) {
        removeBanner();
      }
    });
  }
});

// Initialize settings silently without logging routine page visits
void loadExtensionSettings().then((settings) => {
  currentSettings = settings;
  bypassState = {
    ...bypassState,
    consecutiveCount: settings.consecutiveBypassCount,
    escalated: settings.consecutiveBypassCount >= bypassState.threshold,
    iconState: settings.iconState,
  };
  document.documentElement.setAttribute('data-aegismask-loaded', 'true');
});
