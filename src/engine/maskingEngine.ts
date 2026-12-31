import {
  DetectedEntity,
  MaskingResult,
  OutputSegment,
  PolicyRule,
  RuleAction,
  TemporaryMapping,
} from './types';

/**
 * Pure, framework-agnostic client-side masking engine.
 * Designed with zero React, network, or storage dependencies so the same module
 * can run directly inside a future Chrome Manifest V3 content script.
 *
 * Security invariant: Raw input strings and matched values exist strictly in
 * transient call-stack memory and are never persisted or transmitted.
 */

const MAX_INPUT_LENGTH = 50_000;
const MAX_MATCHES_PER_RULE = 100;

interface RawMatch {
  start: number;
  end: number;
  text: string;
  rule: PolicyRule;
}

export function validateRulePattern(
  pattern: string,
  flags = 'g'
): { valid: boolean; error?: string } {
  if (!pattern.trim()) {
    return { valid: false, error: 'Pattern cannot be empty.' };
  }
  if (pattern.length > 350) {
    return { valid: false, error: 'Pattern must be under 350 characters.' };
  }
  // Guard against trivial catastrophic backtracking patterns like (a+)+
  if (/(\([^)]*[+*][^)]*\))[+*]/.test(pattern)) {
    return {
      valid: false,
      error: 'Avoid nested quantifiers like (a+)+ to keep local scanning under 50ms.',
    };
  }
  try {
    const safeFlags = flags.includes('g') ? flags : `${flags}g`;
    new RegExp(pattern, safeFlags);
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    };
  }
}

export function runLocalMasking(
  inputText: string,
  rules: PolicyRule[],
  options?: { attachedFileName?: string | null; detectInternalAttachments?: boolean }
): MaskingResult {
  const startTime =
    typeof performance !== 'undefined' ? performance.now() : Date.now();

  const text =
    inputText.length > MAX_INPUT_LENGTH
      ? inputText.slice(0, MAX_INPUT_LENGTH)
      : inputText;

  const invalidRules: string[] = [];
  const allMatches: RawMatch[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    const check = validateRulePattern(rule.pattern, rule.flags);
    if (!check.valid) {
      invalidRules.push(rule.name);
      continue;
    }

    const safeFlags = rule.flags.includes('g') ? rule.flags : `${rule.flags}g`;
    const regex = new RegExp(rule.pattern, safeFlags);

    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = regex.exec(text)) !== null && count < MAX_MATCHES_PER_RULE) {
      if (match[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }
      allMatches.push({
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        rule,
      });
      count += 1;
    }
  }

  // Sort by earliest start, then longest span first to resolve overlaps deterministically
  allMatches.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.end - b.start - (a.end - a.start);
  });

  const nonOverlapping: RawMatch[] = [];
  let lastEnd = 0;
  for (const match of allMatches) {
    if (match.start >= lastEnd) {
      nonOverlapping.push(match);
      lastEnd = match.end;
    }
  }

  // Assign stable numbered placeholders per prefix so duplicate secrets share the same token
  const valueToPlaceholder = new Map<string, string>();
  const prefixCounters = new Map<string, number>();
  const placeholderToMapping = new Map<string, TemporaryMapping>();
  const categoryCounts: Record<string, number> = {};
  const entities: DetectedEntity[] = [];
  const segments: OutputSegment[] = [];

  let cursor = 0;
  let maskedText = '';
  let requiresNebiusRedirect = false;

  const actionPriority: Record<RuleAction, number> = {
    nudge_only: 1,
    mask_and_nudge: 2,
    redirect_nebius: 3,
  };

  let highestPriority = 0;

  for (let i = 0; i < nonOverlapping.length; i += 1) {
    const match = nonOverlapping[i];
    if (match.start > cursor) {
      const plain = text.slice(cursor, match.start);
      maskedText += plain;
      segments.push({ type: 'text', content: plain });
    }

    const dedupeKey = `${match.rule.placeholderPrefix}::${match.text.toLowerCase()}`;
    let placeholder = valueToPlaceholder.get(dedupeKey);
    if (!placeholder) {
      const nextNum = (prefixCounters.get(match.rule.placeholderPrefix) ?? 0) + 1;
      prefixCounters.set(match.rule.placeholderPrefix, nextNum);
      placeholder = `[${match.rule.placeholderPrefix}_${nextNum}]`;
      valueToPlaceholder.set(dedupeKey, placeholder);
      placeholderToMapping.set(placeholder, {
        placeholder,
        category: match.rule.category,
        ruleName: match.rule.name,
        originalValue: match.text,
        occurrences: 1,
        originalLength: match.text.length,
      });
    } else {
      const existing = placeholderToMapping.get(placeholder);
      if (existing) {
        existing.occurrences += 1;
      }
    }

    maskedText += placeholder;
    segments.push({
      type: 'redacted',
      content: placeholder,
      category: match.rule.category,
      ruleName: match.rule.name,
      originalLength: match.text.length,
    });

    categoryCounts[match.rule.category] =
      (categoryCounts[match.rule.category] ?? 0) + 1;

    entities.push({
      id: `entity-${i + 1}`,
      ruleId: match.rule.id,
      ruleName: match.rule.name,
      category: match.rule.category,
      placeholder,
      originalLength: match.text.length,
      start: match.start,
      end: match.end,
      action: match.rule.action,
      previewText: match.text,
    });

    const priority = actionPriority[match.rule.action];
    if (priority > highestPriority) highestPriority = priority;
    if (match.rule.action === 'redirect_nebius') {
      requiresNebiusRedirect = true;
    }

    cursor = match.end;
  }

  if (cursor < text.length) {
    const trailing = text.slice(cursor);
    maskedText += trailing;
    segments.push({ type: 'text', content: trailing });
  }

  // Flag simulated internal document uploads for Nebius redirect
  const hasAttachmentFlag = Boolean(
    options?.detectInternalAttachments && options?.attachedFileName
  );
  if (hasAttachmentFlag) {
    requiresNebiusRedirect = true;
  }

  const endTime =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const executionMs = Math.max(0.1, Number((endTime - startTime).toFixed(2)));

  return {
    maskedText: nonOverlapping.length === 0 ? text : maskedText,
    segments,
    entities,
    temporaryMappings: Array.from(placeholderToMapping.values()),
    uniquePlaceholderCount: valueToPlaceholder.size,
    categoryCounts,
    executionMs,
    hasSensitiveData: entities.length > 0 || hasAttachmentFlag,
    requiresNebiusRedirect,
    invalidRules,
  };
}

/**
 * Generates an anonymous, metadata-only summary label (e.g. "API_KEY, EMAIL")
 * suitable for Strike-3 Escalation Tickets without storing raw prompt text.
 */
export function summarizePatternCategories(entities: DetectedEntity[], fileAttached?: boolean): string {
  const categories = new Set(entities.map((e) => e.category));
  if (fileAttached) {
    categories.add('INTERNAL_DOC_UPLOAD' as never);
  }
  if (categories.size === 0) return 'NONE';
  return Array.from(categories).join(', ');
}
