import {
  BYPASS_THRESHOLD,
  ExtensionSettings,
  isLoopbackBackendUrl,
  isPlaceholderNebiusUrl,
  loadExtensionSettings,
  sanitizeBackendUrl,
  sanitizeNebiusUrl,
  saveExtensionSettings,
} from './shared';

const DOT_COLORS = {
  active: '#059669',
  nudge: '#D97706',
  alert: '#DC2626',
};

function formatPatternSummary(counts: Record<string, number>): string {
  return Object.entries(counts)
    .map(([cat, count]) => `${cat} (${count})`)
    .join(', ');
}

function renderPopup(settings: ExtensionSettings): void {
  const enabledToggle = document.getElementById('toggle-enabled') as HTMLInputElement | null;
  const statusCard = document.getElementById('status-card');
  const statusLabel = document.getElementById('status-label');
  const statusDesc = document.getElementById('status-desc');
  const statusDot = document.getElementById('status-dot');
  const bypassCount = document.getElementById('bypass-count');
  const barsContainer = document.getElementById('bypass-bars');
  const escPreview = document.getElementById('escalation-preview');
  const retryRow = document.getElementById('retry-row');
  const deliveryStatusText = document.getElementById('delivery-status-text');
  const nebiusInput = document.getElementById('nebius-url') as HTMLInputElement | null;
  const backendInput = document.getElementById('backend-url') as HTMLInputElement | null;
  const extIdEl = document.getElementById('extension-id');
  const saveStatus = document.getElementById('save-status');

  if (enabledToggle) enabledToggle.checked = settings.enabled;
  if (nebiusInput) nebiusInput.value = settings.nebiusUrl;
  if (backendInput) backendInput.value = settings.backendUrl;
  if (extIdEl) extIdEl.textContent = chrome.runtime.id || 'unavailable';

  if (statusCard && statusLabel && statusDesc && statusDot) {
    statusCard.classList.remove('nudge', 'alert', 'paused');

    if (!settings.enabled) {
      statusCard.classList.add('paused');
      statusLabel.textContent = 'Protection Paused';
      statusDesc.textContent =
        'Local scanning is temporarily paused. Turn the switch on to resume masking on the test page.';
      statusDot.setAttribute('fill', '#94A3B8');
    } else if (settings.iconState === 'alert') {
      statusCard.classList.add('alert');
      statusLabel.textContent = 'Strike 3/3 — Metadata Escalated';
      statusDesc.textContent =
        settings.lastEscalationMetadata?.deliveryStatus === 'delivered'
          ? 'Validated metadata delivered to the local dashboard. Zero prompt content sent.'
          : 'Three consecutive raw bypasses occurred. Metadata queued locally — zero prompt content sent.';
      statusDot.setAttribute('fill', DOT_COLORS.alert);
    } else if (settings.iconState === 'nudge') {
      statusCard.classList.add('nudge');
      statusLabel.textContent = 'Amber Warning Active';
      statusDesc.textContent =
        'Sensitive data was paused and masked locally on the test AI webpage.';
      statusDot.setAttribute('fill', DOT_COLORS.nudge);
    } else {
      statusLabel.textContent = 'Active Protection';
      statusDesc.textContent =
        'Ready on the documented test AI webpage. Routine prompts stay private.';
      statusDot.setAttribute('fill', DOT_COLORS.active);
    }
  }

  if (bypassCount) {
    bypassCount.textContent = `${settings.consecutiveBypassCount} / ${BYPASS_THRESHOLD}`;
  }

  if (barsContainer) {
    const bars = Array.from(barsContainer.querySelectorAll('.bar'));
    bars.forEach((bar, i) => {
      bar.classList.remove('amber', 'rose');
      if (i < settings.consecutiveBypassCount) {
        bar.classList.add(settings.consecutiveBypassCount >= BYPASS_THRESHOLD ? 'rose' : 'amber');
      }
    });
  }

  if (escPreview) {
    if (settings.lastEscalationMetadata) {
      const m = settings.lastEscalationMetadata;
      const summary = formatPatternSummary(m.patternCounts);
      const timeText = new Date(m.timestamp).toLocaleTimeString();
      escPreview.classList.remove('hidden', 'delivered');
      if (m.deliveryStatus === 'delivered') {
        escPreview.classList.add('delivered');
        escPreview.textContent = `Delivered (${timeText}): ${m.eventId} · ${summary} · ${m.strikeCount}/${BYPASS_THRESHOLD} on ${m.domain}.`;
      } else if (m.deliveryStatus === 'queued_offline') {
        escPreview.textContent = `Queued offline (${timeText}): ${m.eventId} · ${summary} · ${m.strikeCount}/${BYPASS_THRESHOLD} on ${m.domain}.`;
      } else {
        escPreview.textContent = `Local preview (${timeText}): ${summary} · ${m.strikeCount}/${BYPASS_THRESHOLD} on ${m.domain}.`;
      }
    } else {
      escPreview.classList.add('hidden');
      escPreview.classList.remove('delivered');
      escPreview.textContent = '';
    }
  }

  if (retryRow && deliveryStatusText) {
    const meta = settings.lastEscalationMetadata;
    if (meta && meta.deliveryStatus === 'queued_offline') {
      retryRow.classList.remove('hidden');
      deliveryStatusText.textContent =
        meta.lastDeliveryError ?? 'Backend unreachable. Retry when running.';
    } else {
      retryRow.classList.add('hidden');
      deliveryStatusText.textContent = '';
    }
  }

  const checkboxes = document.querySelectorAll<HTMLInputElement>('input[data-category]');
  checkboxes.forEach((cb) => {
    const cat = cb.getAttribute('data-category') as keyof ExtensionSettings['enabledCategories'] | null;
    if (cat && cat in settings.enabledCategories) {
      cb.checked = settings.enabledCategories[cat];
    }
  });

  if (saveStatus) {
    saveStatus.textContent = isPlaceholderNebiusUrl(settings.nebiusUrl)
      ? 'Placeholder URL (no Nebius API connected).'
      : 'Custom Nebius URL saved locally.';
  }
}

async function init(): Promise<void> {
  const settings = await loadExtensionSettings();
  renderPopup(settings);

  const enabledToggle = document.getElementById('toggle-enabled') as HTMLInputElement | null;
  enabledToggle?.addEventListener('change', () => {
    void (async () => {
      const current = await loadExtensionSettings();
      const next = await saveExtensionSettings({
        enabled: enabledToggle.checked,
        iconState: enabledToggle.checked ? current.iconState : 'active',
      });
      if (!enabledToggle.checked) {
        await chrome.runtime.sendMessage({ type: 'SET_ICON_STATE', state: 'active' });
      }
      renderPopup(next);
    })();
  });

  const checkboxes = document.querySelectorAll<HTMLInputElement>('input[data-category]');
  checkboxes.forEach((cb) => {
    cb.addEventListener('change', () => {
      const cat = cb.getAttribute('data-category') as keyof ExtensionSettings['enabledCategories'] | null;
      if (!cat) return;
      void (async () => {
        const current = await loadExtensionSettings();
        const next = await saveExtensionSettings({
          enabledCategories: {
            ...current.enabledCategories,
            [cat]: cb.checked,
          },
        });
        renderPopup(next);
      })();
    });
  });

  document.getElementById('btn-save-backend')?.addEventListener('click', () => {
    const input = document.getElementById('backend-url') as HTMLInputElement | null;
    const status = document.getElementById('backend-save-status');
    if (!input) return;
    void (async () => {
      const raw = input.value.trim();
      if (!isLoopbackBackendUrl(raw)) {
        if (status) {
          status.textContent =
            'Rejected: only http://localhost:<port>/api/escalations or 127.0.0.1 is allowed.';
        }
        return;
      }
      const sanitized = sanitizeBackendUrl(raw);
      const next = await saveExtensionSettings({ backendUrl: sanitized });
      renderPopup(next);
      if (status) status.textContent = 'Loopback endpoint saved.';
    })();
  });

  document.getElementById('btn-copy-ext-id')?.addEventListener('click', () => {
    const btn = document.getElementById('btn-copy-ext-id');
    const id = chrome.runtime.id;
    if (!id) return;
    void (async () => {
      try {
        await navigator.clipboard.writeText(id);
        if (btn) {
          btn.textContent = 'Copied!';
          window.setTimeout(() => {
            btn.textContent = 'Copy ID';
          }, 1500);
        }
      } catch {
        if (btn) btn.textContent = 'Copy failed';
      }
    })();
  });

  document.getElementById('btn-retry-delivery')?.addEventListener('click', () => {
    const btn = document.getElementById('btn-retry-delivery') as HTMLButtonElement | null;
    const statusText = document.getElementById('delivery-status-text');
    if (btn) btn.disabled = true;
    void (async () => {
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'RETRY_ESCALATION_DELIVERY',
        })) as { ok?: boolean; error?: string } | undefined;
        const next = await loadExtensionSettings();
        renderPopup(next);
        if (statusText && res && !res.ok && res.error) {
          statusText.textContent = res.error;
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    })();
  });

  document.getElementById('btn-save-url')?.addEventListener('click', () => {
    const input = document.getElementById('nebius-url') as HTMLInputElement | null;
    const status = document.getElementById('save-status');
    if (!input) return;
    void (async () => {
      const sanitized = sanitizeNebiusUrl(input.value);
      const next = await saveExtensionSettings({ nebiusUrl: sanitized });
      renderPopup(next);
      if (status) status.textContent = 'Saved locally.';
    })();
  });

  document.getElementById('btn-reset-counter')?.addEventListener('click', () => {
    void (async () => {
      await chrome.runtime.sendMessage({ type: 'RESET_BYPASS_COUNTER' });
      const next = await loadExtensionSettings();
      renderPopup(next);
    })();
  });

  chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName !== 'local') return;
    void loadExtensionSettings().then(renderPopup);
  });
}

void init();
