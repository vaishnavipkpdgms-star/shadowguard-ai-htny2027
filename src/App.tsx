/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, ShieldCheck } from 'lucide-react';
import { AegisLogo } from './components/AegisLogo';
import { DepartmentInsightsView } from './components/DepartmentInsightsView';
import { EscalationQueueView } from './components/EscalationQueueView';
import { ExtensionBlueprintView } from './components/ExtensionBlueprintView';
import { MaskingSimulator } from './components/MaskingSimulator';
import { NebiusHandoffModal } from './components/NebiusHandoffModal';
import { OverviewView } from './components/OverviewView';
import { PolicyRulesView } from './components/PolicyRulesView';
import { SecurityGuidanceView } from './components/SecurityGuidanceView';
import { Sidebar } from './components/Sidebar';
import {
  INITIAL_DEPARTMENTS,
  INITIAL_ESCALATIONS,
  INITIAL_GUARDRAIL_CONFIG,
  INITIAL_KPI_METRICS,
  SYNTHETIC_PERSONAS,
} from './data/syntheticData';
import { DEFAULT_POLICY_RULES } from './engine/defaultRules';
import { validateEscalationPatch } from './engine/escalationSchema';
import {
  BackendEscalationRecord,
  DepartmentInsight,
  EnablementStatus,
  EscalationEvent,
  EscalationStatus,
  GuardrailConfig,
  KpiMetrics,
  NavView,
  PersonaRole,
  PolicyRule,
  RuleAction,
} from './engine/types';

/**
 * Only non-sensitive demo metadata (rules, aggregate counters, department
 * statuses, and metadata-only escalation records) is stored locally.
 * Raw prompts and detected secret values are NEVER persisted or transmitted.
 */
const STORAGE_KEY = 'aegismask_demo_state_v1';

interface PersistedDemoState {
  metrics: KpiMetrics;
  rules: PolicyRule[];
  config: GuardrailConfig;
  departments: DepartmentInsight[];
  escalations: EscalationEvent[];
}

function mergeDefaultRules(savedRules: PolicyRule[]): PolicyRule[] {
  const byId = new Map(savedRules.map((r) => [r.id, r]));
  const merged = savedRules.map((rule) => {
    // Upgrade legacy combined or nested-quantifier project rule to the latest linear-time Phase 2 pattern
    if (
      rule.id === 'rule-internal-projects' &&
      (rule.pattern.includes('Board-Deck-Draft') ||
        rule.pattern.includes('(?:-[A-Za-z0-9]+)+'))
    ) {
      const latest = DEFAULT_POLICY_RULES.find((d) => d.id === rule.id);
      return latest ? { ...latest, enabled: rule.enabled, action: rule.action } : rule;
    }
    return rule;
  });

  // Append any newly introduced built-in rules right after internal projects
  for (const def of DEFAULT_POLICY_RULES) {
    if (!byId.has(def.id)) {
      const idx = merged.findIndex((r) => r.id === 'rule-internal-projects');
      if (def.id === 'rule-financial-tags' && idx !== -1) {
        merged.splice(idx + 1, 0, def);
      } else {
        merged.push(def);
      }
    }
  }
  return merged;
}

function normalizeLegacyStatus(raw: string): EscalationStatus {
  if (raw === 'open' || raw === 'pending') return 'pending';
  if (raw === 'in_review' || raw === 'reviewing') return 'reviewing';
  return 'resolved';
}

function mapBackendRecord(record: BackendEscalationRecord): EscalationEvent {
  return {
    id: record.eventId,
    eventType: 'strike_3_bypass',
    syntheticEmail: 'Anonymous (metadata-only)',
    department: 'Extension Test Scope',
    destinationDomain: record.domain,
    redactedPatternType: record.detectedPatternTypes.join(', '),
    detectedPatternTypes: [...record.detectedPatternTypes],
    patternCounts: { ...record.patternCounts },
    strikeCount: record.strikeCount,
    timestamp: record.timestamp,
    receivedAt: record.receivedAt,
    status: record.status,
    coachingNote: record.coachingNote,
    source: 'extension',
  };
}

function loadDemoState(): PersistedDemoState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedDemoState>;
      if (
        parsed.metrics &&
        Array.isArray(parsed.rules) &&
        parsed.config &&
        Array.isArray(parsed.departments) &&
        Array.isArray(parsed.escalations)
      ) {
        return {
          metrics: parsed.metrics,
          rules: mergeDefaultRules(parsed.rules),
          config: parsed.config,
          departments: parsed.departments,
          escalations: parsed.escalations
            .filter((e) => e.source !== 'extension')
            .map((e) => ({
              ...e,
              status: normalizeLegacyStatus(e.status),
            })),
        };
      }
    }
  } catch {
    // Ignore storage read errors in sandboxed iframes
  }
  return {
    metrics: INITIAL_KPI_METRICS,
    rules: DEFAULT_POLICY_RULES,
    config: INITIAL_GUARDRAIL_CONFIG,
    departments: INITIAL_DEPARTMENTS,
    escalations: INITIAL_ESCALATIONS,
  };
}

const VIEW_META: Record<NavView, { title: string; subtitle: string }> = {
  overview: {
    title: 'Overview Dashboard',
    subtitle: 'Local auto-masking, friendly nudges, and zero-leak team insights.',
  },
  sandbox: {
    title: 'Live Prompt Masking Sandbox',
    subtitle: 'Type or load synthetic prompts to test local redaction and 3-strike coaching.',
  },
  departments: {
    title: 'Anonymous Department Insights',
    subtitle: 'Privacy-safe aggregate statistics with zero individual employee surveillance.',
  },
  escalations: {
    title: 'Escalation Queue',
    subtitle: 'High-signal Strike-3 raw bypasses and broad OAuth permission alerts only.',
  },
  policies: {
    title: 'Policy Rules',
    subtitle: 'Configure client-side detection patterns, actions, and nudge thresholds.',
  },
  guidance: {
    title: 'Security & Privacy Guidance',
    subtitle: 'Non-sensitive cybersecurity references fetched server-side via Tavily.',
  },
  extension: {
    title: 'Chrome Extension Blueprint',
    subtitle: 'Future Manifest V3 integration reusing the shared local masking engine.',
  },
};

export default function App() {
  const [state, setState] = useState<PersistedDemoState>(() => loadDemoState());
  const [backendEvents, setBackendEvents] = useState<EscalationEvent[]>([]);
  const [backendStatus, setBackendStatus] = useState<'connected' | 'offline' | 'loading'>('loading');
  const [activeView, setActiveView] = useState<NavView>('overview');
  const [personaRole, setPersonaRole] = useState<PersonaRole>('admin');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Ephemeral in-memory Nebius handoff modal payload (never persisted to storage)
  const [nebiusModalPayload, setNebiusModalPayload] = useState<{
    open: boolean;
    maskedPrompt: string;
    destination: string;
    attachedFileName: string | null;
    redactedCount: number;
  }>({
    open: false,
    maskedPrompt: '',
    destination: 'chat.external-ai.example',
    attachedFileName: null,
    redactedCount: 0,
  });

  const refreshBackendEscalations = useCallback(async () => {
    setBackendStatus((prev) => (prev === 'connected' ? prev : 'loading'));
    try {
      const response = await fetch('/api/escalations', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        setBackendStatus('offline');
        return;
      }
      const data = (await response.json()) as {
        ok?: boolean;
        events?: BackendEscalationRecord[];
      };
      if (data.ok && Array.isArray(data.events)) {
        setBackendEvents(data.events.map(mapBackendRecord));
        setBackendStatus('connected');
      } else {
        setBackendStatus('offline');
      }
    } catch {
      setBackendStatus('offline');
    }
  }, []);

  useEffect(() => {
    void refreshBackendEscalations();
  }, [refreshBackendEscalations]);

  useEffect(() => {
    if (activeView === 'escalations' || activeView === 'overview') {
      void refreshBackendEscalations();
    }
  }, [activeView, refreshBackendEscalations]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage write errors in restricted contexts
    }
  }, [state]);

  const combinedEscalations = useMemo(
    () => [...backendEvents, ...state.escalations],
    [backendEvents, state.escalations]
  );

  // Derive live KPI metrics including backend-received Strike-3 metadata records
  const effectiveMetrics = useMemo<KpiMetrics>(
    () => ({
      ...state.metrics,
      promptsAutoMasked: state.metrics.promptsAutoMasked + backendEvents.length,
    }),
    [state.metrics, backendEvents.length]
  );

  const activePersona = useMemo(
    () =>
      SYNTHETIC_PERSONAS.find((p) => p.id === personaRole) ??
      SYNTHETIC_PERSONAS[2],
    [personaRole]
  );

  const openEscalationsCount = useMemo(
    () => combinedEscalations.filter((e) => e.status === 'pending').length,
    [combinedEscalations]
  );

  const handleSelectPersona = (role: PersonaRole) => {
    setPersonaRole(role);
    const persona = SYNTHETIC_PERSONAS.find((p) => p.id === role);
    if (persona) {
      setActiveView(persona.defaultView);
    }
  };

  const bumpDepartmentCount = (
    departments: DepartmentInsight[],
    departmentName: string,
    field: 'autoMaskedPrompts' | 'nebiusRedirects'
  ) =>
    departments.map((dept) =>
      dept.name.toLowerCase() === departmentName.toLowerCase()
        ? { ...dept, [field]: dept[field] + 1 }
        : dept
    );

  const handleSelfFix = (department: string) => {
    setState((prev) => ({
      ...prev,
      metrics: {
        ...prev.metrics,
        promptsAutoMasked: prev.metrics.promptsAutoMasked + 1,
        selfResolvedCount: prev.metrics.selfResolvedCount + 1,
      },
      departments: bumpDepartmentCount(
        prev.departments,
        department,
        'autoMaskedPrompts'
      ),
    }));
  };

  const handleNebiusRedirect = (payload: {
    maskedPrompt: string;
    destination: string;
    attachedFileName: string | null;
    redactedCount: number;
    department: string;
  }) => {
    setState((prev) => ({
      ...prev,
      metrics: {
        ...prev.metrics,
        promptsAutoMasked:
          payload.redactedCount > 0
            ? prev.metrics.promptsAutoMasked + 1
            : prev.metrics.promptsAutoMasked,
        selfResolvedCount:
          payload.redactedCount > 0
            ? prev.metrics.selfResolvedCount + 1
            : prev.metrics.selfResolvedCount,
        nebiusRedirects: prev.metrics.nebiusRedirects + 1,
      },
      departments: prev.departments.map((dept) =>
        dept.name.toLowerCase() === payload.department.toLowerCase()
          ? {
              ...dept,
              autoMaskedPrompts:
                payload.redactedCount > 0
                  ? dept.autoMaskedPrompts + 1
                  : dept.autoMaskedPrompts,
              nebiusRedirects: dept.nebiusRedirects + 1,
            }
          : dept
      ),
    }));

    setNebiusModalPayload({
      open: true,
      maskedPrompt: payload.maskedPrompt,
      destination: payload.destination,
      attachedFileName: payload.attachedFileName,
      redactedCount: payload.redactedCount,
    });
  };

  const handleStrikeThreeEscalation = (payload: {
    syntheticEmail: string;
    department: string;
    destinationDomain: string;
    redactedPatternType: string;
    strikeCount: number;
  }) => {
    const nextNumber = 2042 + state.escalations.filter((e) => e.source === 'sandbox').length;
    const types = payload.redactedPatternType
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const counts: Record<string, number> = {};
    for (const t of types) counts[t] = (counts[t] ?? 0) + 1;

    const newEvent: EscalationEvent = {
      id: `ESC-${nextNumber}`,
      eventType: 'strike_3_bypass',
      syntheticEmail: payload.syntheticEmail,
      department: payload.department,
      destinationDomain: payload.destinationDomain,
      redactedPatternType: payload.redactedPatternType,
      detectedPatternTypes: types,
      patternCounts: counts,
      strikeCount: payload.strikeCount,
      timestamp: new Date().toISOString(),
      status: 'pending',
      coachingNote: '',
      source: 'sandbox',
    };

    setState((prev) => ({
      ...prev,
      metrics: {
        ...prev.metrics,
        promptsAutoMasked: prev.metrics.promptsAutoMasked + 1,
      },
      escalations: [newEvent, ...prev.escalations],
    }));
  };

  const handleUpdateEscalationStatus = async (
    id: string,
    status: EscalationStatus
  ): Promise<{ ok: boolean; error?: string }> => {
    const isBackend = backendEvents.some((e) => e.id === id);
    if (isBackend) {
      try {
        const res = await fetch(`/api/escalations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          event?: BackendEscalationRecord;
        };
        if (!res.ok || !data.ok || !data.event) {
          return { ok: false, error: data.error ?? 'Failed to update status.' };
        }
        const mapped = mapBackendRecord(data.event);
        setBackendEvents((prev) => prev.map((e) => (e.id === id ? mapped : e)));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Local backend unavailable.' };
      }
    }

    setState((prev) => ({
      ...prev,
      escalations: prev.escalations.map((e) =>
        e.id === id ? { ...e, status } : e
      ),
    }));
    return { ok: true };
  };

  const handleUpdateCoachingNote = async (
    id: string,
    coachingNote: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const check = validateEscalationPatch({ coachingNote });
    if (!check.ok) {
      return { ok: false, error: check.error };
    }

    const isBackend = backendEvents.some((e) => e.id === id);
    if (isBackend) {
      try {
        const res = await fetch(`/api/escalations/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ coachingNote: check.value.coachingNote ?? '' }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          event?: BackendEscalationRecord;
        };
        if (!res.ok || !data.ok || !data.event) {
          return { ok: false, error: data.error ?? 'Note rejected by local backend.' };
        }
        const mapped = mapBackendRecord(data.event);
        setBackendEvents((prev) => prev.map((e) => (e.id === id ? mapped : e)));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Local backend unavailable.' };
      }
    }

    setState((prev) => ({
      ...prev,
      escalations: prev.escalations.map((e) =>
        e.id === id ? { ...e, coachingNote: check.value.coachingNote ?? '' } : e
      ),
    }));
    return { ok: true };
  };

  const handleClearLocalRecords = async () => {
    try {
      const res = await fetch('/api/escalations', { method: 'DELETE' });
      if (res.ok) {
        setBackendEvents([]);
      }
    } catch {
      setBackendStatus('offline');
    }
  };

  const handleUpdateEnablementStatus = (id: string, enablementStatus: EnablementStatus) => {
    setState((prev) => ({
      ...prev,
      departments: prev.departments.map((d) =>
        d.id === id ? { ...d, enablementStatus } : d
      ),
    }));
  };

  const handleToggleRule = (id: string) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      ),
    }));
  };

  const handleUpdateRuleAction = (id: string, action: RuleAction) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === id ? { ...r, action } : r)),
    }));
  };

  const handleUpdateRulePattern = (
    id: string,
    pattern: string,
    sampleMatch: string
  ) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.map((r) =>
        r.id === id ? { ...r, pattern, sampleMatch } : r
      ),
    }));
  };

  const handleAddCustomRule = (rule: PolicyRule) => {
    setState((prev) => ({
      ...prev,
      rules: [rule, ...prev.rules],
    }));
  };

  const handleDeleteCustomRule = (id: string) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.filter((r) => r.id !== id),
    }));
  };

  const handleResetRules = () => {
    setState((prev) => ({
      ...prev,
      rules: DEFAULT_POLICY_RULES,
      config: INITIAL_GUARDRAIL_CONFIG,
    }));
  };

  const handleUpdateConfig = (patch: Partial<GuardrailConfig>) => {
    setState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
  };

  const currentMeta = VIEW_META[activeView];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        openEscalationsCount={openEscalationsCount}
        personas={SYNTHETIC_PERSONAS}
        activePersona={activePersona}
        onSelectPersona={handleSelectPersona}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="lg:pl-64 flex min-h-screen flex-col">
        {/* Clean single-row top header */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-[#CBD5E1] bg-white/95 backdrop-blur px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[#CBD5E1] p-2 text-[#0F172A] hover:bg-slate-50 lg:hidden shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 lg:hidden shrink-0">
              <AegisLogo mode="emblem" size={26} />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold tracking-tight text-[#0F172A] truncate">
                {currentMeta.title}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 truncate">
                {currentMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeView !== 'sandbox' && (
              <button
                type="button"
                onClick={() => setActiveView('sandbox')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Test Prompt Sandbox</span>
              </button>
            )}
          </div>
        </header>

        {/* Main content viewport */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          {activeView === 'overview' && (
            <OverviewView
              metrics={effectiveMetrics}
              rules={state.rules}
              config={state.config}
              activePersona={activePersona}
              departments={state.departments}
              escalations={combinedEscalations}
              onNavigate={setActiveView}
              onSelfFix={handleSelfFix}
              onNebiusRedirect={handleNebiusRedirect}
              onStrikeThreeEscalation={handleStrikeThreeEscalation}
              onUpdateEscalationStatus={(id, status) => {
                void handleUpdateEscalationStatus(id, status);
              }}
            />
          )}

          {activeView === 'sandbox' && (
            <div className="space-y-6">
              <MaskingSimulator
                mode="full"
                rules={state.rules}
                config={state.config}
                activePersona={activePersona}
                onSelfFix={handleSelfFix}
                onNebiusRedirect={handleNebiusRedirect}
                onStrikeThreeEscalation={handleStrikeThreeEscalation}
                onOpenEscalations={() => setActiveView('escalations')}
              />
            </div>
          )}

          {activeView === 'departments' && (
            <DepartmentInsightsView
              departments={state.departments}
              onUpdateEnablementStatus={handleUpdateEnablementStatus}
            />
          )}

          {activeView === 'escalations' && (
            <EscalationQueueView
              escalations={combinedEscalations}
              backendStatus={backendStatus}
              backendRecordCount={backendEvents.length}
              onRefreshBackend={() => {
                void refreshBackendEscalations();
              }}
              onClearLocalRecords={handleClearLocalRecords}
              onUpdateStatus={handleUpdateEscalationStatus}
              onUpdateCoachingNote={handleUpdateCoachingNote}
              onOpenSandbox={() => setActiveView('sandbox')}
            />
          )}

          {activeView === 'policies' && (
            <PolicyRulesView
              rules={state.rules}
              config={state.config}
              onToggleRule={handleToggleRule}
              onUpdateRuleAction={handleUpdateRuleAction}
              onUpdateRulePattern={handleUpdateRulePattern}
              onAddCustomRule={handleAddCustomRule}
              onDeleteCustomRule={handleDeleteCustomRule}
              onResetRules={handleResetRules}
              onUpdateConfig={handleUpdateConfig}
            />
          )}

          {activeView === 'guidance' && <SecurityGuidanceView />}

          {activeView === 'extension' && <ExtensionBlueprintView />}
        </main>
      </div>

      {/* Honest Nebius Placeholder Handoff Modal */}
      <NebiusHandoffModal
        open={nebiusModalPayload.open}
        onClose={() =>
          setNebiusModalPayload((prev) => ({ ...prev, open: false }))
        }
        maskedPrompt={nebiusModalPayload.maskedPrompt}
        originalDestination={nebiusModalPayload.destination}
        endpointPlaceholder={state.config.nebiusEndpointPlaceholder}
        attachedFileName={nebiusModalPayload.attachedFileName}
        redactedCount={nebiusModalPayload.redactedCount}
      />
    </div>
  );
}
