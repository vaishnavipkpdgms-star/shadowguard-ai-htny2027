import { useMemo, useState } from 'react';
import { Download, Lock, Search } from 'lucide-react';
import { DepartmentInsight, EnablementStatus } from '../engine/types';

interface DepartmentInsightsViewProps {
  departments: DepartmentInsight[];
  onUpdateEnablementStatus: (id: string, status: EnablementStatus) => void;
}

const ENABLEMENT_LABELS: Record<EnablementStatus, string> = {
  recommended: 'Recommended',
  planned: 'Planned',
  completed: 'Completed',
};

const ENABLEMENT_TEXT_CLASSES: Record<EnablementStatus, string> = {
  recommended: 'text-[#D97706] font-semibold',
  planned: 'text-[#1D4ED8] font-semibold',
  completed: 'text-[#059669] font-semibold',
};

export function DepartmentInsightsView({
  departments,
  onUpdateEnablementStatus,
}: DepartmentInsightsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EnablementStatus>('all');
  const [sortBy, setSortBy] = useState<'masked' | 'adoption' | 'name'>('masked');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = departments.filter((dept) => {
      if (statusFilter !== 'all' && dept.enablementStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        dept.name.toLowerCase().includes(q) ||
        dept.primaryPattern.toLowerCase().includes(q) ||
        dept.insightText.toLowerCase().includes(q)
      );
    });

    return [...rows].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'adoption') {
        const rateA = a.autoMaskedPrompts > 0 ? a.nebiusRedirects / a.autoMaskedPrompts : 0;
        const rateB = b.autoMaskedPrompts > 0 ? b.nebiusRedirects / b.autoMaskedPrompts : 0;
        return rateB - rateA;
      }
      return b.autoMaskedPrompts - a.autoMaskedPrompts;
    });
  }, [departments, searchQuery, statusFilter, sortBy]);

  const maxMasked = Math.max(
    1,
    ...departments.map((d) => Math.max(d.autoMaskedPrompts, d.nebiusRedirects))
  );

  const totals = useMemo(
    () =>
      departments.reduce(
        (acc, d) => ({
          masked: acc.masked + d.autoMaskedPrompts,
          redirects: acc.redirects + d.nebiusRedirects,
          leaks: acc.leaks + d.confirmedLeaks,
        }),
        { masked: 0, redirects: 0, leaks: 0 }
      ),
    [departments]
  );

  const handleExportCsv = () => {
    const header = [
      'Department',
      'Auto-Masked Prompts',
      'Nebius Redirects',
      'Confirmed Leaks',
      'Primary Pattern',
      'Enablement Action',
      'Status',
    ];
    const csvRows = [
      header.join(','),
      ...filtered.map((d) =>
        [
          `"${d.name.replace(/"/g, '""')}"`,
          d.autoMaskedPrompts,
          d.nebiusRedirects,
          d.confirmedLeaks,
          `"${d.primaryPattern.replace(/"/g, '""')}"`,
          `"${d.recommendedAction.replace(/"/g, '""')}"`,
          d.enablementStatus,
        ].join(',')
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'aegismask-anonymous-department-insights.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Privacy assurance banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#CBD5E1] bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
          <div className="text-xs leading-relaxed text-slate-600">
            <p className="font-semibold text-[#0F172A]">
              Strictly Anonymous Team Aggregation
            </p>
            <p className="mt-0.5">
              Zero individual employee names, keystrokes, or raw prompt text are ever
              collected or displayed here. Totals reconcile to{' '}
              <span className="font-mono tabular-nums font-medium text-[#0F172A]">
                {totals.masked}
              </span>{' '}
              auto-masked prompts,{' '}
              <span className="font-mono tabular-nums font-medium text-[#1D4ED8]">
                {totals.redirects}
              </span>{' '}
              Nebius redirects, and{' '}
              <span className="font-mono tabular-nums font-medium text-[#059669]">
                {totals.leaks}
              </span>{' '}
              confirmed leaks.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Export Aggregate CSV
        </button>
      </div>

      {/* Visual comparison chart: Auto-Masked vs. Nebius Redirects */}
      <section
        aria-label="Department masking and Nebius adoption comparison"
        className="rounded-xl border border-[#CBD5E1] bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Masking Volume vs. Approved Nebius Redirects
            </h2>
            <p className="text-xs text-slate-500">
              Identify teams that would benefit from Nebius licenses or prompt workshops
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#0F172A]" />
              Auto-Masked Prompts
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1D4ED8]" />
              Nebius Redirects
            </span>
          </div>
        </div>

        <div className="space-y-3.5">
          {filtered.map((dept) => {
            const maskedPct = Math.round((dept.autoMaskedPrompts / maxMasked) * 100);
            const redirectPct = Math.round((dept.nebiusRedirects / maxMasked) * 100);
            const adoptionRate =
              dept.autoMaskedPrompts > 0
                ? Math.round((dept.nebiusRedirects / dept.autoMaskedPrompts) * 100)
                : 0;
            return (
              <div key={dept.id} className="grid grid-cols-1 gap-1.5 sm:grid-cols-12 sm:items-center sm:gap-4">
                <div className="sm:col-span-3 flex items-center justify-between sm:block">
                  <p className="text-sm font-medium text-[#0F172A] truncate">
                    {dept.name}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {adoptionRate}% redirect rate
                  </p>
                </div>
                <div className="sm:col-span-7 space-y-1.5">
                  <div className="h-2.5 w-full rounded-sm bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-sm bg-[#0F172A] transition-all duration-300"
                      style={{ width: `${maskedPct}%` }}
                    />
                  </div>
                  <div className="h-2.5 w-full rounded-sm bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-sm bg-[#1D4ED8] transition-all duration-300"
                      style={{ width: `${redirectPct}%` }}
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 flex sm:flex-col sm:items-end gap-3 sm:gap-0.5 text-xs font-mono tabular-nums">
                  <span className="text-[#0F172A] font-medium">
                    {dept.autoMaskedPrompts} masked
                  </span>
                  <span className="text-[#1D4ED8] font-medium">
                    {dept.nebiusRedirects} redirects
                  </span>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-6 text-center text-sm text-slate-500">
              No departments match your current search or filter.
            </p>
          )}
        </div>
      </section>

      {/* Filter toolbar + Full Department Table */}
      <section className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search departments or patterns..."
                className="w-full sm:w-64 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] py-1.5 pl-8 pr-3 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['all', 'recommended', 'planned', 'completed'] as const).map((status) => (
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
                  {status === 'all' ? 'All' : ENABLEMENT_LABELS[status]}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-600 shrink-0">
            <label htmlFor="dept-sort">Sort by:</label>
            <select
              id="dept-sort"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'masked' | 'adoption' | 'name')
              }
              className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="masked">Most Masked Prompts</option>
              <option value="adoption">Highest Nebius Redirect Rate</option>
              <option value="name">Department Name (A–Z)</option>
            </select>
          </div>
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
                  Nebius Redirects
                </th>
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                  Data Leaks
                </th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">
                  Common Pattern
                </th>
                <th className="px-4 py-3 font-semibold min-w-[240px]">
                  Privacy-Safe Insight &amp; Action
                </th>
                <th className="px-5 py-3 font-semibold whitespace-nowrap">
                  Enablement Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((dept) => (
                <tr key={dept.id} className="hover:bg-slate-50/70">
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
                  <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                    {dept.primaryPattern}
                  </td>
                  <td className="px-4 py-3.5 text-xs leading-relaxed text-slate-600">
                    {dept.insightText}
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap">
                    <select
                      aria-label={`Enablement status for ${dept.name}`}
                      value={dept.enablementStatus}
                      onChange={(e) =>
                        onUpdateEnablementStatus(
                          dept.id,
                          e.target.value as EnablementStatus
                        )
                      }
                      className={`rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs focus:border-[#1D4ED8] focus:outline-none ${
                        ENABLEMENT_TEXT_CLASSES[dept.enablementStatus]
                      }`}
                    >
                      <option value="recommended" className="text-[#0F172A]">
                        Recommended
                      </option>
                      <option value="planned" className="text-[#0F172A]">
                        Planned
                      </option>
                      <option value="completed" className="text-[#0F172A]">
                        Completed
                      </option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
