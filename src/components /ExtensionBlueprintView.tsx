import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Puzzle,
  ShieldCheck,
} from 'lucide-react';
import {
  EXTENSION_HOOK_SNIPPET,
  EXTENSION_MANIFEST_BLUEPRINT,
} from '../data/syntheticData';
import { ExtensionIconState } from '../engine/types';
import { AegisLogo } from './AegisLogo';

const ICON_STATE_DETAILS: Record<
  ExtensionIconState,
  { label: string; description: string; dotLabel: string; textClass: string }
> = {
  active: {
    label: 'Active Protection',
    description: 'Local scanning is ready on the documented test AI webpage with zero secrets detected.',
    dotLabel: 'Emerald dot — ready & safe',
    textClass: 'text-[#059669]',
  },
  nudge: {
    label: 'Local Redaction Nudge',
    description: 'Sensitive data was detected, submission paused, and masked locally in memory.',
    dotLabel: 'Amber dot — friendly warning',
    textClass: 'text-[#D97706]',
  },
  alert: {
    label: 'Strike-3 Escalation Sent',
    description:
      'Three consecutive raw bypass attempts reached; 7-field validated metadata is sent strictly to the localhost backend (or queued offline for retry).',
    dotLabel: 'Rose dot — metadata-only escalation',
    textClass: 'text-[#DC2626]',
  },
};

export function ExtensionBlueprintView() {
  const [iconState, setIconState] = useState<ExtensionIconState>('active');
  const [copiedFile, setCopiedFile] = useState<'manifest' | 'hook' | 'cmd' | null>(null);

  const handleCopy = async (content: string, key: 'manifest' | 'hook' | 'cmd') => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedFile(key);
      window.setTimeout(() => setCopiedFile(null), 1800);
    } catch {
      setCopiedFile(null);
    }
  };

  const handleDownloadManifest = () => {
    const blob = new Blob([EXTENSION_MANIFEST_BLUEPRINT], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'manifest.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const currentDetails = ICON_STATE_DETAILS[iconState];

  return (
    <div className="space-y-6">
      {/* Honest Phase 3 status & scope banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 text-xs leading-relaxed text-[#0F172A]">
          <Puzzle className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
          <div>
            <p className="font-semibold text-[#1D4ED8]">
              Phase 4 Built (Manifest V3) — Localhost-Only Metadata Integration
            </p>
            <p className="mt-1 text-slate-700">
              The standalone extension lives in <span className="font-mono">extension/</span>{' '}
              and bundles into <span className="font-mono">extension-dist/</span> reusing{' '}
              <span className="font-mono">src/engine/</span>. It remains scoped strictly to{' '}
              <span className="font-mono">/extension-test-ai.html</span>, delivers metadata-only
              Strike-3 events to <span className="font-mono">127.0.0.1:3000</span> using an
              exact <span className="font-mono">AEGIS_EXTENSION_ID</span> allowlist, and does{' '}
              <span className="font-semibold">not</span> connect to a Nebius API or protect
              external AI websites.
            </p>
          </div>
        </div>
        <a
          href="/extension-test-ai.html"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
        >
          Open Test AI Page
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Interactive Toolbar Icon Variations & Live Browser Companion Preview */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Icon States Preview */}
        <section className="xl:col-span-5 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Toolbar Icon States (16px – 128px)
            </h2>
            <p className="text-xs text-slate-500">
              Real PNG assets generated in <span className="font-mono">extension/icons/</span>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-100 p-1">
            {(['active', 'nudge', 'alert'] as ExtensionIconState[]).map((state) => (
              <button
                key={state}
                type="button"
                onClick={() => setIconState(state)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  iconState === state
                    ? 'bg-white text-[#0F172A] border border-slate-200'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {state === 'active'
                  ? 'Active'
                  : state === 'nudge'
                    ? 'Warning'
                    : 'Strike-3'}
              </button>
            ))}
          </div>

          <div className="flex items-end justify-around rounded-lg border border-slate-200 bg-[#F8FAFC] py-6 px-4">
            {[16, 32, 48].map((sz) => (
              <div key={sz} className="flex flex-col items-center gap-2">
                <AegisLogo mode="extension" size={sz} state={iconState} />
                <span className="font-mono text-[11px] text-slate-500">{sz}px</span>
              </div>
            ))}
          </div>

          <div className="text-xs leading-relaxed">
            <p className={`font-semibold ${currentDetails.textClass}`}>
              {currentDetails.label} · {currentDetails.dotLabel}
            </p>
            <p className="mt-1 text-slate-600">{currentDetails.description}</p>
          </div>
        </section>

        {/* Simulated Test AI Page Interception Preview */}
        <section className="xl:col-span-7 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-100 px-4 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              </div>
              <div className="ml-2 flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-mono text-slate-600 truncate">
                <Lock className="h-3 w-3 text-[#059669] shrink-0" />
                <span className="truncate">http://localhost:3000/extension-test-ai.html</span>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1 shrink-0">
              <AegisLogo mode="extension" size={20} state={iconState} />
              <span className="hidden sm:inline text-[11px] font-medium text-[#0F172A]">
                AegisMask
              </span>
            </div>
          </div>

          <div className="p-5 space-y-4 bg-[#F8FAFC]">
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-600">
              <p className="font-medium text-[#0F172A] mb-1.5">
                Documented Local Test AI Page (Shadow DOM Warning Banner)
              </p>
              <p className="leading-relaxed">
                For{' '}
                <span className="rounded bg-emerald-100 px-1 py-0.5 font-mono text-[11px] text-emerald-900">
                  [REDACTED_INTERNAL_PROJECT_1]
                </span>{' '}
                (
                <span className="rounded bg-emerald-100 px-1 py-0.5 font-mono text-[11px] text-emerald-900">
                  [REDACTED_FINANCIAL_TAG_1]
                </span>
                ), share with{' '}
                <span className="rounded bg-emerald-100 px-1 py-0.5 font-mono text-[11px] text-emerald-900">
                  [REDACTED_EMAIL_1]
                </span>{' '}
                using key{' '}
                <span className="rounded bg-emerald-100 px-1 py-0.5 font-mono text-[11px] text-emerald-900">
                  [REDACTED_API_KEY_1]
                </span>
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 bg-white ${
                iconState === 'alert'
                  ? 'border-rose-300'
                  : iconState === 'nudge'
                    ? 'border-amber-300'
                    : 'border-emerald-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {iconState === 'active' ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                ) : (
                  <AlertTriangle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      iconState === 'alert' ? 'text-[#DC2626]' : 'text-[#D97706]'
                    }`}
                  />
                )}
                <div className="text-xs leading-relaxed">
                  <p className="font-semibold text-[#0F172A]">
                    {iconState === 'active'
                      ? 'Active local protection on the test AI webpage'
                      : iconState === 'alert'
                        ? 'Strike 3/3 — Metadata-only escalation sent to localhost backend'
                        : 'Hey! Confidential data detected locally'}
                  </p>
                  <p className="mt-1 text-slate-600">
                    {iconState === 'active'
                      ? 'Routine prompts pass untouched and are never logged or reported to the dashboard.'
                      : 'Submission paused locally. Use the safe masked prompt or open the configurable Nebius placeholder.'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="inline-flex items-center rounded-md bg-[#059669] px-2.5 py-1 text-[11px] font-medium text-white">
                      Use Safe Prompt
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-medium text-white">
                      Open Safely in Nebius
                      <ArrowUpRight className="h-3 w-3" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Developer Mode Setup Instructions & Minimal Permissions Audit */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-6 rounded-xl border border-[#CBD5E1] bg-white p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Load in Chrome (Developer Mode)
            </h2>
            <p className="text-xs text-slate-500">
              Full instructions also live in <span className="font-mono">extension/README.md</span>
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#0F172A] px-3.5 py-2.5 text-xs font-mono text-slate-100">
            <code>npm run build:extension</code>
            <button
              type="button"
              onClick={() => handleCopy('npm run build:extension', 'cmd')}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              {copiedFile === 'cmd' ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
          </div>

          <ol className="space-y-2 text-xs leading-relaxed text-slate-700 list-decimal pl-5">
            <li>
              Run <span className="font-mono text-[#0F172A]">npm run build:extension</span> to
              generate the standalone <span className="font-mono text-[#0F172A]">extension-dist/</span> folder.
            </li>
            <li>
              Open <span className="font-mono text-[#0F172A]">chrome://extensions</span> in Google Chrome.
            </li>
            <li>
              Toggle <strong>Developer mode</strong> on in the top-right corner.
            </li>
            <li>
              Click <strong>Load unpacked</strong> and select the{' '}
              <span className="font-mono text-[#0F172A]">extension-dist/</span> directory.
            </li>
            <li>
              Open the popup, click <strong>Copy ID</strong>, and start the backend with{' '}
              <span className="font-mono text-[#0F172A]">AEGIS_EXTENSION_ID=&lt;id&gt; npm run dev</span>{' '}
              (binds strictly to <span className="font-mono text-[#0F172A]">127.0.0.1:3000</span>).
            </li>
            <li>
              Pin <strong>AegisMask</strong> to your toolbar and open{' '}
              <span className="font-mono text-[#0F172A]">http://localhost:3000/extension-test-ai.html</span> to test.
            </li>
          </ol>
        </section>

        <section className="xl:col-span-6 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Minimal Permissions Justification
            </h2>
            <p className="text-xs text-slate-500">
              No <span className="font-mono">tabs</span>, <span className="font-mono">history</span>,{' '}
              <span className="font-mono">webRequest</span>, or <span className="font-mono">&lt;all_urls&gt;</span> requested
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F8FAFC] text-slate-600">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Permission</th>
                  <th className="px-4 py-2.5 font-semibold">Scope</th>
                  <th className="px-5 py-2.5 font-semibold">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-5 py-3 font-mono font-medium text-[#0F172A]">storage</td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    chrome.storage.local
                  </td>
                  <td className="px-5 py-3 text-slate-600 leading-relaxed">
                    Saves toggle switches, configurable Nebius placeholder URL, icon state,
                    and integer bypass counter only. Never saves raw prompts.
                  </td>
                </tr>
                <tr>
                  <td className="px-5 py-3 font-mono font-medium text-[#0F172A] whitespace-nowrap">
                    host_permissions
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                    localhost:3000 / 127.0.0.1:3000
                  </td>
                  <td className="px-5 py-3 text-slate-600 leading-relaxed">
                    Limits script execution strictly to{' '}
                    <span className="font-mono">/extension-test-ai.html</span> and allows the
                    background worker to post Strike-3 metadata to{' '}
                    <span className="font-mono">/api/escalations</span> on loopback only.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Modular Architecture & Phase 4 Plan */}
      <section className="rounded-xl border border-[#CBD5E1] bg-white p-5">
        <h2 className="font-display text-base font-bold text-[#0F172A]">
          Separate Components &amp; Phase 4 Local Architecture
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Extension, localhost backend, and dashboard remain decoupled while sharing one tested core
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              step: '01. Shared Core & Schema',
              path: 'src/engine/',
              body: 'maskingEngine.ts, defaultRules.ts, bypassCounter.ts, and escalationSchema.ts are reused directly by both the extension and backend.',
            },
            {
              step: '02. MV3 Extension (v0.4.0)',
              path: 'extension/ → extension-dist/',
              body: 'content-script.js stays network-free; background.js sends validated 7-field metadata strictly on Strike 3 and queues offline for manual retry.',
            },
            {
              step: '03. Localhost-Only Backend',
              path: 'server.ts → 127.0.0.1:3000',
              body: 'Express API enforces exact AEGIS_EXTENSION_ID CORS (zero wildcards), rejects prompt fields & secrets in notes, and writes gitignored data/escalations.local.json.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4"
            >
              <p className="font-display text-sm font-bold text-[#0F172A]">
                {item.step}
              </p>
              <p className="mt-1 font-mono text-[11px] text-[#1D4ED8]">{item.path}</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Manifest & Hook Reference */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F172A]">
                Actual Manifest V3 Configuration
              </h3>
              <p className="font-mono text-[11px] text-slate-500">extension/manifest.json</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadManifest}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => handleCopy(EXTENSION_MANIFEST_BLUEPRINT, 'manifest')}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
              >
                {copiedFile === 'manifest' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#059669]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>
          <pre className="max-h-72 overflow-auto bg-[#0F172A] p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            <code>{EXTENSION_MANIFEST_BLUEPRINT}</code>
          </pre>
        </section>

        <section className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F172A]">
                Shared Masking Engine Hook
              </h3>
              <p className="font-mono text-[11px] text-slate-500">
                extension/src/content-script.ts
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(EXTENSION_HOOK_SNIPPET, 'hook')}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
            >
              {copiedFile === 'hook' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#059669]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
          <pre className="max-h-72 overflow-auto bg-[#0F172A] p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            <code>{EXTENSION_HOOK_SNIPPET}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
