import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  EXTERNAL_DESTINATIONS,
  SANDBOX_PRESETS,
} from '../data/syntheticData';
import { CATEGORY_LABELS } from '../engine/defaultRules';
import {
  runLocalMasking,
  summarizePatternCategories,
} from '../engine/maskingEngine';
import { GuardrailConfig, Persona, PolicyRule } from '../engine/types';
import { AegisLogo } from './AegisLogo';

interface MaskingSimulatorProps {
  mode: 'compact' | 'full';
  rules: PolicyRule[];
  config: GuardrailConfig;
  activePersona: Persona;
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
  onOpenFullSandbox?: () => void;
  onOpenEscalations?: () => void;
}

export function MaskingSimulator({
  mode,
  rules,
  config,
  activePersona,
  onSelfFix,
  onNebiusRedirect,
  onStrikeThreeEscalation,
  onOpenFullSandbox,
  onOpenEscalations,
}: MaskingSimulatorProps) {
  const defaultPreset = SANDBOX_PRESETS[0];
  const [rawPrompt, setRawPrompt] = useState(defaultPreset.prompt);
  const [destination, setDestination] = useState(defaultPreset.destination);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [strikeCount, setStrikeCount] = useState(0);
  const [lastActionFeedback, setLastActionFeedback] = useState<{
    tone: 'emerald' | 'amber' | 'rose';
    message: string;
  } | null>(null);
  const [copiedSafe, setCopiedSafe] = useState(false);
  const [showPlainMasked, setShowPlainMasked] = useState(false);
  const [revealMappings, setRevealMappings] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const result = useMemo(
    () =>
      runLocalMasking(rawPrompt, rules, {
        attachedFileName,
        detectInternalAttachments: config.detectInternalAttachments,
      }),
    [rawPrompt, rules, attachedFileName, config.detectInternalAttachments]
  );

  const threshold = config.strikeThreshold;
  const isEscalated = strikeCount >= threshold;
  const extensionState = isEscalated
    ? 'alert'
    : result.hasSensitiveData
      ? 'nudge'
      : 'active';

  const detectedCategoryEntries = useMemo(() => {
    const entries = Object.entries(result.categoryCounts).map(([cat, count]) => ({
      key: cat,
      label: CATEGORY_LABELS[cat] ?? cat,
      count,
    }));
    if (attachedFileName && config.detectInternalAttachments) {
      entries.push({
        key: 'ATTACHMENT',
        label: 'Internal Document Upload',
        count: 1,
      });
    }
    return entries;
  }, [result.categoryCounts, attachedFileName, config.detectInternalAttachments]);

  const detectedCategoryNames = useMemo(
    () => detectedCategoryEntries.map((entry) => entry.label),
    [detectedCategoryEntries]
  );

  const handleSelectPreset = (presetId: string) => {
    const preset = SANDBOX_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setRawPrompt(preset.prompt);
    setDestination(preset.destination);
    setAttachedFileName(preset.fileName ?? null);
    setStrikeCount(0);
    setLastActionFeedback(null);
  };

  const handlePromptChange = (value: string) => {
    setRawPrompt(value);
    if (lastActionFeedback?.tone === 'emerald') {
      setLastActionFeedback(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Security invariant: Only read the filename locally; never read or upload file contents.
    setAttachedFileName(file.name);
    setStrikeCount(0);
    setLastActionFeedback({
      tone: 'amber',
      message: `Local attachment guardrail flagged "${file.name}". Only the filename is inspected locally—contents are never read or uploaded.`,
    });
    e.target.value = '';
  };

  const handleCopySafe = async () => {
    try {
      await navigator.clipboard.writeText(result.maskedText);
      setCopiedSafe(true);
      window.setTimeout(() => setCopiedSafe(false), 1800);
    } catch {
      setCopiedSafe(false);
    }
  };

  const handleUseSafePrompt = async () => {
    if (!result.hasSensitiveData && rawPrompt.trim()) {
      setLastActionFeedback({
        tone: 'emerald',
        message: 'No confidential patterns detected. Your prompt is ready to send directly.',
      });
      return;
    }
    if (config.allowSelfFixCopy) {
      try {
        await navigator.clipboard.writeText(result.maskedText);
      } catch {
        // Ignore clipboard errors in restricted iframe sandboxes
      }
    }
    onSelfFix(activePersona.department);
    setStrikeCount(0);
    setLastActionFeedback({
      tone: 'emerald',
      message:
        'Safe [REDACTED] version applied and copied. Zero alert was sent to Security — nice catch!',
    });
  };

  const handleOpenNebius = () => {
    onNebiusRedirect({
      maskedPrompt: result.maskedText,
      destination,
      attachedFileName,
      redactedCount: result.entities.length,
      department: activePersona.department,
    });
    setStrikeCount(0);
    setLastActionFeedback({
      tone: 'emerald',
      message: 'Redirected to Nebius Enterprise AI placeholder with your sanitized prompt.',
    });
  };

  const handleSimulateBypassStrike = () => {
    if (!result.hasSensitiveData) return;
    const nextStrike = Math.min(threshold, strikeCount + 1);
    setStrikeCount(nextStrike);

    if (nextStrike < threshold) {
      const remaining = threshold - nextStrike;
      setLastActionFeedback({
        tone: 'amber',
        message: `Local nudge ${nextStrike} of ${threshold}: submission paused to keep secrets safe. Zero alert sent to Security. (${remaining} more bypass attempt${remaining === 1 ? '' : 's'} will notify SecOps.)`,
      });
      return;
    }

    const patternSummary = summarizePatternCategories(
      result.entities,
      Boolean(attachedFileName && config.detectInternalAttachments)
    );
    onStrikeThreeEscalation({
      syntheticEmail: activePersona.email,
      department: activePersona.department,
      destinationDomain: destination,
      redactedPatternType: patternSummary,
      strikeCount: nextStrike,
    });
    setLastActionFeedback({
      tone: 'rose',
      message: `Strike ${nextStrike}/${threshold} logged in the Escalation Queue with metadata only (${patternSummary}). Raw prompt text and secrets were NOT stored or sent.`,
    });
  };

  const handleClear = () => {
    setRawPrompt('');
    setAttachedFileName(null);
    setStrikeCount(0);
    setRevealMappings(false);
    setLastActionFeedback(null);
  };

  const handleReset = () => {
    setRawPrompt(defaultPreset.prompt);
    setDestination(defaultPreset.destination);
    setAttachedFileName(defaultPreset.fileName ?? null);
    setStrikeCount(0);
    setRevealMappings(false);
    setLastActionFeedback(null);
  };

  const activeRulesCount = rules.filter((r) => r.enabled).length;

  return (
    <section
      aria-label="Live prompt masking and nudge simulator"
      className="rounded-xl border border-[#CBD5E1] bg-white"
    >
      {/* Panel header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <AegisLogo mode="extension" size={28} state={extensionState} />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#0F172A] truncate">
              {mode === 'compact'
                ? 'Live Prompt Masking & Nudge Simulator'
                : 'Local Client-Side Prompt Masking Sandbox'}
            </h2>
            <p className="text-xs text-slate-500">
              Scanned locally in{' '}
              <span className="font-mono font-medium tabular-nums text-[#0F172A]">
                {result.executionMs} ms
              </span>{' '}
              · {activeRulesCount} active rules · Zero raw prompt storage
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Target external AI destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          >
            {EXTERNAL_DESTINATIONS.map((domain) => (
              <option key={domain} value={domain}>
                {domain}
              </option>
            ))}
          </select>

          {mode === 'compact' && onOpenFullSandbox && (
            <button
              type="button"
              onClick={onOpenFullSandbox}
              className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#1D4ED8] transition-colors hover:bg-blue-50 whitespace-nowrap"
            >
              Open Full Sandbox
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Synthetic preset strip */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-[#F8FAFC] px-5 py-3">
        <span className="text-xs font-medium text-slate-500 mr-1">
          Load synthetic sample:
        </span>
        {SANDBOX_PRESETS.map((preset) => {
          const isSelected =
            rawPrompt === preset.prompt &&
            (preset.fileName ?? null) === attachedFileName;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                isSelected
                  ? 'bg-[#0F172A] text-white'
                  : 'border border-[#CBD5E1] bg-white text-slate-700 hover:border-slate-400 hover:text-[#0F172A]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
        <div className="ml-auto flex items-center gap-3">
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#DC2626] whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-100 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Split-pane input / safe masked output */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Left: Raw Local Input */}
        <div className="p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <label
              htmlFor={`raw-prompt-input-${mode}`}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]"
            >
              <Lock className="h-3.5 w-3.5 text-slate-500" />
              Raw Prompt (stays strictly in browser memory)
            </label>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {rawPrompt.length} chars
            </span>
          </div>

          <textarea
            id={`raw-prompt-input-${mode}`}
            value={rawPrompt}
            onChange={(e) => handlePromptChange(e.target.value)}
            rows={mode === 'compact' ? 5 : 8}
            placeholder="Paste or type a synthetic prompt containing emails, API keys, or internal project names..."
            className="w-full flex-1 resize-y rounded-lg border border-[#CBD5E1] bg-white p-3.5 text-sm leading-relaxed text-[#0F172A] placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
          />

          {/* Simulated internal file attachment */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Simulate internal document attachment"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <FileUp className="h-3.5 w-3.5" />
                Attach Test File
              </button>
              <button
                type="button"
                onClick={() =>
                  setAttachedFileName(
                    attachedFileName ? null : 'Q4-Board-Financials-Internal.xlsx'
                  )
                }
                className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
              >
                {attachedFileName ? 'Remove attachment' : 'Simulate spreadsheet upload'}
              </button>
            </div>
            {attachedFileName && (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-800 max-w-full truncate">
                <span className="truncate">{attachedFileName}</span>
                <button
                  type="button"
                  onClick={() => setAttachedFileName(null)}
                  className="text-amber-700 hover:text-amber-950"
                  aria-label="Clear attached file"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>
        </div>

        {/* Right: Auto-Masked Safe Output */}
        <div className="p-5 flex flex-col bg-[#F8FAFC]/60">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
              <ShieldCheck
                className={`h-3.5 w-3.5 ${
                  result.hasSensitiveData ? 'text-[#059669]' : 'text-slate-400'
                }`}
              />
              Auto-Masked Safe Output
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPlainMasked((prev) => !prev)}
                className="text-[11px] font-medium text-slate-600 hover:text-[#0F172A] whitespace-nowrap"
              >
                {showPlainMasked ? 'Show Highlights' : 'Plain Text'}
              </button>
              <button
                type="button"
                onClick={handleCopySafe}
                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
              >
                {copiedSafe ? (
                  <>
                    <Check className="h-3 w-3 text-[#059669]" />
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
          </div>

          <div
            className={`w-full flex-1 overflow-y-auto rounded-lg border border-[#CBD5E1] bg-white p-3.5 text-sm leading-relaxed text-[#0F172A] whitespace-pre-wrap ${
              mode === 'compact' ? 'min-h-[126px]' : 'min-h-[196px]'
            }`}
          >
            {rawPrompt.trim().length === 0 ? (
              <span className="text-slate-400">
                Masked output will appear here in real time as you type.
              </span>
            ) : showPlainMasked ? (
              <span className="font-mono text-xs">{result.maskedText}</span>
            ) : (
              result.segments.map((segment, index) =>
                segment.type === 'redacted' ? (
                  <mark
                    key={`${segment.content}-${index}`}
                    title={`${segment.ruleName} (${segment.originalLength} chars masked locally)`}
                    className="mx-0.5 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-xs font-medium text-emerald-900"
                  >
                    {segment.content}
                  </mark>
                ) : (
                  <span key={`txt-${index}`}>{segment.content}</span>
                )
              )
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="tabular-nums font-medium text-[#0F172A]">
              {result.entities.length} replacement{result.entities.length === 1 ? '' : 's'} ·{' '}
              {result.uniquePlaceholderCount} unique placeholder
              {result.uniquePlaceholderCount === 1 ? '' : 's'}
            </span>
            {result.entities.length === 0 && rawPrompt.trim().length > 0 && (
              <span className="text-[#059669] font-medium">
                Prompt unchanged — zero matches
              </span>
            )}
          </div>

          {/* Detected categories & replacement counts breakdown */}
          {detectedCategoryEntries.length > 0 && (
            <div className="mt-3 grid grid-cols-1 gap-1.5 border-t border-slate-200 pt-3 sm:grid-cols-2">
              {detectedCategoryEntries.map((entry) => (
                <div
                  key={entry.key}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-slate-700">{entry.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-[#059669] shrink-0">
                    {entry.count}
                  </span>
                </div>
              ))}
            </div>
          )}

          {result.invalidRules.length > 0 && (
            <p className="mt-2 text-xs text-[#DC2626]">
              Skipped invalid rule pattern: {result.invalidRules.join(', ')}
            </p>
          )}
        </div>
      </div>

      {/* Friendly Nudge First, Alert Last Banner */}
      <div className="border-t border-slate-200 p-5">
        {result.hasSensitiveData ? (
          <div
            className={`rounded-xl border p-4 ${
              isEscalated
                ? 'border-rose-300 bg-rose-50/70'
                : 'border-amber-300 bg-amber-50/70'
            }`}
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3 max-w-2xl">
                {isEscalated ? (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
                )}
                <div className="text-sm leading-relaxed">
                  <p
                    className={`font-semibold ${
                      isEscalated ? 'text-[#991B1B]' : 'text-[#92400E]'
                    }`}
                  >
                    {isEscalated
                      ? `Strike ${strikeCount} of ${threshold} reached — SecOps notified with metadata only`
                      : `Hey! Your prompt contains confidential data (${detectedCategoryNames.join(', ')}).`}
                  </p>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      isEscalated ? 'text-rose-900' : 'text-amber-900'
                    }`}
                  >
                    {isEscalated
                      ? 'Per company policy, repeated raw secret bypass attempts create a high-signal ticket with pattern type and strike count only—never your prompt text. You can still switch safely below.'
                      : 'We safely replaced it with [REDACTED]. Copy and use this safe version, or complete this same task safely using our Company-Approved AI (Nebius)!'}
                  </p>
                </div>
              </div>

              {/* 3-Strike Counter Indicator */}
              <div className="flex items-center gap-2 shrink-0 text-xs">
                <span className="font-medium text-slate-700">Bypass meter:</span>
                <div
                  className="flex items-center gap-1"
                  aria-label={`Strike ${strikeCount} of ${threshold}`}
                >
                  {Array.from({ length: threshold }).map((_, i) => {
                    const filled = i < strikeCount;
                    return (
                      <span
                        key={i}
                        className={`h-2.5 w-6 rounded-sm transition-colors ${
                          filled
                            ? isEscalated
                              ? 'bg-[#DC2626]'
                              : 'bg-[#D97706]'
                            : 'bg-slate-200'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="font-mono font-semibold tabular-nums text-[#0F172A]">
                  {strikeCount}/{threshold}
                </span>
              </div>
            </div>

            {/* Action buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleUseSafePrompt}
                className="inline-flex items-center gap-2 rounded-lg bg-[#059669] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
              >
                <CheckCircle2 className="h-4 w-4" />
                Use Safe [REDACTED] Prompt
              </button>

              <button
                type="button"
                onClick={handleOpenNebius}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap"
              >
                Open Safely in Nebius (Approved AI)
                <ArrowUpRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleSimulateBypassStrike}
                disabled={isEscalated}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  isEscalated
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                    : 'border-amber-400 bg-white text-[#92400E] hover:bg-amber-100'
                }`}
              >
                Simulate Raw Bypass Attempt
              </button>

              {isEscalated && onOpenEscalations && (
                <button
                  type="button"
                  onClick={onOpenEscalations}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] hover:underline whitespace-nowrap"
                >
                  View Ticket in Queue
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#059669]" />
              <div className="text-xs leading-relaxed text-emerald-950">
                <p className="font-semibold text-[#059669]">
                  All clear — no sensitive patterns detected locally
                </p>
                <p className="mt-0.5 text-emerald-900">
                  Routine prompts stay 100% private in your browser and are never read by
                  managers or security analysts.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleOpenNebius}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-emerald-50 whitespace-nowrap shrink-0"
            >
              Try in Nebius Placeholder
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Inline action confirmation */}
        {lastActionFeedback && (
          <p
            role="status"
            className={`mt-3 text-xs font-medium ${
              lastActionFeedback.tone === 'emerald'
                ? 'text-[#059669]'
                : lastActionFeedback.tone === 'rose'
                  ? 'text-[#DC2626]'
                  : 'text-[#B45309]'
            }`}
          >
            {lastActionFeedback.message}
          </p>
        )}

        {/* Full-mode volatile memory placeholder mapping table */}
        {mode === 'full' && result.temporaryMappings.length > 0 && (
          <div className="mt-6 border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0F172A]">
                  Temporary In-Memory Placeholder Mapping
                </h3>
                <p className="text-xs text-slate-500">
                  Stored strictly in browser memory for this session · Cleared on Reset or page refresh
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevealMappings((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap"
              >
                {revealMappings ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide Synthetic Values
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    Reveal Synthetic Values
                  </>
                )}
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-[#CBD5E1]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#F8FAFC] text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Placeholder</th>
                    <th className="px-4 py-2.5 font-semibold">Category</th>
                    <th className="px-4 py-2.5 font-semibold">Original Value (RAM Only)</th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Replacements
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {result.temporaryMappings.map((mapping) => (
                    <tr key={mapping.placeholder} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-medium text-[#059669] whitespace-nowrap">
                        {mapping.placeholder}
                      </td>
                      <td className="px-4 py-2.5 text-[#0F172A] whitespace-nowrap">
                        {CATEGORY_LABELS[mapping.category] ?? mapping.category}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 max-w-[260px] truncate">
                        {revealMappings
                          ? mapping.originalValue
                          : `${'•'.repeat(Math.min(12, Math.max(6, mapping.originalLength)))} (${mapping.originalLength} chars)`}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F172A]">
                        {mapping.occurrences}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
