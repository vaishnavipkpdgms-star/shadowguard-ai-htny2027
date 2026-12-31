import { ArrowUpRight, Lock } from 'lucide-react';
import {
  DepartmentInsight,
  EscalationEvent,
  GuardrailConfig,
  KpiMetrics,
  NavView,
  Persona,
  PolicyRule,
  RemediationStatus,
} from '../engine/types';
import { KpiStrip } from './KpiStrip';
import { MaskingSimulator } from './MaskingSimulator';

interface OverviewViewProps {
  metrics: KpiMetrics;
  rules: PolicyRule[];
  config: GuardrailConfig;
  activePersona: Persona;
  departments: DepartmentInsight[];
  escalations: EscalationEvent[];
  onNavigate: (view: NavView) => void;
  onSelfFix: (department: string) => void;
  onNebiusRedirect: (payload: {
    maskedPrompt: string;
    destination: string;
    attachedFileName: string | null;
    redactedCount: number;
    department: string;
  }) => void;
  onStrikeThreeEscalation: (payload: {
    syntheticEmail: string;
    department: string;
    destinationDomain: string;
    redactedPatternType: string;
    strikeCount: number;
  }) => void;
  onUpdateEscalationStatus: (id: string, status: RemediationStatus) => void;
}

const STATUS_LABEL: Record<RemediationStatus, string> = {
  pending: 'Pending',
  reviewing: 'Reviewing',
  resolved: 'Resolved',
};

const STATUS_TEXT_CLASS: Record<RemediationStatus, string> = {
  pending: 'text-[#DC2626] font-semibold',
  reviewing: 'text-[#D97706] font-semibold',
  resolved: 'text-[#059669] font-semibold',
};

export function OverviewView({
  metrics,
  rules,
  config,
  activePersona,
  departments,
  escalations,
  onNavigate,
  onSelfFix,
  onNebiusRedirect,
  onStrikeThreeEscalation,
  onUpdateEscalationStatus,
}: OverviewViewProps) {
  const previewDepartments = departments.slice(0, 5);
  const recentEscalations = escalations.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* 1. Top KPI Summary Strip */}
      <KpiStrip
        metrics={metrics}
        onNavigateEscalations={() => onNavigate('escalations')}
        onNavigateDepartments={() => onNavigate('departments')}
      />

      {/* 2. Interactive Live Masking & Nudge Simulator */}
      <MaskingSimulator
        mode="compact"
        rules={rules}
        config={config}
        activePersona={activePersona}
        onSelfFix={onSelfFix}
        onNebiusRedirect={onNebiusRedirect}
        onStrikeThreeEscalation={onStrikeThreeEscalation}
        onOpenFullSandbox={() => onNavigate('sandbox')}
        onOpenEscalations={() => onNavigate('escalations')}
      />

      {/* 3. Anonymous Department Insights Table & 4. High-Signal Escalation Feed */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Anonymous Department Insights */}
        <section
          aria-label="Anonymous department insights preview"
          className="xl:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                Anonymous Department Insights
              </h2>
              <p className="text-xs text-slate-500">
                Aggregate weekly metrics only · Zero individual names or raw prompts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('departments')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
            >
              View all departments
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-[#F8FAFC] text-xs text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Department</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    Auto-Masked
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    Nebius
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    Leaks
                  </th>
                  <th className="px-5 py-3 font-semibold">Privacy-Safe Insight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {previewDepartments.map((dept) => (
                  <tr key={dept.id} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3.5 font-medium text-[#0F172A] whitespace-nowrap">
                      {dept.name}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                      {dept.autoMaskedPrompts}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-[#1D4ED8]">
                      {dept.nebiusRedirects}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums text-[#059669]">
                      {dept.confirmedLeaks}
                    </td>
                    <td className="px-5 py-3.5 text-xs leading-relaxed text-slate-600 min-w-[220px]">
                      {dept.insightText}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* High-Signal Escalation Feed */}
        <section
          aria-label="High-signal escalation queue preview"
          className="xl:col-span-5 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                High-Signal Escalation Feed
              </h2>
              <p className="text-xs text-slate-500">
                Strike-3 bypasses &amp; broad OAuth scopes only
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('escalations')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
            >
              Manage queue
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-200">
            {recentEscalations.map((evt) => (
              <div key={evt.id} className="px-5 py-3.5 hover:bg-slate-50/70">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-medium text-[#0F172A] truncate">
                      {evt.source === 'extension' ? evt.destinationDomain : evt.syntheticEmail}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 truncate">
                      {evt.eventType === 'broad_oauth'
                        ? `${evt.destinationDomain} · OAuth ${evt.oauthScope}`
                        : `Strike ${evt.strikeCount}/3 · ${evt.redactedPatternType}`}
                    </p>
                  </div>
                  <select
                    aria-label={`Remediation status for ${evt.id}`}
                    value={evt.status}
                    onChange={(e) =>
                      onUpdateEscalationStatus(
                        evt.id,
                        e.target.value as RemediationStatus
                      )
                    }
                    className={`rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] focus:border-[#1D4ED8] focus:outline-none shrink-0 ${
                      STATUS_TEXT_CLASS[evt.status]
                    }`}
                  >
                    {(['pending', 'reviewing', 'resolved'] as RemediationStatus[]).map(
                      (st) => (
                        <option key={st} value={st} className="text-[#0F172A]">
                          {STATUS_LABEL[st]}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  {evt.id.length > 18 ? `${evt.id.slice(0, 18)}…` : evt.id} ·{' '}
                  {evt.source === 'extension' ? 'Live Extension' : evt.department}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Privacy & Synthetic Data Guarantee */}
      <footer className="flex items-start gap-3 rounded-xl border border-[#CBD5E1] bg-white px-5 py-4 text-xs leading-relaxed text-slate-600">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
        <p>
          <span className="font-semibold text-[#0F172A]">
            Privacy &amp; Synthetic Data Guarantee:
          </span>{' '}
          All employee identities (<span className="font-mono">@acme-synth.example</span>),
          sample API keys (<span className="font-mono">AKIAIOSFODNN7EXAMPLE</span>), and
          metrics displayed in this application are 100% synthetic. All prompt masking runs
          locally in your browser memory—raw prompts and secrets are never stored or
          transmitted.
        </p>
      </footer>
    </div>
  );
}
