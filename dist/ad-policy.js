(function (root, factory) {
  const policy = factory();
  if (typeof module === 'object' && module.exports) module.exports = policy;
  else root.NeonAdPolicy = policy;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const POLICY_VERSION = 3;
  function restore(value) {
    // Earlier counters mixed both modes, so a new challenge interval starts on upgrade.
    const remaining = value?.challengeRoundsLeft;
    const valid = value?.version === POLICY_VERSION && Number.isInteger(remaining) && remaining >= 0 && remaining <= 2;
    return { version: POLICY_VERSION, challengeRoundsLeft: valid ? remaining : null };
  }
  function finishRound(value, mode, random = Math.random) {
    const state = restore(value);
    if (mode === 'classic') return { state, eligible: true };
    const remaining = state.challengeRoundsLeft ?? (random() < 0.5 ? 2 : 3);
    state.challengeRoundsLeft = Math.max(0, remaining - 1);
    return { state, eligible: state.challengeRoundsLeft === 0 };
  }
  return { restore, finishRound };
});
