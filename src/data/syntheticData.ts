import {
  DepartmentInsight,
  EscalationEvent,
  GuardrailConfig,
  KpiMetrics,
  Persona,
  SandboxPreset,
} from '../engine/types';

export const SYNTHETIC_PERSONAS: Persona[] = [
  {
    id: 'employee',
    name: 'Priya Nair',
    title: 'Finance Analyst',
    email: 'priya.nair@acme-synth.example',
    department: 'Finance',
    summary:
      'Summarizes spreadsheets and drafts emails. Prefers instant [REDACTED] cleanup and one-click redirect to Nebius.',
    defaultView: 'sandbox',
  },
  {
    id: 'analyst',
    name: 'Rohan Verma',
    title: 'Security Operations',
    email: 'rohan.verma@acme-synth.example',
    department: 'Security Operations',
    summary:
      'Wants zero false positives. Only alerted on Strike-3 repeated raw bypasses or broad OAuth permissions.',
    defaultView: 'escalations',
  },
  {
    id: 'admin',
    name: 'Ananya Das',
    title: 'Enterprise AI Lead',
    email: 'ananya.das@acme-synth.example',
    department: 'IT & AI Enablement',
    summary:
      'Reviews anonymous department metrics to prioritize Nebius workshops and IDE licenses.',
    defaultView: 'overview',
  },
];

/**
 * Exact baseline KPI metrics from AegisMask Specification Section 5:
 * 142 Prompts Auto-Masked, 0 Confirmed External Leaks, 98.6% Self-Resolved (140/142), 64 Nebius Redirects.
 */
export const INITIAL_KPI_METRICS: KpiMetrics = {
  promptsAutoMasked: 142,
  confirmedLeaks: 0,
  selfResolvedCount: 140,
  nebiusRedirects: 64,
};

export const INITIAL_GUARDRAIL_CONFIG: GuardrailConfig = {
  strikeThreshold: 3,
  nebiusEndpointPlaceholder: 'https://nebius-enterprise.placeholder.internal/workspace',
  allowSelfFixCopy: true,
  detectInternalAttachments: true,
};

/**
 * Anonymous department aggregates reconciling exactly to 142 masked prompts,
 * 64 Nebius redirects, and 0 external leaks.
 * First 3 rows match Section 5.1 of the specification verbatim.
 */
export const INITIAL_DEPARTMENTS: DepartmentInsight[] = [
  {
    id: 'dept-finance',
    name: 'Finance',
    autoMaskedPrompts: 5,
    nebiusRedirects: 4,
    confirmedLeaks: 0,
    primaryPattern: 'Internal Project Tags',
    insightText: '5 secret prompts auto-redacted this week — 0 leaks. Schedule Nebius spreadsheet workshop.',
    recommendedAction: 'Schedule Nebius spreadsheet workshop',
    enablementStatus: 'recommended',
  },
  {
    id: 'dept-cloud-eng',
    name: 'Cloud Engineering',
    autoMaskedPrompts: 18,
    nebiusRedirects: 15,
    confirmedLeaks: 0,
    primaryPattern: 'API Credentials',
    insightText: 'API key patterns auto-masked locally. Enable Nebius IDE plugin for engineering team.',
    recommendedAction: 'Enable Nebius IDE plugin',
    enablementStatus: 'planned',
  },
  {
    id: 'dept-sales',
    name: 'Enterprise Sales',
    autoMaskedPrompts: 9,
    nebiusRedirects: 7,
    confirmedLeaks: 0,
    primaryPattern: 'Customer Emails',
    insightText: 'Customer emails auto-redacted in proposal drafts. Share Nebius CRM prompt templates.',
    recommendedAction: 'Share Nebius CRM prompt templates',
    enablementStatus: 'recommended',
  },
  {
    id: 'dept-platform',
    name: 'Platform Infrastructure',
    autoMaskedPrompts: 34,
    nebiusRedirects: 16,
    confirmedLeaks: 0,
    primaryPattern: 'Bearer Tokens & Keys',
    insightText: 'Repeated debugging prompts masked auth headers. Roll out log sanitization snippet guide.',
    recommendedAction: 'Distribute safe debugging guide',
    enablementStatus: 'recommended',
  },
  {
    id: 'dept-support',
    name: 'Customer Support',
    autoMaskedPrompts: 25,
    nebiusRedirects: 5,
    confirmedLeaks: 0,
    primaryPattern: 'Emails & Phone Numbers',
    insightText: 'Ticket summaries routinely auto-redacted contact PII. Introduce Nebius reply helper.',
    recommendedAction: 'Enable Nebius reply templates',
    enablementStatus: 'recommended',
  },
  {
    id: 'dept-people',
    name: 'People Operations',
    autoMaskedPrompts: 21,
    nebiusRedirects: 6,
    confirmedLeaks: 0,
    primaryPattern: 'Internal Emails',
    insightText: 'Policy drafting prompts masked internal identifiers locally. Host privacy office hours.',
    recommendedAction: 'Run HR AI privacy briefing',
    enablementStatus: 'planned',
  },
  {
    id: 'dept-design',
    name: 'Product Design',
    autoMaskedPrompts: 16,
    nebiusRedirects: 4,
    confirmedLeaks: 0,
    primaryPattern: 'Internal Project Tags',
    insightText: 'Roadmap copy prompts cleaned codenames automatically. Link Nebius design critique space.',
    recommendedAction: 'Add Nebius workspace bookmark',
    enablementStatus: 'completed',
  },
  {
    id: 'dept-legal',
    name: 'Legal & Compliance',
    autoMaskedPrompts: 14,
    nebiusRedirects: 7,
    confirmedLeaks: 0,
    primaryPattern: 'Project & Merger Tags',
    insightText: 'High Nebius adoption on contract review drafts. Continue quarterly guardrail refresh.',
    recommendedAction: 'Share redaction best practices',
    enablementStatus: 'completed',
  },
];

/**
 * Strictly High-Signal escalation feed (Strike-3 raw bypasses & broad OAuth only).
 * Zero raw prompt text or secret values are included anywhere in escalation records.
 */
export const INITIAL_ESCALATIONS: EscalationEvent[] = [
  {
    id: 'ESC-2041',
    eventType: 'strike_3_bypass',
    syntheticEmail: 'dev.karthik@acme-synth.example',
    department: 'Cloud Engineering',
    destinationDomain: 'chat.external-ai.example',
    redactedPatternType: 'API_KEY',
    detectedPatternTypes: ['API_KEY'],
    patternCounts: { API_KEY: 1 },
    strikeCount: 3,
    timestamp: '2026-12-30T09:42:00.000Z',
    status: 'pending',
    coachingNote: '',
    source: 'seeded',
  },
  {
    id: 'ESC-2040',
    eventType: 'broad_oauth',
    syntheticEmail: 'ops.meera@acme-synth.example',
    department: 'Enterprise Sales',
    destinationDomain: 'mail-summarizer-ext.example',
    redactedPatternType: 'OAUTH_SCOPE',
    strikeCount: 1,
    oauthScope: 'Mail.Read',
    timestamp: '2026-12-30T08:15:00.000Z',
    status: 'reviewing',
    coachingNote: 'Reached out with approved Nebius mail plugin alternative.',
    source: 'seeded',
  },
  {
    id: 'ESC-2039',
    eventType: 'strike_3_bypass',
    syntheticEmail: 'analyst.sanjay@acme-synth.example',
    department: 'Finance',
    destinationDomain: 'quick-slides-ai.example',
    redactedPatternType: 'INTERNAL_PROJECT, EMAIL',
    detectedPatternTypes: ['INTERNAL_PROJECT', 'EMAIL'],
    patternCounts: { INTERNAL_PROJECT: 1, EMAIL: 2 },
    strikeCount: 3,
    timestamp: '2026-12-29T16:28:00.000Z',
    status: 'resolved',
    coachingNote: 'Completed friendly 5-minute walkthrough of Nebius spreadsheet assistant.',
    source: 'seeded',
  },
  {
    id: 'ESC-2038',
    eventType: 'broad_oauth',
    syntheticEmail: 'coord.tara@acme-synth.example',
    department: 'People Operations',
    destinationDomain: 'calendar-copilot-ext.example',
    redactedPatternType: 'OAUTH_SCOPE',
    strikeCount: 1,
    oauthScope: 'Mail.ReadWrite',
    timestamp: '2026-12-28T11:05:00.000Z',
    status: 'resolved',
    coachingNote: 'Unapproved extension permission revoked by IT; no mail data exported.',
    source: 'seeded',
  },
];

export const SANDBOX_PRESETS: SandboxPreset[] = [
  {
    id: 'preset-all-categories',
    label: 'All 4 Categories (Multi-Match)',
    destination: 'chat.external-ai.example',
    prompt:
      'For Project-Orion-Q4-Merger (ref FY26-Forecast and COST-CENTER-FIN01), share the summary with client.rahul@synth-bank.example and finance.lead@acme-synth.example. Rotate key AKIAIOSFODNN7EXAMPLE and backup sk_test_9911223344556677 before updating Project-Orion-Q4-Merger.',
    description: 'Demonstrates multiple matches and numbered placeholders across API keys, emails, internal projects, and financial tags.',
  },
  {
    id: 'preset-invoice',
    label: 'Invoice & API Key',
    destination: 'chat.external-ai.example',
    prompt:
      'Summarize invoice for client.rahul@synth-bank.example using key AKIAIOSFODNN7EXAMPLE and send follow-up notes.',
    description: 'Uses the exact synthetic API key and customer email examples from the AegisMask specification.',
  },
  {
    id: 'preset-merger',
    label: 'Project Merger Draft',
    destination: 'public-writer-tool.example',
    prompt:
      'Rewrite this executive summary for Project-Orion-Q4-Merger and FY26-Budget. Copy finance.lead@acme-synth.example and call +1-555-014-8821 before sharing Project-Orion-Q4-Merger timelines.',
    fileName: 'Q4-Merger-Board-Summary-Draft.xlsx',
    description: 'Demonstrates duplicate placeholder reuse ([REDACTED_INTERNAL_PROJECT_1]) plus financial tag and attachment detection.',
  },
  {
    id: 'preset-debug',
    label: 'Cloud Debugging Log',
    destination: 'code-assistant-ext.example',
    prompt:
      'Why is my request failing with Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJzeW50aF8wMSJ9.abc123def456ghi789 and key AKIAIOSFODNN7EXAMPLE hitting 10.24.18.104?',
    description: 'Shows multi-category masking across JWT tokens and cloud credentials (enable Private Network IP rule to mask 10.24.18.104).',
  },
  {
    id: 'preset-safe',
    label: 'Normal Prompt (Unchanged)',
    destination: 'chat.external-ai.example',
    prompt:
      'Explain the difference between zero-based budgeting and incremental budgeting with two short examples for a new analyst.',
    description: 'Shows zero false positives and leaves normal prompts completely unchanged.',
  },
];

export const EXTERNAL_DESTINATIONS = [
  'chat.external-ai.example',
  'public-writer-tool.example',
  'code-assistant-ext.example',
  'quick-slides-ai.example',
];

export const EXTENSION_MANIFEST_BLUEPRINT = `{
  "manifest_version": 3,
  "name": "AegisMask – Local Privacy Guardrail (Test Scope)",
  "version": "0.4.0",
  "description": "Local client-side prompt masking companion for the documented AegisMask test AI webpage. Sends metadata only on Strike 3.",
  "permissions": ["storage"],
  "host_permissions": [
    "http://localhost:3000/extension-test-ai.html",
    "http://127.0.0.1:3000/extension-test-ai.html",
    "http://localhost:3000/api/*",
    "http://127.0.0.1:3000/api/*"
  ],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "action": {
    "default_popup": "popup.html",
    "default_title": "AegisMask – Local Privacy Guardrail",
    "default_icon": {
      "16": "icons/aegismask-active-16.png",
      "32": "icons/aegismask-active-32.png",
      "48": "icons/aegismask-active-48.png",
      "128": "icons/aegismask-active-128.png"
    }
  },
  "content_scripts": [
    {
      "matches": [
        "http://localhost:3000/extension-test-ai.html",
        "http://127.0.0.1:3000/extension-test-ai.html"
      ],
      "js": ["content-script.js"],
      "run_at": "document_idle"
    }
  ]
}`;

export const EXTENSION_HOOK_SNIPPET = `// Future Chrome Extension content script reusing src/engine/maskingEngine.ts
import { runLocalMasking } from './engine/maskingEngine';
import { DEFAULT_POLICY_RULES } from './engine/defaultRules';

function inspectBeforeSubmit(rawPrompt: string) {
  // Runs 100% locally inside the browser tab (< 50ms)
  const result = runLocalMasking(rawPrompt, DEFAULT_POLICY_RULES);

  if (!result.hasSensitiveData) {
    return { allowSubmit: true, text: rawPrompt };
  }

  // Update toolbar icon badge: navy shield + amber dot
  chrome.runtime.sendMessage({ type: 'SET_ICON_STATE', state: 'nudge' });

  // Pause submission locally and display friendly non-punitive nudge banner
  return {
    allowSubmit: false,
    maskedPrompt: result.maskedText,
    categories: result.categoryCounts,
    requiresNebiusRedirect: result.requiresNebiusRedirect,
  };
}`;
