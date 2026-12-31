/**
 * Pure, framework-agnostic consecutive bypass counter ("Nudge First, Alert Last").
 * Shared by the AegisMask dashboard and the Manifest V3 Chrome Extension.
 *
 * Security invariant: Tracks ONLY integer strike count and non-sensitive
 * escalation metadata — never stores raw prompts, secrets, or mappings.
 */

export const DEFAULT_BYPASS_THRESHOLD = 3;

export type BypassStatus = 'active' | 'nudge' | 'alert';

export interface BypassCounterState {
  consecutiveCount: number;
  threshold: number;
  escalated: boolean;
  iconState: BypassStatus;
}

export interface BypassStepResult {
  nextState: BypassCounterState;
  shouldEscalate: boolean;
  remainingBeforeEscalation: number;
}

export function createBypassCounterState(
  threshold: number = DEFAULT_BYPASS_THRESHOLD
): BypassCounterState {
  const safeThreshold = Math.max(1, Math.floor(threshold));
  return {
    consecutiveCount: 0,
    threshold: safeThreshold,
    escalated: false,
    iconState: 'active',
  };
}

/**
 * Records a sensitive prompt warning (local nudge only — does NOT count as a bypass).
 */
export function markLocalNudge(state: BypassCounterState): BypassCounterState {
  return {
    ...state,
    iconState: state.escalated ? 'alert' : 'nudge',
  };
}

/**
 * Records a deliberate raw bypass attempt.
 * Escalates ONLY once consecutive raw bypass attempts reach the threshold (default: 3).
 */
export function recordRawBypassAttempt(
  state: BypassCounterState
): BypassStepResult {
  const nextCount = Math.min(state.threshold, state.consecutiveCount + 1);
  const shouldEscalate = nextCount >= state.threshold;
  const remainingBeforeEscalation = Math.max(0, state.threshold - nextCount);

  return {
    nextState: {
      ...state,
      consecutiveCount: nextCount,
      escalated: shouldEscalate,
      iconState: shouldEscalate ? 'alert' : 'nudge',
    },
    shouldEscalate,
    remainingBeforeEscalation,
  };
}

/**
 * Resets the consecutive bypass counter after a safe resolution
 * (Use Safe Prompt, Open Safely in Nebius, or manual reset).
 */
export function resetBypassCounter(
  state: BypassCounterState
): BypassCounterState {
  return {
    ...state,
    consecutiveCount: 0,
    escalated: false,
    iconState: 'active',
  };
}
