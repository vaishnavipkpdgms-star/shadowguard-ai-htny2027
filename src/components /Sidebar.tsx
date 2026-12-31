import {
  AlertTriangle,
  BookOpen,
  Building2,
  LayoutDashboard,
  Puzzle,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { NavView, Persona, PersonaRole } from '../engine/types';
import { AegisLogo } from './AegisLogo';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  openEscalationsCount: number;
  personas: Persona[];
  activePersona: Persona;
  onSelectPersona: (role: PersonaRole) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: NavView;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Overview Dashboard', icon: LayoutDashboard },
  { id: 'sandbox', label: 'Live Masking Sandbox', icon: ShieldCheck },
  { id: 'departments', label: 'Department Insights', icon: Building2 },
  { id: 'escalations', label: 'Escalation Queue', icon: AlertTriangle },
  { id: 'policies', label: 'Policy Rules', icon: SlidersHorizontal },
  { id: 'guidance', label: 'Security Guidance', icon: BookOpen },
  { id: 'extension', label: 'Chrome Extension', icon: Puzzle },
];

export function Sidebar({
  activeView,
  onSelectView,
  openEscalationsCount,
  personas,
  activePersona,
  onSelectPersona,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-[#0F172A] text-slate-200">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-5">
        <button
          type="button"
          onClick={() => {
            onSelectView('overview');
            onCloseMobile();
          }}
          className="flex items-center text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 rounded-md"
        >
          <AegisLogo mode="full" size={32} inverted />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Main navigation">
        <p className="px-3 pb-2.5 text-xs font-medium text-slate-400">
          Governance Workspace
        </p>
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectView(item.id);
                    onCloseMobile();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  </span>
                  {item.id === 'escalations' && openEscalationsCount > 0 && (
                    <span
                      className={`tabular-nums shrink-0 text-xs font-semibold ${
                        isActive ? 'text-blue-100' : 'text-rose-300'
                      }`}
                    >
                      {openEscalationsCount}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Synthetic Persona Perspective Switcher */}
      <div className="border-t border-slate-800 p-4">
        <label
          htmlFor="persona-select"
          className="block text-xs font-medium text-slate-400 mb-2"
        >
          Demo Role Perspective
        </label>
        <select
          id="persona-select"
          value={activePersona.id}
          onChange={(e) => onSelectPersona(e.target.value as PersonaRole)}
          className="w-full rounded-lg border border-slate-700 bg-[#1E293B] px-3 py-2 text-xs font-medium text-white focus:border-blue-400 focus:outline-none"
        >
          {personas.map((persona) => (
            <option key={persona.id} value={persona.id}>
              {persona.name} — {persona.title}
            </option>
          ))}
        </select>
        <div className="mt-3 text-xs leading-relaxed text-slate-400">
          <p className="font-mono text-[11px] text-slate-300 truncate">
            {activePersona.email}
          </p>
          <p className="mt-1">
            Local masking active · Synthetic data only
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 border-r border-slate-800">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r border-slate-800">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
