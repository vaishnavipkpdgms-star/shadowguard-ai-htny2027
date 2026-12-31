import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../engine/defaultRules';
import { buildRiskExplanation } from '../engine/escalationSchema';
import {
  EscalationEvent,
  EscalationStatus,
  EscalationType,
} from '../engine/types';

interface EscalationQueueViewProps {
  escalations: EscalationEvent[];
  backendStatus: 'connected' | 'offline' | 'loading';
  backendRecordCount: number;
  onRefreshBackend: () => void;
  onClearLocalRecords: () => Promise<void>;
  onUpdateStatus: (id: string, status: EscalationStatus) => Promise<{ ok: boolean; error?: string }>;
  onUpdateCoachingNote: (id: string, note: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenSandbox: () => void;
}

const STATUS_LABELS: Record<EscalationStatus, string> = {
  pending: 'Pending',
  reviewing: 'Reviewing',
  resolved: 'Resolved',
};

const STATUS_COLORS: Record<EscalationStatus, string> = {
  pending: 'text-[#DC2626] font-semibold',
  reviewing: 'text-[#D97706] font-semibold',
  resolved: 'text-[#059669] font-semibold',
};

function formatTimestamp(ts: string): string {
  const parsed = Date.parse(ts);
  if (Number.isNaN(parsed)) return ts;
  return new Date(parsed).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sourceLabel(source: EscalationEvent['source']): string {
  if (source === 'extension') return 'Extension (Local Backend)';
  if (source === 'sandbox') return 'Live Sandbox Simulation';
  return 'Synthetic Demo Record';
}

export function EscalationQueueView({
  escalations,
  backendStatus,
  backendRecordCount,
  onRefreshBackend,
  onClearLocalRecords,
  onUpdateStatus,
  onUpdateCoachingNote,
  onOpenSandbox,
}: EscalationQueueViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | EscalationStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | EscalationType>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'extension' | 'seeded' | 'sandbox'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    escalations[0]?.id ?? null
  );
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteFeedback, setNoteFeedback] = useState<{ tone: 'emerald' | 'rose'; text: string } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return escalations.filter((evt) => {
      if (statusFilter !== 'all' && evt.status !== statusFilter) return false;
      if (typeFilter !== 'all' && evt.eventType !== typeFilter) return false;
      if (sourceFilter !== 'all' && evt.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        evt.id.toLowerCase().includes(q) ||
        evt.syntheticEmail.toLowerCase().includes(q) ||
        evt.destinationDomain.toLowerCase().includes(q) ||
        evt.redactedPatternType.toLowerCase().includes(q) ||
        evt.department.toLowerCase().includes(q)
      );
    });
  }, [escalations, statusFilter, typeFilter, sourceFilter, searchQuery]);

  const selectedEvent = useMemo(
    () => escalations.find((e) => e.id === selectedId) ?? filtered[0] ?? null,
    [escalations, selectedId, filtered]
  );

  useEffect(() => {
    setNoteDraft(selectedEvent?.coachingNote ?? '');
    setNoteFeedback(null);
  }, [selectedEvent?.id, selectedEvent?.coachingNote]);

  const counts = useMemo(
    () => ({
      pending: escalations.filter((e) => e.status === 'pending').length,
      reviewing: escalations.filter((e) => e.status === 'reviewing').length,
      resolved: escalations.filter((e) => e.status === 'resolved').length,
    }),
    [escalations]
  );

  const riskInfo = useMemo(() => {
    if (!selectedEvent) return null;
    if (selectedEvent.eventType === 'broad_oauth') {
      return {
        level: 'Elevated' as const,
        headline: `Unapproved broad OAuth scope (${selectedEvent.oauthScope ?? 'Mail.Read'})`,
        rationale: `An external integration on ${selectedEvent.destinationDomain} requested broad mailbox permissions. Revoking or migrating to approved tools prevents unintended inbox exposure.`,
        guidance:
          'Confirm with the team whether the permission is still needed and offer an approved alternative.',
      };
    }
    const types =
      selectedEvent.detectedPatternTypes && selectedEvent.detectedPatternTypes.length > 0
        ? selectedEvent.detectedPatternTypes
        : selectedEvent.redactedPatternType
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    return buildRiskExplanation(
      types,
      selectedEvent.patternCounts,
      selectedEvent.strikeCount,
      selectedEvent.destinationDomain
    );
  }, [selectedEvent]);

  const coachingTemplate = selectedEvent
    ? `Hi! Our AegisMask guardrail noticed a repeated prompt attempt to ${selectedEvent.destinationDomain} involving ${selectedEvent.redactedPatternType.toLowerCase()} patterns (no raw prompt text was logged or read). Next time, feel free to click "Use Safe Prompt" or "Open Safely in Nebius" so you can work smoothly without exposing confidential details.`
    : '';

  const handleCopyCoaching = async () => {
    try {
      await navigator.clipboard.writeText(coachingTemplate);
      setCopiedTemplate(true);
      window.setTimeout(() => setCopiedTemplate(false), 1800);
    } catch {
      setCopiedTemplate(false);
    }
  };

  const handleSaveNote = async () => {
    if (!selectedEvent) return;
    const res = await onUpdateCoachingNote(selectedEvent.id, noteDraft);
    if (res.ok) {
      setNoteFeedback({ tone: 'emerald', text: 'Note saved.' });
    } else {
      setNoteFeedback({
        tone: 'rose',
        text: res.error ?? 'Note rejected by privacy validation.',
      });
    }
  };

  const handleStatusChange = async (id: string, status: EscalationStatus) => {
    const res = await onUpdateStatus(id, status);
    if (!res.ok && selectedEvent?.id === id) {
      setNoteFeedback({
        tone: 'rose',
        text: res.error ?? 'Could not update status on local backend.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Signal policy & local backend sync bar */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#CBD5E1] bg-white px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#059669]" />
          <div className="text-xs leading-relaxed text-slate-600">
            <p className="font-semibold text-[#0F172A]">
              Zero-Noise Escalation Queue — Strike-3 Metadata &amp; Broad OAuth Only
            </p>
            <p className="mt-0.5">
              {backendStatus === 'connected'
                ? `Local backend connected (127.0.0.1) · ${backendRecordCount} live metadata record${backendRecordCount === 1 ? '' : 's'} received.`
                : backendStatus === 'loading'
                  ? 'Checking local metadata backend...'
                  : 'Local metadata backend unavailable — showing synthetic demo & sandbox records only.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 text-xs tabular-nums">
            <span className="font-semibold text-[#DC2626]">{counts.pending} Pending</span>
            <span className="text-slate-300">·</span>
            <span className="font-semibold text-[#D97706]">{counts.reviewing} Reviewing</span>
            <span className="text-slate-300">·</span>
            <span className="font-semibold text-[#059669]">{counts.resolved} Resolved</span>
          </div>

          <button
            type="button"
            onClick={onRefreshBackend}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${backendStatus === 'loading' ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {backendRecordCount > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-rose-50 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Local Records
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs">
              <span className="text-rose-900 font-medium">Clear {backendRecordCount}?</span>
              <button
                type="button"
                onClick={() => {
                  void onClearLocalRecords().then(() => setConfirmClear(false));
                }}
                className="font-semibold text-[#DC2626] hover:underline"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-slate-600 hover:text-[#0F172A]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main split: Table + Incident Detail & Risk Explanation */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-8 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, domain, or category..."
                className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] py-1.5 pl-8 pr-3 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by source"
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(e.target.value as 'all' | 'extension' | 'seeded' | 'sandbox')
                }
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="all">All Sources</option>
                <option value="extension">Extension (Live)</option>
                <option value="sandbox">Sandbox</option>
                <option value="seeded">Synthetic Demo</option>
              </select>

              <select
                aria-label="Filter by event type"
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as 'all' | EscalationType)
                }
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="all">All Types</option>
                <option value="strike_3_bypass">Strike-3 Bypass</option>
                <option value="broad_oauth">Broad OAuth Scope</option>
              </select>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(['all', 'pending', 'reviewing', 'resolved'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      statusFilter === status
                        ? 'bg-white text-[#0F172A] border border-slate-200'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    {status === 'all' ? 'All' : STATUS_LABELS[status]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-[#F8FAFC] text-xs text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold whitespace-nowrap">Event</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Domain</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">
                    Categories &amp; Counts
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                    Strikes
                  </th>
                  <th className="px-5 py-3 font-semibold whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((evt) => {
                  const isSelected = selectedEvent?.id === evt.id;
                  const totalMatches = evt.patternCounts
                    ? Object.values(evt.patternCounts).reduce((sum, n) => sum + n, 0)
                    : null;
                  return (
                    <tr
                      key={evt.id}
                      onClick={() => setSelectedId(evt.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-[#0F172A]">
                          {evt.id.length > 18 ? `${evt.id.slice(0, 18)}…` : evt.id}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatTimestamp(evt.timestamp)} ·{' '}
                          {evt.source === 'extension'
                            ? 'Live Extension'
                            : evt.source === 'sandbox'
                              ? 'Sandbox'
                              : 'Demo'}
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="font-mono text-xs text-[#0F172A] whitespace-nowrap">
                          {evt.destinationDomain}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {evt.source === 'extension' ? 'Anonymous metadata' : evt.department}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs text-[#0F172A]">
                        {evt.eventType === 'broad_oauth' ? (
                          <span>OAuth: {evt.oauthScope}</span>
                        ) : evt.patternCounts ? (
                          <span className="tabular-nums">
                            {Object.entries(evt.patternCounts)
                              .map(([cat, count]) => `${cat} (${count})`)
                              .join(', ')}
                            {totalMatches !== null ? ` · ${totalMatches} total` : ''}
                          </span>
                        ) : (
                          evt.redactedPatternType
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-xs tabular-nums font-semibold text-[#DC2626] whitespace-nowrap">
                        {evt.eventType === 'broad_oauth' ? 'OAuth' : `${evt.strikeCount}/3`}
                      </td>
                      <td
                        className="px-5 py-3.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          aria-label={`Update status for ${evt.id}`}
                          value={evt.status}
                          onChange={(e) =>
                            void handleStatusChange(
                              evt.id,
                              e.target.value as EscalationStatus
                            )
                          }
                          className={`rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs focus:border-[#1D4ED8] focus:outline-none ${
                            STATUS_COLORS[evt.status]
                          }`}
                        >
                          {(['pending', 'reviewing', 'resolved'] as EscalationStatus[]).map(
                            (st) => (
                              <option key={st} value={st} className="text-[#0F172A]">
                                {STATUS_LABELS[st]}
                              </option>
                            )
                          )}
                        </select>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center">
                      <p className="text-sm font-medium text-[#0F172A]">
                        No matching escalation records
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Trigger a Strike-3 metadata event from the Chrome extension test
                        page or simulate one in the Live Prompt Masking Sandbox.
                      </p>
                      <button
                        type="button"
                        onClick={onOpenSandbox}
                        className="mt-3 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF]"
                      >
                        Open Masking Sandbox
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Incident Detail, Pattern Breakdown, Risk Explanation & Notes */}
        <aside className="xl:col-span-4 rounded-xl border border-[#CBD5E1] bg-white p-5 h-fit">
          {selectedEvent && riskInfo ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-slate-500 break-all">
                    {selectedEvent.id}
                  </p>
                  <h2 className="mt-0.5 font-display text-base font-bold text-[#0F172A]">
                    {selectedEvent.eventType === 'broad_oauth'
                      ? 'Broad OAuth Permission Alert'
                      : 'Strike-3 Metadata Escalation'}
                  </h2>
                </div>
                <ShieldAlert className="h-5 w-5 shrink-0 text-[#DC2626]" />
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-slate-500">Source</dt>
                  <dd className="font-medium text-[#0F172A] text-right">
                    {sourceLabel(selectedEvent.source)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-slate-500">Timestamp</dt>
                  <dd className="font-mono text-[#0F172A] text-right">
                    {formatTimestamp(selectedEvent.timestamp)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-slate-500">Domain</dt>
                  <dd className="font-mono font-medium text-[#0F172A] text-right break-all">
                    {selectedEvent.destinationDomain}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-slate-500">Strike Count</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#DC2626]">
                    {selectedEvent.eventType === 'broad_oauth'
                      ? 'OAuth Scope'
                      : `${selectedEvent.strikeCount} / 3`}
                  </dd>
                </div>
                {selectedEvent.source !== 'extension' && (
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="text-slate-500">Synthetic Identity</dt>
                    <dd className="font-mono text-[#0F172A] text-right break-all">
                      {selectedEvent.syntheticEmail}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Pattern Counts Breakdown */}
              {selectedEvent.patternCounts &&
                Object.keys(selectedEvent.patternCounts).length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                    <p className="text-xs font-semibold text-[#0F172A] mb-2">
                      Detected Pattern Counts
                    </p>
                    <div className="space-y-1.5">
                      {Object.entries(selectedEvent.patternCounts).map(([cat, count]) => (
                        <div
                          key={cat}
                          className="flex items-center justify-between text-xs"
                        >
                          <span className="text-slate-700">
                            {CATEGORY_LABELS[cat] ?? cat}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-[#0F172A]">
                            {count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Risk Explanation */}
              <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs leading-relaxed">
                <p className="font-semibold text-[#92400E]">
                  Risk Level: {riskInfo.level} — {riskInfo.headline}
                </p>
                <p className="mt-1 text-slate-700">{riskInfo.rationale}</p>
                <p className="mt-1.5 text-slate-600">{riskInfo.guidance}</p>
              </div>

              {/* Zero-Raw-Prompt guarantee box */}
              <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" />
                <p>
                  Raw prompts, secrets, masked prompt text, and temporary mappings are
                  strictly excluded from this record and backend logs.
                </p>
              </div>

              {/* Supportive Coaching Message Template */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-[#0F172A]">
                    Supportive Coaching Outreach
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCoaching}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] hover:underline"
                  >
                    {copiedTemplate ? (
                      <>
                        <Check className="h-3 w-3 text-[#059669]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Template
                      </>
                    )}
                  </button>
                </div>
                <p className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs leading-relaxed text-slate-700">
                  {coachingTemplate}
                </p>
              </div>

              {/* Optional Analyst Note with Explicit Privacy Warning */}
              <div>
                <label
                  htmlFor="remediation-note"
                  className="block text-xs font-semibold text-[#0F172A]"
                >
                  Analyst Note (Optional)
                </label>
                <p className="mt-1 mb-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-[#92400E]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                  <span>
                    Do not enter prompts, personal information, credentials, or
                    confidential content. Backend rejects sensitive patterns.
                  </span>
                </p>
                <textarea
                  id="remediation-note"
                  rows={3}
                  maxLength={500}
                  value={noteDraft}
                  onChange={(e) => {
                    setNoteDraft(e.target.value);
                    if (noteFeedback) setNoteFeedback(null);
                  }}
                  placeholder="Example: Shared safe masking guidance with team."
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] tabular-nums text-slate-400">
                    {noteDraft.length}/500
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSaveNote()}
                    className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
                  >
                    Save Note
                  </button>
                </div>
                {noteFeedback && (
                  <p
                    role="status"
                    className={`mt-1.5 text-xs font-medium ${
                      noteFeedback.tone === 'emerald'
                        ? 'text-[#059669]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {noteFeedback.text}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleStatusChange(selectedEvent.id, 'resolved')}
                  disabled={selectedEvent.status === 'resolved'}
                  className={`flex-1 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                    selectedEvent.status === 'resolved'
                      ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                      : 'bg-[#059669] text-white hover:bg-emerald-700'
                  }`}
                >
                  {selectedEvent.status === 'resolved'
                    ? 'Marked Resolved'
                    : 'Mark Resolved'}
                </button>
                {selectedEvent.status !== 'reviewing' && (
                  <button
                    type="button"
                    onClick={() => void handleStatusChange(selectedEvent.id, 'reviewing')}
                    className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
                  >
                    Start Review
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="py-12 text-center text-xs text-slate-500">
              Select a record from the queue to inspect metadata and risk explanation.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
