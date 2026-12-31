import { DEFAULT_POLICY_RULES } from './defaultRules';
import { runLocalMasking } from './maskingEngine';

/**
 * Shared allowlist of safe cybersecurity & data-privacy guidance topics and
 * strict input validation for Tavily-backed guidance searches.
 *
 * Privacy invariant: Raw prompts, emails, API keys, confidential project tags,
 * financial codes, employee identifiers, placeholder mappings, and arbitrary
 * URLs are strictly rejected before any outbound request can be made.
 */

export type GuidanceTopicId =
  | 'shadow-ai-governance'
  | 'api-key-rotation'
  | 'browser-dlp'
  | 'oauth-least-privilege'
  | 'data-minimization'
  | 'prompt-injection-defense';

export interface GuidanceTopic {
  id: GuidanceTopicId;
  label: string;
  category: string;
  description: string;
  /** Curated, non-sensitive base query executed on the server. */
  baseQuery: string;
}

export const SAFE_GUIDANCE_TOPICS: readonly GuidanceTopic[] = [
  {
    id: 'shadow-ai-governance',
    label: 'Shadow AI Governance',
    category: 'Enterprise Policy',
    description: 'Best practices for reducing unapproved external AI usage with supportive guardrails.',
    baseQuery: 'enterprise shadow AI governance policy employee guardrails NIST',
  },
  {
    id: 'api-key-rotation',
    label: 'API Key & Secret Hygiene',
    category: 'Credential Security',
    description: 'Standard guidance for revoking, rotating, and preventing leaked cloud credentials.',
    baseQuery: 'cloud API key rotation incident response secret management best practices OWASP',
  },
  {
    id: 'browser-dlp',
    label: 'Client-Side Redaction & DLP',
    category: 'Data Loss Prevention',
    description: 'Privacy-preserving techniques for masking sensitive patterns locally before submission.',
    baseQuery: 'privacy preserving client side data loss prevention redaction browser enterprise',
  },
  {
    id: 'oauth-least-privilege',
    label: 'OAuth Least Privilege',
    category: 'Access Control',
    description: 'How to audit broad mailbox and workspace OAuth scopes safely.',
    baseQuery: 'OAuth 2.0 least privilege scope review revoking risky app permissions guidance',
  },
  {
    id: 'data-minimization',
    label: 'Data Minimization & Privacy',
    category: 'Privacy Compliance',
    description: 'Core principles for limiting PII exposure across AI tools and internal workflows.',
    baseQuery: 'GDPR NIST AI RMF data minimization PII protection workplace AI tools',
  },
  {
    id: 'prompt-injection-defense',
    label: 'AI Prompt Safety',
    category: 'AI Security',
    description: 'Defenses against accidental disclosure and untrusted prompt handling.',
    baseQuery: 'OWASP LLM top 10 sensitive information disclosure prevention enterprise guidance',
  },
] as const;

const TOPIC_BY_ID = new Map<string, GuidanceTopic>(
  SAFE_GUIDANCE_TOPICS.map((t) => [t.id, t])
);

export const ALLOWED_GUIDANCE_REQUEST_KEYS = new Set(['topicId', 'focus']);

export const FORBIDDEN_GUIDANCE_KEYS = new Set([
  'prompt',
  'rawPrompt',
  'originalPrompt',
  'maskedPrompt',
  'maskedText',
  'rawText',
  'text',
  'content',
  'body',
  'secret',
  'apiKey',
  'api_key',
  'tavilyApiKey',
  'temporaryMappings',
  'mappings',
  'email',
  'employeeId',
  'user',
  'url',
  'targetUrl',
  'fetchUrl',
  'endpoint',
  'include_domains',
  'exclude_domains',
]);

const SAFE_FOCUS_CHARS = /^[A-Za-z0-9 ,.:()/-]+$/;
const URL_LIKE_PATTERN = /(?:https?:\/\/|ftp:\/\/|file:\/\/|javascript:|data:|www\.|localhost\b|127\.0\.0\.1\b|\b\d{1,3}(?:\.\d{1,3}){3}\b)/i;
const REDACTED_PLACEHOLDER_PATTERN = /\[REDACTED_[A-Z0-9_]+_\d+\]/i;
const EMPLOYEE_IDENTIFIER_PATTERN = /\b(?:EMP|USR|STAFF|HR)[-_]?\d{3,10}\b/i;

export interface GuidanceSearchResultItem {
  title: string;
  url: string;
  summary: string;
  domain: string;
  score: number | null;
}

export interface GuidanceSearchRequest {
  topic: GuidanceTopic;
  focus: string;
  finalQuery: string;
}

export type GuidanceValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; fields?: string[] };

export function getPublicGuidanceTopics() {
  return SAFE_GUIDANCE_TOPICS.map(({ id, label, category, description }) => ({
    id,
    label,
    category,
    description,
  }));
}

export function validateGuidanceSearchRequest(
  input: unknown
): GuidanceValidationResult<GuidanceSearchRequest> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const obj = input as Record<string, unknown>;
  const keys = Object.keys(obj);

  const forbidden = keys.filter((k) => FORBIDDEN_GUIDANCE_KEYS.has(k));
  if (forbidden.length > 0) {
    return {
      ok: false,
      error: 'Rejected: forbidden prompt, credential, or URL parameters are not allowed.',
      fields: forbidden,
    };
  }

  const unknown = keys.filter((k) => !ALLOWED_GUIDANCE_REQUEST_KEYS.has(k));
  if (unknown.length > 0) {
    return {
      ok: false,
      error: 'Rejected: unexpected fields in guidance search request.',
      fields: unknown,
    };
  }

  if (typeof obj.topicId !== 'string') {
    return {
      ok: false,
      error: 'Please select a valid cybersecurity or privacy topic.',
      fields: ['topicId'],
    };
  }

  const topic = TOPIC_BY_ID.get(obj.topicId.trim());
  if (!topic) {
    return {
      ok: false,
      error: 'Unsupported guidance topic. Choose from the allowlisted security topics.',
      fields: ['topicId'],
    };
  }

  let safeFocus = '';
  if (obj.focus !== undefined) {
    if (typeof obj.focus !== 'string') {
      return {
        ok: false,
        error: 'Optional topic focus must be plain text.',
        fields: ['focus'],
      };
    }

    const trimmed = obj.focus.trim().replace(/\s+/g, ' ');
    if (trimmed.length > 80) {
      return {
        ok: false,
        error: 'Optional focus phrase must be 80 characters or fewer.',
        fields: ['focus'],
      };
    }

    if (trimmed.length > 0) {
      if (URL_LIKE_PATTERN.test(trimmed)) {
        return {
          ok: false,
          error: 'URLs, domains, and IP addresses are not permitted in guidance searches.',
          fields: ['focus'],
        };
      }

      if (REDACTED_PLACEHOLDER_PATTERN.test(trimmed)) {
        return {
          ok: false,
          error: 'Placeholder tokens ([REDACTED_*]) cannot be sent to external search.',
          fields: ['focus'],
        };
      }

      if (EMPLOYEE_IDENTIFIER_PATTERN.test(trimmed)) {
        return {
          ok: false,
          error: 'Employee identifiers cannot be included in guidance searches.',
          fields: ['focus'],
        };
      }

      if (!SAFE_FOCUS_CHARS.test(trimmed)) {
        return {
          ok: false,
          error: 'Focus phrase may contain only standard letters, numbers, and simple punctuation.',
          fields: ['focus'],
        };
      }

      // Reuse Phase 2 local masking engine across ALL rules (including private IP rule)
      const scan = runLocalMasking(
        trimmed,
        DEFAULT_POLICY_RULES.map((r) => ({ ...r, enabled: true }))
      );
      if (scan.hasSensitiveData) {
        return {
          ok: false,
          error:
            'Search blocked: focus text appears to contain sensitive data (credentials, email, project name, financial tag, or phone number).',
          fields: ['focus'],
        };
      }

      safeFocus = trimmed;
    }
  }

  const finalQuery = safeFocus ? `${topic.baseQuery} ${safeFocus}` : topic.baseQuery;

  return {
    ok: true,
    value: {
      topic,
      focus: safeFocus,
      finalQuery,
    },
  };
}

/**
 * Validates external URLs returned by Tavily before sending them to the dashboard.
 * Allows strictly public http/https URLs (blocks javascript:, data:, credentials,
 * loopback, and private RFC 1918 IP ranges).
 */
export function sanitizeExternalResultUrl(raw: unknown): { url: string; domain: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;

    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)
    ) {
      return null;
    }

    return { url: parsed.toString(), domain: host };
  } catch {
    return null;
  }
}

export function truncateSummary(raw: unknown, maxLen = 280): string {
  if (typeof raw !== 'string') return '';
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, maxLen - 1).trimEnd()}…`;
}
