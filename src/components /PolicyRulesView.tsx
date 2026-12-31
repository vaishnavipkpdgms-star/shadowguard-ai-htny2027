import { useMemo, useState } from 'react';
import {
  Info,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS } from '../engine/defaultRules';
import { runLocalMasking, validateRulePattern } from '../engine/maskingEngine';
import {
  GuardrailConfig,
  PolicyRule,
  RuleAction,
  RuleCategory,
} from '../engine/types';

interface PolicyRulesViewProps {
  rules: PolicyRule[];
  config: GuardrailConfig;
  onToggleRule: (id: string) => void;
  onUpdateRuleAction: (id: string, action: RuleAction) => void;
  onUpdateRulePattern: (id: string, pattern: string, sampleMatch: string) => void;
  onAddCustomRule: (rule: PolicyRule) => void;
  onDeleteCustomRule: (id: string) => void;
  onResetRules: () => void;
  onUpdateConfig: (patch: Partial<GuardrailConfig>) => void;
}

const ACTION_OPTIONS: { value: RuleAction; label: string }[] = [
  { value: 'redirect_nebius', label: 'Mask + Redirect to Nebius' },
  { value: 'mask_and_nudge', label: 'Mask + Friendly Nudge' },
  { value: 'nudge_only', label: 'Nudge Only' },
];

export function PolicyRulesView({
  rules,
  config,
  onToggleRule,
  onUpdateRuleAction,
  onUpdateRulePattern,
  onAddCustomRule,
  onDeleteCustomRule,
  onResetRules,
  onUpdateConfig,
}: PolicyRulesViewProps) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingRule, setEditingRule] = useState<PolicyRule | null>(null);
  const [editPattern, setEditPattern] = useState('');
  const [editSample, setEditSample] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newPrefix, setNewPrefix] = useState('REDACTED_CUSTOM');
  const [newPattern, setNewPattern] = useState('INV-\\d{4}-\\d{4}');
  const [newSample, setNewSample] = useState('Share INV-2026-8421 before Friday.');
  const [newAction, setNewAction] = useState<RuleAction>('mask_and_nudge');
  const [newDescription, setNewDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [quickTestInput, setQuickTestInput] = useState(
    'For Project-Orion-Q4-Merger (FY26-Forecast), send AKIAIOSFODNN7EXAMPLE to client.rahul@synth-bank.example.'
  );

  const editPreview = useMemo(() => {
    if (!editingRule) return { valid: true, masked: '', count: 0, error: undefined as string | undefined };
    const check = validateRulePattern(editPattern, editingRule.flags);
    if (!check.valid) return { valid: false, masked: '', count: 0, error: check.error };
    const res = runLocalMasking(editSample, [
      { ...editingRule, pattern: editPattern, enabled: true },
    ]);
    return { valid: true, masked: res.maskedText, count: res.entities.length, error: undefined };
  }, [editingRule, editPattern, editSample]);

  const handleOpenEdit = (rule: PolicyRule) => {
    setEditingRule(rule);
    setEditPattern(rule.pattern);
    setEditSample(rule.sampleMatch);
    setEditError(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule) return;
    const check = validateRulePattern(editPattern, editingRule.flags);
    if (!check.valid) {
      setEditError(check.error ?? 'Invalid regex pattern.');
      return;
    }
    onUpdateRulePattern(editingRule.id, editPattern.trim(), editSample.trim() || editingRule.sampleMatch);
    setEditingRule(null);
    setEditError(null);
  };

  const quickTestResult = useMemo(
    () => runLocalMasking(quickTestInput, rules),
    [quickTestInput, rules]
  );

  const customRuleTestResult = useMemo(() => {
    const check = validateRulePattern(newPattern, 'gi');
    if (!check.valid) return { valid: false, error: check.error, masked: '' };
    const tempRule: PolicyRule = {
      id: 'preview-rule',
      name: newName || 'Preview Rule',
      category: 'CUSTOM',
      placeholderPrefix: newPrefix.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') || 'REDACTED_CUSTOM',
      pattern: newPattern,
      flags: 'gi',
      enabled: true,
      action: newAction,
      description: '',
      sampleMatch: '',
      guidanceMessage: '',
    };
    const res = runLocalMasking(newSample, [tempRule]);
    return { valid: true, error: undefined, masked: res.maskedText, count: res.entities.length };
  }, [newName, newPrefix, newPattern, newSample, newAction]);

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newName.trim();
    const cleanedPrefix = newPrefix
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_');

    if (!cleanedName) {
      setFormError('Please provide a rule name.');
      return;
    }
    if (!cleanedPrefix) {
      setFormError('Please provide a placeholder prefix.');
      return;
    }
    const check = validateRulePattern(newPattern, 'gi');
    if (!check.valid) {
      setFormError(check.error ?? 'Invalid pattern.');
      return;
    }

    onAddCustomRule({
      id: `custom-${Date.now()}`,
      name: cleanedName,
      category: 'CUSTOM',
      placeholderPrefix: cleanedPrefix,
      pattern: newPattern.trim(),
      flags: 'gi',
      enabled: true,
      action: newAction,
      description:
        newDescription.trim() || 'Custom local masking rule added in the governance dashboard.',
      sampleMatch: newSample.trim().slice(0, 60) || 'Custom pattern match',
      guidanceMessage: 'A custom sensitive pattern was masked locally before submission.',
      isCustom: true,
    });

    setShowCreateModal(false);
    setNewName('');
    setNewDescription('');
    setFormError(null);
  };

  return (
    <div className="space-y-6">
      {/* Global Guardrail & Placeholder Settings */}
      <section className="rounded-xl border border-[#CBD5E1] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              Global Guardrail &amp; Nudge Settings
            </h2>
            <p className="text-xs text-slate-500">
              Changes immediately apply to the Live Prompt Masking Sandbox
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetRules}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Custom Rule
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4">
            <label
              htmlFor="strike-threshold"
              className="block text-xs font-semibold text-[#0F172A]"
            >
              Escalation Strike Threshold
            </label>
            <p className="mt-1 text-xs text-slate-500">
              Consecutive raw bypass attempts before SecOps receives a metadata-only ticket.
            </p>
            <select
              id="strike-threshold"
              value={config.strikeThreshold}
              onChange={(e) =>
                onUpdateConfig({ strikeThreshold: Number(e.target.value) })
              }
              className="mt-3 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value={2}>2 consecutive bypass attempts</option>
              <option value={3}>3 consecutive bypass attempts (Recommended)</option>
              <option value={4}>4 consecutive bypass attempts</option>
              <option value={5}>5 consecutive bypass attempts</option>
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4">
            <p className="text-xs font-semibold text-[#0F172A]">
              Local Attachment Detection
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Prompt employees to use Nebius when a file upload is attempted on external AI.
            </p>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[#0F172A]">
              <input
                type="checkbox"
                checked={config.detectInternalAttachments}
                onChange={(e) =>
                  onUpdateConfig({ detectInternalAttachments: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8] focus:ring-[#1D4ED8]"
              />
              Flag simulated file uploads locally
            </label>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8]">
              <Info className="h-3.5 w-3.5" />
              Nebius Integration (Placeholder)
            </div>
            <p className="mt-1 text-xs text-slate-600">
              API connection is intentionally disabled until Nebius Enterprise credentials
              are provided.
            </p>
            <p className="mt-2 font-mono text-[11px] text-slate-700 break-all">
              {config.nebiusEndpointPlaceholder}
            </p>
          </div>
        </div>
      </section>

      {/* Policy Rules Table */}
      <section className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Local Detection &amp; Masking Rules
          </h2>
          <p className="text-xs text-slate-500">
            {rules.filter((r) => r.enabled).length} of {rules.length} rules active ·
            Executed 100% locally inside the browser
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-[#F8FAFC] text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3 font-semibold whitespace-nowrap">Enabled</th>
                <th className="px-3 py-3 font-semibold min-w-[200px]">Rule &amp; Purpose</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Placeholder</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Synthetic Example</th>
                <th className="px-5 py-3 font-semibold whitespace-nowrap">Action Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rules.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4 align-top">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.enabled}
                      aria-label={`Toggle ${rule.name}`}
                      onClick={() => onToggleRule(rule.id)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                        rule.enabled ? 'bg-[#059669]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          rule.enabled ? 'translate-x-[18px]' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </td>
                  <td className="px-3 py-4 align-top">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#0F172A]">{rule.name}</span>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(rule)}
                        className="text-slate-400 hover:text-[#1D4ED8]"
                        aria-label={`Configure pattern for ${rule.name}`}
                        title="Edit pattern"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {rule.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomRule(rule.id)}
                          className="text-slate-400 hover:text-[#DC2626]"
                          aria-label={`Delete custom rule ${rule.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 max-w-md">
                      {rule.description}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Category: {CATEGORY_LABELS[rule.category] ?? rule.category}
                    </p>
                  </td>
                  <td className="px-3 py-4 align-top font-mono text-xs text-[#059669] whitespace-nowrap">
                    [{rule.placeholderPrefix}_1]
                  </td>
                  <td className="px-3 py-4 align-top font-mono text-xs text-slate-600 max-w-[200px] break-all">
                    {rule.sampleMatch}
                  </td>
                  <td className="px-5 py-4 align-top whitespace-nowrap">
                    <select
                      aria-label={`Action for ${rule.name}`}
                      value={rule.action}
                      onChange={(e) =>
                        onUpdateRuleAction(rule.id, e.target.value as RuleAction)
                      }
                      className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
                    >
                      {ACTION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Inline Rule Tester */}
      <section className="rounded-xl border border-[#CBD5E1] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-display text-sm font-bold text-[#0F172A]">
              Quick Policy Check
            </h2>
            <p className="text-xs text-slate-500">
              Test your current enabled rules instantly without leaving this page
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {quickTestResult.entities.length} matches · {quickTestResult.executionMs} ms
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <input
            type="text"
            value={quickTestInput}
            onChange={(e) => setQuickTestInput(e.target.value)}
            aria-label="Quick rule test input"
            className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
          />
          <div className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 py-2.5 font-mono text-xs text-[#0F172A] break-words">
            {quickTestResult.maskedText}
          </div>
        </div>
      </section>

      {/* Add Custom Rule Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-rule-title"
        >
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setShowCreateModal(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleCreateRule}
            className="relative z-10 w-full max-w-lg rounded-xl border border-[#CBD5E1] bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="custom-rule-title"
                  className="font-display text-lg font-bold text-[#0F172A]"
                >
                  Create Custom Local Masking Rule
                </h2>
                <p className="text-xs text-slate-500">
                  Validated locally for safe, sub-50ms browser execution
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Rule Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Invoice Reference IDs"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Placeholder Prefix
                </label>
                <input
                  type="text"
                  value={newPrefix}
                  onChange={(e) => setNewPrefix(e.target.value)}
                  placeholder="REDACTED_INVOICE"
                  className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Regex Pattern
              </label>
              <input
                type="text"
                value={newPattern}
                onChange={(e) => setNewPattern(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Policy Action
              </label>
              <select
                value={newAction}
                onChange={(e) => setNewAction(e.target.value as RuleAction)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Description (Optional)
              </label>
              <input
                type="text"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Protects internal billing references in finance prompts."
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Live Rule Preview
              </label>
              <input
                type="text"
                value={newSample}
                onChange={(e) => setNewSample(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
              {customRuleTestResult.valid ? (
                <p className="mt-2 font-mono text-xs text-[#059669] break-words">
                  Output: {customRuleTestResult.masked}
                </p>
              ) : (
                <p className="mt-2 text-xs text-[#DC2626]">
                  {customRuleTestResult.error}
                </p>
              )}
            </div>

            {formError && (
              <p className="text-xs font-medium text-[#DC2626]">{formError}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF]"
              >
                Save Rule
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Edit Existing Rule Pattern Modal */}
      {editingRule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-rule-title"
        >
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setEditingRule(null)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveEdit}
            className="relative z-10 w-full max-w-lg rounded-xl border border-[#CBD5E1] bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="edit-rule-title"
                  className="font-display text-lg font-bold text-[#0F172A]"
                >
                  Configure Pattern: {editingRule.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Placeholder prefix:{' '}
                  <span className="font-mono text-[#059669]">
                    [{editingRule.placeholderPrefix}_1]
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0F172A] mb-1">
                Regex Pattern
              </label>
              <textarea
                rows={3}
                value={editPattern}
                onChange={(e) => setEditPattern(e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Test Sample Text
              </label>
              <input
                type="text"
                value={editSample}
                onChange={(e) => setEditSample(e.target.value)}
                className="w-full rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
              {editPreview.valid ? (
                <p className="mt-2 font-mono text-xs text-[#059669] break-words">
                  Output ({editPreview.count} match{editPreview.count === 1 ? '' : 'es'}):{' '}
                  {editPreview.masked}
                </p>
              ) : (
                <p className="mt-2 text-xs text-[#DC2626]">{editPreview.error}</p>
              )}
            </div>

            {editError && (
              <p className="text-xs font-medium text-[#DC2626]">{editError}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E40AF]"
              >
                Save Pattern
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
