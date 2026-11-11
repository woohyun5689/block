(function (root, factory) {
  const policy = factory();
  if (typeof module === 'object' && module.exports) module.exports = policy;
  else root.NeonAdPolicy = policy;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const COOLDOWN_MS = 180000, FIRST_AD_ROUND = 3, ROUNDS_BETWEEN = 3, POLICY_VERSION = 2;
  function restore(value) {
    const rounds = Number.isSafeInteger(value?.rounds) && value.rounds >= 0 ? value.rounds : 0;
    let sinceAd = Number.isSafeInteger(value?.sinceAd) && value.sinceAd >= 0 ? value.sinceAd : 0;
    // Older saves excluded the first three rounds from this counter. Restore
    // those completions only when no interstitial has reset the old counter.
    if (value?.version === undefined && rounds - sinceAd <= 3) sinceAd = rounds;
    return {
      version: POLICY_VERSION, rounds, sinceAd,
      lastFullscreen: Number.isSafeInteger(value?.lastFullscreen) && value.lastFullscreen >= 0 ? value.lastFullscreen : 0
    };
  }
  function finishRound(value, now, { mode = 'challenge', rewarded = false, recoverable = false } = {}) {
    const state = restore(value);
    state.rounds++;
    state.sinceAd++;
    // Longer classic games qualify after every completion, including the first.
    const intervalComplete = mode === 'classic' ||
      (state.rounds >= FIRST_AD_ROUND && state.sinceAd >= ROUNDS_BETWEEN);
    return { state, eligible: !rewarded && !recoverable && intervalComplete &&
      now - state.lastFullscreen >= COOLDOWN_MS };
  }
  function shown(value, now, format) {
    const state = restore(value);
    state.lastFullscreen = now;
    if (format === 'interstitial') state.sinceAd = 0;
    return state;
  }
  return { COOLDOWN_MS, FIRST_AD_ROUND, ROUNDS_BETWEEN, restore, finishRound, shown };
});
