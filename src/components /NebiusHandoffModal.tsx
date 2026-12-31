import { useState } from 'react';
import { ArrowRight, Check, Copy, Info, X } from 'lucide-react';
import { AegisLogo } from './AegisLogo';

interface NebiusHandoffModalProps {
  open: boolean;
  onClose: () => void;
  maskedPrompt: string;
  originalDestination: string;
  endpointPlaceholder: string;
  attachedFileName?: string | null;
  redactedCount: number;
}

export function NebiusHandoffModal({
  open,
  onClose,
  maskedPrompt,
  originalDestination,
  endpointPlaceholder,
  attachedFileName,
  redactedCount,
}: NebiusHandoffModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(maskedPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nebius-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/60"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl rounded-xl border border-[#CBD5E1] bg-white p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <AegisLogo mode="emblem" size={32} />
            <div>
              <h2
                id="nebius-modal-title"
                className="font-display text-lg font-bold text-[#0F172A]"
              >
                Nebius Enterprise AI Handoff Preview
              </h2>
              <p className="text-xs text-slate-500">
                Redirected from {originalDestination} · Integration placeholder
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Clear honest placeholder disclosure */}
        <div className="mt-5 flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-xs leading-relaxed text-[#0F172A]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
          <div>
            <p className="font-semibold text-[#1D4ED8]">
              Placeholder Mode — Nebius API Not Connected
            </p>
            <p className="mt-1 text-slate-700">
              No prompt data was transmitted externally. Once your organization connects its
              Nebius Enterprise AI workspace, clicking{' '}
              <span className="font-medium">Open Safely in Nebius</span> will open the
              sanitized prompt directly in a new approved tab.
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-slate-600 break-all">
              Target endpoint: {endpointPlaceholder}
            </p>
          </div>
        </div>

        {/* Sanitized payload preview */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
            <span className="font-semibold text-[#0F172A]">
              Sanitized Prompt Ready for Nebius
            </span>
            <span className="tabular-nums">
              {redactedCount} item{redactedCount === 1 ? '' : 's'} masked locally
            </span>
          </div>
          <div className="max-h-48 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 font-mono text-xs leading-relaxed text-[#0F172A] whitespace-pre-wrap">
            {maskedPrompt || '(Empty prompt)'}
          </div>
          {attachedFileName && (
            <p className="mt-2 text-xs text-slate-600">
              Simulated attachment flagged for approved workspace:{' '}
              <span className="font-mono font-medium text-[#0F172A]">
                {attachedFileName}
              </span>
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[#059669]" />
                Copied Safe Prompt
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Safe Prompt
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap"
          >
            Done
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
