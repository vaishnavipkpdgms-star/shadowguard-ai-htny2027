export type NavView =
  | 'overview'
  | 'sandbox'
  | 'departments'
  | 'escalations'
  | 'policies'
  | 'guidance'
  | 'extension';

export type RuleCategory =
  | 'API_KEY'
  | 'EMAIL'
  | 'INTERNAL_PROJECT'
  | 'FINANCIAL_TAG'
  | 'TOKEN'
  | 'FINANCIAL'
  | 'PHONE'
  | 'NETWORK'
  | 'CUSTOM';

export type RuleAction = 'mask_and_nudge' | 'redirect_nebius' | 'nudge_only';

export type ExtensionIconState = 'active' | 'nudge' | 'alert';

export interface PolicyRule {
  id: string;
  name: string;
  category: RuleCategory;
  placeholderPrefix: string;
  pattern: string;
  flags: string;
  enabled: boolean;
  action: RuleAction;
  description: string;
  sampleMatch: string;
  guidanceMessage: string;
  isCustom?: boolean;
}

export interface DetectedEntity {
  id: string;
  ruleId: string;
  ruleName: string;
  category: RuleCategory;
  placeholder: string;
  originalLength: number;
  start: number;
  end: number;
  action: RuleAction;
  /** Stored only in volatile client memory for sandbox highlight preview; never persisted or transmitted. */
  previewText: string;
}

export interface TemporaryMapping {
  placeholder: string;
  category: RuleCategory;
  ruleName: string;
  originalValue: string;
  occurrences: number;
  originalLength: number;
}

export interface OutputSegment {
  type: 'text' | 'redacted';
  content: string;
  category?: RuleCategory;
  ruleName?: string;
  originalLength?: number;
}

export interface MaskingResult {
  maskedText: string;
  segments: OutputSegment[];
  entities: DetectedEntity[];
  /** Ephemeral placeholder-to-original mappings kept strictly in browser memory only. */
  temporaryMappings: TemporaryMapping[];
  uniquePlaceholderCount: number;
  categoryCounts: Record<string, number>;
  executionMs: number;
  hasSensitiveData: boolean;
  requiresNebiusRedirect: boolean;
  invalidRules: string[];
}

export type PersonaRole = 'employee' | 'analyst' | 'admin';

export interface Persona {
  id: PersonaRole;
  name: string;
  title: string;
  email: string;
  department: string;
  summary: string;
  defaultView: NavView;
}

export type EnablementStatus = 'recommended' | 'planned' | 'completed';

export interface DepartmentInsight {
  id: string;
  name: string;
  autoMaskedPrompts: number;
  nebiusRedirects: number;
  confirmedLeaks: number;
  primaryPattern: string;
  insightText: string;
  recommendedAction: string;
  enablementStatus: EnablementStatus;
}

export type EscalationType = 'strike_3_bypass' | 'broad_oauth';
export type EscalationStatus = 'pending' | 'reviewing' | 'resolved';
export type RemediationStatus = EscalationStatus;

/**
 * Exact 7-field metadata payload permitted between the Chrome extension
 * and the local Express backend. Raw prompts, secrets, masked prompt text,
 * and temporary mappings are strictly forbidden.
 */
export interface EscalationMetadataPayload {
  eventId: string;
  timestamp: string;
  domain: string;
  detectedPatternTypes: RuleCategory[];
  patternCounts: Record<string, number>;
  strikeCount: number;
  status: EscalationStatus;
}

export interface BackendEscalationRecord extends EscalationMetadataPayload {
  receivedAt: string;
  coachingNote: string;
  source: 'extension';
}

export interface EscalationEvent {
  id: string;
  eventType: EscalationType;
  syntheticEmail: string;
  department: string;
  destinationDomain: string;
  redactedPatternType: string;
  detectedPatternTypes?: string[];
  patternCounts?: Record<string, number>;
  strikeCount: number;
  oauthScope?: string;
  timestamp: string;
  receivedAt?: string;
  status: EscalationStatus;
  coachingNote: string;
  source: 'seeded' | 'sandbox' | 'extension';
}

export interface SandboxPreset {
  id: string;
  label: string;
  destination: string;
  prompt: string;
  fileName?: string;
  description: string;
}

export interface GuardrailConfig {
  strikeThreshold: number;
  nebiusEndpointPlaceholder: string;
  allowSelfFixCopy: boolean;
  detectInternalAttachments: boolean;
}

export interface KpiMetrics {
  promptsAutoMasked: number;
  confirmedLeaks: number;
  selfResolvedCount: number;
  nebiusRedirects: number;
}
