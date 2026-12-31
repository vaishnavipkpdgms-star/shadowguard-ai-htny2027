import { CATEGORY_LABELS, DEFAULT_POLICY_RULES } from './defaultRules';
import { runLocalMasking } from './maskingEngine';
import {
  EscalationMetadataPayload,
  EscalationStatus,
  RuleCategory,
} from './types';

/**
 * Shared, framework-agnostic metadata validation and risk explanation module.
 * Reused by the Express backend, Governance Dashboard, and Chrome extension.
 *
 * Security invariant: Strict exact-key allowlist; rejects raw prompts,
 * original sensitive values, masked prompt text, temporary mappings, and
 * any unknown fields without echoing rejected values.
 */

export const ALLOWED_ESCALATION_KEYS = [
  'eventId',
  'timestamp',
  'domain',
  'detectedPatternTypes',
  'patternCounts',
  'strikeCount',
  'status',
] as const;

export const FORBIDDEN_ESCALATION_KEYS = [
  'prompt',
  'rawPrompt',
  'originalPrompt',
  'maskedPrompt',
  'maskedText',
  'rawText',
  'originalText',
  'text',
  'content',
  'body',
  'secret',
  'secrets',
  'originalValue',
  'originalValues',
  'temporaryMappings',
  'mappings',
  'entities',
  'segments',
  'previewText',
  'email',
  'user',
  'userEmail',
  'url',
  'fullUrl',
  'keystrokes',
] as const;

export const ALLOWED_RULE_CATEGORIES: ReadonlySet<RuleCategory> = new Set([
  'API_KEY',
  'EMAIL',
  'INTERNAL_PROJECT',
  'FINANCIAL_TAG',
  'TOKEN',
  'FINANCIAL',
  'PHONE',
  'NETWORK',
  'CUSTOM',
]);

export const ALLOWED_STATUSES: ReadonlySet<EscalationStatus> = new Set([
  'pending',
  'reviewing',
  'resolved',
]);

const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;
// Hostname only (no protocol, path, query string, or credentials)
const HOSTNAME_PATTERN =
  /^(?:localhost|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}|127\.0\.0\.1)$/;

const REDACTED_PLACEHOLDER_PATTERN = /\[REDACTED_[A-Z0-9_]+_\d+\]/i;

const FORBIDDEN_SET = new Set<string>(FORBIDDEN_ESCALATION_KEYS);
const ALLOWED_SET = new Set<string>(ALLOWED_ESCALATION_KEYS);

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; fields?: string[] };

export function validateEscalationMetadata(
  input: unknown
): ValidationResult<EscalationMetadataPayload> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Payload must be a JSON object.' };
  }

  const obj = input as Record<string, unknown>;
  const keys = Object.keys(obj);

  const forbiddenPresent = keys.filter((k) => FORBIDDEN_SET.has(k));
  if (forbiddenPresent.length > 0) {
    return {
      ok: false,
      error: 'Rejected: forbidden prompt or sensitive fields detected.',
      fields: forbiddenPresent,
    };
  }

  const unknownKeys = keys.filter((k) => !ALLOWED_SET.has(k));
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      error: 'Rejected: unexpected fields are not permitted.',
      fields: unknownKeys,
    };
  }

  const missingKeys = ALLOWED_ESCALATION_KEYS.filter((k) => !(k in obj));
  if (missingKeys.length > 0) {
    return {
      ok: false,
      error: 'Missing required metadata fields.',
      fields: [...missingKeys],
    };
  }

  // eventId
  if (typeof obj.eventId !== 'string' || !EVENT_ID_PATTERN.test(obj.eventId)) {
    return {
      ok: false,
      error: 'Invalid eventId format.',
      fields: ['eventId'],
    };
  }

  // timestamp (strict ISO-8601 parse check)
  if (typeof obj.timestamp !== 'string' || Number.isNaN(Date.parse(obj.timestamp))) {
    return {
      ok: false,
      error: 'Invalid ISO-8601 timestamp.',
      fields: ['timestamp'],
    };
  }
  const normalizedTimestamp = new Date(Date.parse(obj.timestamp)).toISOString();

  // domain (strictly hostname only — rejects schemes, paths, queries, emails)
  if (typeof obj.domain !== 'string') {
    return { ok: false, error: 'domain must be a string.', fields: ['domain'] };
  }
  const normalizedDomain = obj.domain.trim().toLowerCase();
  if (
    !HOSTNAME_PATTERN.test(normalizedDomain) ||
    normalizedDomain.includes('@') ||
    normalizedDomain.includes('/') ||
    normalizedDomain.includes('?')
  ) {
    return {
      ok: false,
      error: 'domain must be a hostname only (no URL paths, queries, or email addresses).',
      fields: ['domain'],
    };
  }

  // detectedPatternTypes
  if (
    !Array.isArray(obj.detectedPatternTypes) ||
    obj.detectedPatternTypes.length === 0 ||
    obj.detectedPatternTypes.length > ALLOWED_RULE_CATEGORIES.size
  ) {
    return {
      ok: false,
      error: 'detectedPatternTypes must be a non-empty array of supported categories.',
      fields: ['detectedPatternTypes'],
    };
  }

  const seenTypes = new Set<RuleCategory>();
  for (const item of obj.detectedPatternTypes) {
    if (typeof item !== 'string' || !ALLOWED_RULE_CATEGORIES.has(item as RuleCategory)) {
      return {
        ok: false,
        error: 'detectedPatternTypes contains an unsupported category.',
        fields: ['detectedPatternTypes'],
      };
    }
    const cat = item as RuleCategory;
    if (seenTypes.has(cat)) {
      return {
        ok: false,
        error: 'detectedPatternTypes must not contain duplicate entries.',
        fields: ['detectedPatternTypes'],
      };
    }
    seenTypes.add(cat);
  }

  // patternCounts
  if (
    !obj.patternCounts ||
    typeof obj.patternCounts !== 'object' ||
    Array.isArray(obj.patternCounts)
  ) {
    return {
      ok: false,
      error: 'patternCounts must be an object mapping categories to positive integers.',
      fields: ['patternCounts'],
    };
  }

  const rawCounts = obj.patternCounts as Record<string, unknown>;
  const countKeys = Object.keys(rawCounts);
  if (countKeys.length !== seenTypes.size) {
    return {
      ok: false,
      error: 'patternCounts keys must match detectedPatternTypes exactly.',
      fields: ['patternCounts'],
    };
  }

  const validatedCounts: Record<string, number> = {};
  for (const key of countKeys) {
    if (!seenTypes.has(key as RuleCategory)) {
      return {
        ok: false,
        error: 'patternCounts contains a category not listed in detectedPatternTypes.',
        fields: ['patternCounts'],
      };
    }
    const count = rawCounts[key];
    if (
      typeof count !== 'number' ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 1000
    ) {
      return {
        ok: false,
        error: 'Each pattern count must be an integer between 1 and 1000.',
        fields: ['patternCounts'],
      };
    }
    validatedCounts[key] = count;
  }

  // strikeCount (strictly 3+ consecutive raw bypasses)
  if (
    typeof obj.strikeCount !== 'number' ||
    !Number.isInteger(obj.strikeCount) ||
    obj.strikeCount < 3 ||
    obj.strikeCount > 10
  ) {
    return {
      ok: false,
      error: 'Only qualifying escalations with strikeCount >= 3 are accepted.',
      fields: ['strikeCount'],
    };
  }

  // status
  if (typeof obj.status !== 'string' || !ALLOWED_STATUSES.has(obj.status as EscalationStatus)) {
    return {
      ok: false,
      error: 'status must be pending, reviewing, or resolved.',
      fields: ['status'],
    };
  }

  return {
    ok: true,
    value: {
      eventId: obj.eventId,
      timestamp: normalizedTimestamp,
      domain: normalizedDomain,
      detectedPatternTypes: Array.from(seenTypes),
      patternCounts: validatedCounts,
      strikeCount: obj.strikeCount,
      // Always force initial backend status to pending on ingestion
      status: 'pending',
    },
  };
}

export interface EscalationPatchPayload {
  status?: EscalationStatus;
  coachingNote?: string;
}

/**
 * Validates PATCH updates for escalation status and optional analyst notes.
 * Rejects forbidden fields, masked prompt placeholders, and detected secret/PII
 * patterns inside coachingNote by reusing the shared local masking engine.
 */
export function validateEscalationPatch(
  input: unknown
): ValidationResult<EscalationPatchPayload> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Patch payload must be a JSON object.' };
  }

  const obj = input as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one field (status or coachingNote) is required.' };
  }

  const forbiddenPresent = keys.filter((k) => FORBIDDEN_SET.has(k));
  if (forbiddenPresent.length > 0) {
    return {
      ok: false,
      error: 'Rejected: forbidden prompt or sensitive fields detected.',
      fields: forbiddenPresent,
    };
  }

  const allowedPatchKeys = new Set(['status', 'coachingNote']);
  const unknownKeys = keys.filter((k) => !allowedPatchKeys.has(k));
  if (unknownKeys.length > 0) {
    return {
      ok: false,
      error: 'Rejected: unexpected fields in patch request.',
      fields: unknownKeys,
    };
  }

  const result: EscalationPatchPayload = {};

  if ('status' in obj) {
    if (typeof obj.status !== 'string' || !ALLOWED_STATUSES.has(obj.status as EscalationStatus)) {
      return {
        ok: false,
        error: 'status must be pending, reviewing, or resolved.',
        fields: ['status'],
      };
    }
    result.status = obj.status as EscalationStatus;
  }

  if ('coachingNote' in obj) {
    if (typeof obj.coachingNote !== 'string') {
      return {
        ok: false,
        error: 'coachingNote must be a string.',
        fields: ['coachingNote'],
      };
    }
    if (obj.coachingNote.length > 500) {
      return {
        ok: false,
        error: 'coachingNote must be 500 characters or fewer.',
        fields: ['coachingNote'],
      };
    }

    const trimmed = obj.coachingNote.trim();
    if (trimmed.length > 0) {
      if (REDACTED_PLACEHOLDER_PATTERN.test(trimmed)) {
        return {
          ok: false,
          error:
            'Analyst notes must not contain masked prompt placeholders ([REDACTED_*]).',
          fields: ['coachingNote'],
        };
      }

      // Reuse Phase 2 shared masking engine to block secrets, emails, project tags, or financial tags
      const scan = runLocalMasking(
        trimmed,
        DEFAULT_POLICY_RULES.map((r) => ({ ...r, enabled: true }))
      );
      if (scan.hasSensitiveData) {
        return {
          ok: false,
          error:
            'Analyst notes must not contain credentials, emails, personal information, or confidential tags.',
          fields: ['coachingNote'],
        };
      }
    }

    result.coachingNote = trimmed;
  }

  return { ok: true, value: result };
}

/**
 * Generates a plain-language, non-punitive risk explanation derived solely
 * from metadata (categories, counts, domain, strike count).
 */
export function buildRiskExplanation(
  patternTypes: string[],
  patternCounts: Record<string, number> | undefined,
  strikeCount: number,
  domain: string
): { level: 'High' | 'Elevated' | 'Moderate'; headline: string; rationale: string; guidance: string } {
  const highRiskCategories = new Set(['API_KEY', 'TOKEN', 'FINANCIAL']);
  const hasHighRisk = patternTypes.some((t) => highRiskCategories.has(t));
  const totalMatches = patternCounts
    ? Object.values(patternCounts).reduce((sum, n) => sum + n, 0)
    : patternTypes.length;

  const friendlyList = patternTypes
    .map((t) => CATEGORY_LABELS[t] ?? t)
    .join(', ');

  if (hasHighRisk) {
    return {
      level: 'High',
      headline: `Repeated raw credential or financial pattern attempt (${strikeCount} consecutive bypasses)`,
      rationale: `${totalMatches} sensitive pattern match${totalMatches === 1 ? '' : 'es'} (${friendlyList}) were attempted on ${domain} after local warnings were dismissed. Exposing live credentials or financial identifiers outside approved tools risks unauthorized access or account misuse.`,
      guidance:
        'Follow up supportively: confirm whether the key was synthetic or needs rotation, and remind the team to use the masked prompt or configured Nebius placeholder workflow.',
    };
  }

  if (patternTypes.includes('INTERNAL_PROJECT') || patternTypes.includes('FINANCIAL_TAG')) {
    return {
      level: 'Elevated',
      headline: `Confidential business metadata bypass (${strikeCount} consecutive bypasses)`,
      rationale: `${totalMatches} match${totalMatches === 1 ? '' : 'es'} (${friendlyList}) were detected on ${domain}. Unmasked internal project names or fiscal tags can disclose unreleased plans to external AI providers.`,
      guidance:
        'Share quick guidance on keeping internal project references inside approved enterprise workspaces once connected.',
    };
  }

  return {
    level: 'Moderate',
    headline: `Repeated personal or contact metadata bypass (${strikeCount} consecutive bypasses)`,
    rationale: `${totalMatches} match${totalMatches === 1 ? '' : 'es'} (${friendlyList}) were flagged on ${domain}. Repeated unmasked submission of contact information increases privacy exposure.`,
    guidance:
      'Coach briefly on clicking "Use Safe Prompt" to preserve prompt usefulness while keeping contact details masked locally.',
  };
}
