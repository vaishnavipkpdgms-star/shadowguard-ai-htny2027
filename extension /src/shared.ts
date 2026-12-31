import { DEFAULT_POLICY_RULES } from '../../src/engine/defaultRules';
import {
  BypassStatus,
  DEFAULT_BYPASS_THRESHOLD,
} from '../../src/engine/bypassCounter';
import {
  EscalationMetadataPayload,
  PolicyRule,
  RuleCategory,
} from '../../src/engine/types';

/**
 * Safe extension settings persisted in chrome.storage.local.
 * Security invariant: Raw prompts, secrets, masked prompt text, and temporary
 * mappings are NEVER added to this object or persisted anywhere.
 */
export interface ExtensionSettings {
  enabled: boolean;
  enabledCategories: {
    API_KEY: boolean;
    EMAIL: boolean;
    INTERNAL_PROJECT: boolean;
    FINANCIAL_TAG: boolean;
    TOKEN: boolean;
    FINANCIAL: boolean;
    PHONE: boolean;
  };
  nebiusUrl: string;
  backendUrl: string;
  consecutiveBypassCount: number;
  iconState: BypassStatus;
  lastEscalationMetadata: EscalationMetadataPreview | null;
}

export type EscalationDeliveryStatus =
  | 'local_only'
  | 'delivered'
  | 'queued_offline';

/**
 * Metadata-only local escalation record generated strictly on Strike 3.
 * Never contains raw prompt text, secret values, masked text, or mappings.
 */
export interface EscalationMetadataPreview {
  eventId: string;
  timestamp: string;
  domain: string;
  detectedPatternTypes: RuleCategory[];
  patternCounts: Record<string, number>;
  strikeCount: number;
  status: 'pending';
  deliveryStatus: EscalationDeliveryStatus;
  lastDeliveryError?: string;
}

export const EXTENSION_STORAGE_KEY = 'aegismask_extension_settings_v1';

export const DEFAULT_NEBIUS_PLACEHOLDER_URL =
  'https://nebius-enterprise.placeholder.internal/workspace';

export const DEFAULT_LOCAL_BACKEND_URL =
  'http://localhost:3000/api/escalations';

export const DEFAULT_EXTENSION_SETTINGS: ExtensionSettings = {
  enabled: true,
  enabledCategories: {
    API_KEY: true,
    EMAIL: true,
    INTERNAL_PROJECT: true,
    FINANCIAL_TAG: true,
    TOKEN: true,
    FINANCIAL: true,
    PHONE: true,
  },
  nebiusUrl: DEFAULT_NEBIUS_PLACEHOLDER_URL,
  backendUrl: DEFAULT_LOCAL_BACKEND_URL,
  consecutiveBypassCount: 0,
  iconState: 'active',
  lastEscalationMetadata: null,
};

export const BYPASS_THRESHOLD = DEFAULT_BYPASS_THRESHOLD;

export type ExtensionMessage =
  | { type: 'SET_ICON_STATE'; state: BypassStatus }
  | { type: 'RESET_BYPASS_COUNTER' }
  | { type: 'GET_STATUS' }
  | { type: 'SEND_ESCALATION_METADATA'; payload: EscalationMetadataPreview }
  | { type: 'RETRY_ESCALATION_DELIVERY' };

export function sanitizeNebiusUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_NEBIUS_PLACEHOLDER_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return DEFAULT_NEBIUS_PLACEHOLDER_URL;
  } catch {
    return DEFAULT_NEBIUS_PLACEHOLDER_URL;
  }
}

/**
 * Strictly restricts escalation delivery to loopback localhost / 127.0.0.1
 * HTTP endpoints on the local development machine. Never allows external hosts.
 */
export function sanitizeBackendUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LOCAL_BACKEND_URL;
  try {
    const parsed = new URL(trimmed);
    const isLoopback =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    const isHttp = parsed.protocol === 'http:';
    const isEscalationsPath = parsed.pathname === '/api/escalations';
    const hasNoExtras = !parsed.search && !parsed.hash && !parsed.username && !parsed.password;
    if (isLoopback && isHttp && isEscalationsPath && hasNoExtras) {
      return parsed.toString();
    }
    return DEFAULT_LOCAL_BACKEND_URL;
  } catch {
    return DEFAULT_LOCAL_BACKEND_URL;
  }
}

export function isLoopbackBackendUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      parsed.pathname === '/api/escalations' &&
      !parsed.search &&
      !parsed.hash &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function isPlaceholderNebiusUrl(url: string): boolean {
  return url.includes('placeholder.internal') || url.includes('.example');
}

/**
 * Projects strictly the 7 allowed metadata fields required by the backend schema.
 * Drops delivery bookkeeping fields (deliveryStatus, lastDeliveryError).
 */
export function toMetadataPayload(
  preview: EscalationMetadataPreview
): EscalationMetadataPayload {
  return {
    eventId: preview.eventId,
    timestamp: preview.timestamp,
    domain: preview.domain,
    detectedPatternTypes: [...preview.detectedPatternTypes],
    patternCounts: { ...preview.patternCounts },
    strikeCount: preview.strikeCount,
    status: 'pending',
  };
}

export function getActiveRulesFromSettings(
  settings: ExtensionSettings
): PolicyRule[] {
  return DEFAULT_POLICY_RULES.map((rule) => {
    const cat = rule.category as RuleCategory;
    if (cat in settings.enabledCategories) {
      const enabled =
        settings.enabledCategories[
          cat as keyof ExtensionSettings['enabledCategories']
        ];
      return { ...rule, enabled };
    }
    return rule;
  });
}

function normalizeStoredPreview(raw: unknown): EscalationMetadataPreview | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.eventId !== 'string' ||
    typeof obj.timestamp !== 'string' ||
    typeof obj.domain !== 'string' ||
    !Array.isArray(obj.detectedPatternTypes) ||
    !obj.patternCounts ||
    typeof obj.patternCounts !== 'object' ||
    typeof obj.strikeCount !== 'number'
  ) {
    return null;
  }
  const deliveryStatus: EscalationDeliveryStatus =
    obj.deliveryStatus === 'delivered' || obj.deliveryStatus === 'queued_offline'
      ? obj.deliveryStatus
      : 'local_only';

  return {
    eventId: obj.eventId,
    timestamp: obj.timestamp,
    domain: obj.domain,
    detectedPatternTypes: obj.detectedPatternTypes.filter(
      (item): item is RuleCategory => typeof item === 'string'
    ),
    patternCounts: { ...(obj.patternCounts as Record<string, number>) },
    strikeCount: obj.strikeCount,
    status: 'pending',
    deliveryStatus,
    lastDeliveryError:
      typeof obj.lastDeliveryError === 'string'
        ? obj.lastDeliveryError.slice(0, 160)
        : undefined,
  };
}

export async function loadExtensionSettings(): Promise<ExtensionSettings> {
  try {
    const stored = await chrome.storage.local.get(EXTENSION_STORAGE_KEY);
    const raw = stored[EXTENSION_STORAGE_KEY] as
      | Partial<ExtensionSettings>
      | undefined;
    if (!raw || typeof raw !== 'object') {
      return {
        ...DEFAULT_EXTENSION_SETTINGS,
        enabledCategories: { ...DEFAULT_EXTENSION_SETTINGS.enabledCategories },
      };
    }
    return {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      enabledCategories: {
        ...DEFAULT_EXTENSION_SETTINGS.enabledCategories,
        ...(raw.enabledCategories ?? {}),
      },
      nebiusUrl: sanitizeNebiusUrl(raw.nebiusUrl ?? DEFAULT_NEBIUS_PLACEHOLDER_URL),
      backendUrl: sanitizeBackendUrl(raw.backendUrl ?? DEFAULT_LOCAL_BACKEND_URL),
      consecutiveBypassCount:
        typeof raw.consecutiveBypassCount === 'number'
          ? Math.max(0, Math.min(BYPASS_THRESHOLD, raw.consecutiveBypassCount))
          : 0,
      iconState:
        raw.iconState === 'nudge' || raw.iconState === 'alert'
          ? raw.iconState
          : 'active',
      lastEscalationMetadata: normalizeStoredPreview(raw.lastEscalationMetadata),
    };
  } catch {
    return {
      ...DEFAULT_EXTENSION_SETTINGS,
      enabledCategories: { ...DEFAULT_EXTENSION_SETTINGS.enabledCategories },
    };
  }
}

export async function saveExtensionSettings(
  patch: Partial<ExtensionSettings>
): Promise<ExtensionSettings> {
  const current = await loadExtensionSettings();
  const next: ExtensionSettings = {
    ...current,
    ...patch,
    enabledCategories: {
      ...current.enabledCategories,
      ...(patch.enabledCategories ?? {}),
    },
    nebiusUrl:
      patch.nebiusUrl !== undefined
        ? sanitizeNebiusUrl(patch.nebiusUrl)
        : current.nebiusUrl,
    backendUrl:
      patch.backendUrl !== undefined
        ? sanitizeBackendUrl(patch.backendUrl)
        : current.backendUrl,
  };
  await chrome.storage.local.set({ [EXTENSION_STORAGE_KEY]: next });
  return next;
}
