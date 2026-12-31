import { BypassStatus } from '../../src/engine/bypassCounter';
import {
  BYPASS_THRESHOLD,
  DEFAULT_EXTENSION_SETTINGS,
  EXTENSION_STORAGE_KEY,
  EscalationMetadataPreview,
  ExtensionMessage,
  loadExtensionSettings,
  sanitizeBackendUrl,
  saveExtensionSettings,
  toMetadataPayload,
} from './shared';

/**
 * Manifest V3 background service worker.
 *
 * Security invariants:
 * - Updates toolbar status icon between emerald (active), amber (nudge), and rose (alert).
 * - Transmits metadata ONLY when triggered by a qualifying Strike-3 escalation.
 * - Restricts delivery strictly to the validated loopback backend URL.
 * - Sends ONLY the exact 7 allowed metadata fields (never prompts, secrets, or mappings).
 */

const DELIVERY_TIMEOUT_MS = 3000;

const ICON_TITLES: Record<BypassStatus, string> = {
  active: 'AegisMask — Active Local Protection (Test Page Scope)',
  nudge: 'AegisMask — Friendly Warning (Sensitive Data Masked Locally)',
  alert: 'AegisMask — Strike 3/3 Escalation Metadata Triggered',
};

function iconPathsForState(state: BypassStatus): Record<string, string> {
  return {
    '16': `icons/aegismask-${state}-16.png`,
    '32': `icons/aegismask-${state}-32.png`,
    '48': `icons/aegismask-${state}-48.png`,
    '128': `icons/aegismask-${state}-128.png`,
  };
}

async function applyIconState(state: BypassStatus): Promise<void> {
  try {
    await chrome.action.setIcon({ path: iconPathsForState(state) });
    await chrome.action.setTitle({ title: ICON_TITLES[state] });
  } catch {
    // Ignore transient icon update errors during worker wake-up
  }
}

export interface DeliveryAttemptResult {
  delivered: boolean;
  deliveryStatus: 'delivered' | 'queued_offline';
  duplicate?: boolean;
  error?: string;
}

/**
 * Posts strictly the 7-field metadata payload to the loopback backend.
 * Fails gracefully when offline or rejected without throwing unhandled errors.
 */
async function deliverMetadataToBackend(
  preview: EscalationMetadataPreview,
  backendUrl: string
): Promise<DeliveryAttemptResult> {
  const safeUrl = sanitizeBackendUrl(backendUrl);
  const payload = toMetadataPayload(preview);

  // Guard: never deliver non-qualifying events below Strike 3
  if (payload.strikeCount < BYPASS_THRESHOLD) {
    return {
      delivered: false,
      deliveryStatus: 'queued_offline',
      error: 'Only Strike 3+ escalations may be delivered.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);

  try {
    const response = await fetch(safeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (response.status === 200 || response.status === 201) {
      return {
        delivered: true,
        deliveryStatus: 'delivered',
        duplicate: response.status === 200,
      };
    }

    if (response.status === 403) {
      return {
        delivered: false,
        deliveryStatus: 'queued_offline',
        error:
          'Origin rejected (403) — verify AEGIS_EXTENSION_ID matches this extension ID.',
      };
    }

    return {
      delivered: false,
      deliveryStatus: 'queued_offline',
      error: `Local backend rejected metadata (HTTP ${response.status}).`,
    };
  } catch (err) {
    const isAbort =
      err instanceof Error && err.name === 'AbortError';
    return {
      delivered: false,
      deliveryStatus: 'queued_offline',
      error: isAbort
        ? 'Local backend timed out — saved locally for manual retry.'
        : 'Local backend unreachable — saved locally for manual retry.',
    };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    const existing = await chrome.storage.local.get(EXTENSION_STORAGE_KEY);
    if (!existing[EXTENSION_STORAGE_KEY]) {
      await chrome.storage.local.set({
        [EXTENSION_STORAGE_KEY]: DEFAULT_EXTENSION_SETTINGS,
      });
    }
    const settings = await loadExtensionSettings();
    await applyIconState(settings.iconState);
  })();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const msg = message as ExtensionMessage | undefined;
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'SET_ICON_STATE') {
    const safeState: BypassStatus =
      msg.state === 'nudge' || msg.state === 'alert' ? msg.state : 'active';
    void (async () => {
      await saveExtensionSettings({ iconState: safeState });
      await applyIconState(safeState);
      sendResponse({ ok: true, state: safeState });
    })();
    return true;
  }

  if (msg.type === 'RESET_BYPASS_COUNTER') {
    void (async () => {
      await saveExtensionSettings({
        consecutiveBypassCount: 0,
        iconState: 'active',
        lastEscalationMetadata: null,
      });
      await applyIconState('active');
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.type === 'GET_STATUS') {
    void (async () => {
      const settings = await loadExtensionSettings();
      sendResponse({ ok: true, settings });
    })();
    return true;
  }

  if (msg.type === 'SEND_ESCALATION_METADATA') {
    void (async () => {
      const settings = await loadExtensionSettings();
      const incoming = msg.payload;
      if (!incoming || incoming.strikeCount < BYPASS_THRESHOLD) {
        sendResponse({
          ok: false,
          deliveryStatus: 'queued_offline',
          error: 'Escalation requires Strike 3+.',
        });
        return;
      }

      const result = await deliverMetadataToBackend(incoming, settings.backendUrl);
      const stored: EscalationMetadataPreview = {
        ...toMetadataPayload(incoming),
        status: 'pending',
        deliveryStatus: result.deliveryStatus,
        lastDeliveryError: result.error,
      };

      await saveExtensionSettings({
        consecutiveBypassCount: stored.strikeCount,
        iconState: 'alert',
        lastEscalationMetadata: stored,
      });
      await applyIconState('alert');

      sendResponse({
        ok: result.delivered,
        deliveryStatus: result.deliveryStatus,
        duplicate: result.duplicate,
        error: result.error,
        metadata: stored,
      });
    })();
    return true;
  }

  if (msg.type === 'RETRY_ESCALATION_DELIVERY') {
    void (async () => {
      const settings = await loadExtensionSettings();
      const pending = settings.lastEscalationMetadata;
      if (!pending) {
        sendResponse({
          ok: false,
          deliveryStatus: 'local_only',
          error: 'No queued escalation metadata to retry.',
        });
        return;
      }

      const result = await deliverMetadataToBackend(pending, settings.backendUrl);
      const updated: EscalationMetadataPreview = {
        ...toMetadataPayload(pending),
        status: 'pending',
        deliveryStatus: result.deliveryStatus,
        lastDeliveryError: result.error,
      };

      await saveExtensionSettings({
        lastEscalationMetadata: updated,
      });

      sendResponse({
        ok: result.delivered,
        deliveryStatus: result.deliveryStatus,
        duplicate: result.duplicate,
        error: result.error,
        metadata: updated,
      });
    })();
    return true;
  }

  return false;
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[EXTENSION_STORAGE_KEY]) return;
  const newVal = changes[EXTENSION_STORAGE_KEY].newValue as
    | { iconState?: BypassStatus }
    | undefined;
  if (newVal?.iconState) {
    void applyIconState(newVal.iconState);
  }
});
