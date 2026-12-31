import { KpiMetrics } from '../engine/types';

interface KpiStripProps {
  metrics: KpiMetrics;
  onNavigateEscalations?: () => void;
  onNavigateDepartments?: () => void;
}

export function KpiStrip({
  metrics,
  onNavigateEscalations,
  onNavigateDepartments,
}: KpiStripProps) {
  const selfResolutionRate =
    metrics.promptsAutoMasked > 0
      ? ((metrics.selfResolvedCount / metrics.promptsAutoMasked) * 100).toFixed(1)
      : '100.0';

  const cards = [
    {
      label: 'Prompts Auto-Masked',
      timeframe: 'This week',
      value: metrics.promptsAutoMasked.toLocaleString(),
      detail: '100% cleaned locally in browser',
      accentClass: 'text-[#059669]',
      onClick: undefined,
    },
    {
      label: 'Confirmed Data Leaks',
      timeframe: 'External AI',
      value: metrics.confirmedLeaks.toLocaleString(),
      detail: 'Zero secrets exposed externally',
      accentClass: metrics.confirmedLeaks === 0 ? 'text-[#059669]' : 'text-[#DC2626]',
      onClick: onNavigateEscalations,
    },
    {
      label: 'Self-Resolved via Nudge',
      timeframe: 'No SecOps alert',
      value: `${selfResolutionRate}%`,
      detail: `${metrics.selfResolvedCount} of ${metrics.promptsAutoMasked} fixed by employees`,
      accentClass: 'text-[#0F172A]',
      onClick: undefined,
    },
    {
      label: 'Nebius Redirects',
      timeframe: 'Approved AI',
      value: `${metrics.nebiusRedirects} Workflows`,
      detail: 'Safely migrated to Nebius placeholder',
      accentClass: 'text-[#1D4ED8]',
      onClick: onNavigateDepartments,
    },
  ];

  return (
    <section aria-label="Key governance metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const isInteractive = Boolean(card.onClick);
        const content = (
          <>
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
              <span>{card.label}</span>
              <span className="shrink-0 text-slate-400">{card.timeframe}</span>
            </div>
            <div className={`mt-3 font-display text-2xl sm:text-3xl font-bold tracking-tight tabular-nums ${card.accentClass}`}>
              {card.value}
            </div>
            <p className="mt-2 text-xs text-slate-600">{card.detail}</p>
          </>
        );

        if (isInteractive) {
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="rounded-xl border border-[#CBD5E1] bg-white p-5 text-left transition-colors duration-150 hover:border-[#1D4ED8]/60 hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
            >
              {content}
            </button>
          );
        }

        return (
          <div
            key={card.label}
            className="rounded-xl border border-[#CBD5E1] bg-white p-5"
          >
            {content}
          </div>
        );
      })}
    </section>
  );
}
