const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const P = require('../dist/ad-policy.js');
const createAds = require('../dist/ads.js');

function blocked(shape = 'h2') {
  const state = E.newGame();
  state.board = Array.from({length: 8}, (_, r) => Array.from({length: 8}, (_, c) => (r + c) % 2 ? 0 : 1));
  state.tray = [{shape, color: 1}, null, null];
  state.cutsLeft = 0;
  state.over = true;
  return state;
}

test('a rewarded cut rescues only a board with a usable extra cut', () => {
  const state = blocked();
  const before = JSON.stringify(state);
  assert.equal(E.canRewardCut(state), true);
  const next = E.rewardCut(state);
  assert.equal(next.cutsLeft, 1);
  assert.equal(next.rewardedCutUsed, true);
  assert.equal(next.over, false);
  assert.equal(next.score, state.score);
  assert.deepEqual(next.board, state.board);
  assert.equal(JSON.stringify(state), before);
  assert.equal(E.rewardCut(next), null);
  assert.equal(E.canRewardCut(blocked('bigSquare')), false, 'one cut cannot make a 3x3 fit isolated holes');
  assert.equal(E.rewardCut(blocked('bigSquare')), null);
});

test('reward eligibility respects mode, cut balance, shapes and once-per-round storage', () => {
  assert.equal(E.rewardCut(E.newChallenge(E.CHALLENGES[0].id)), null);
  assert.equal(E.rewardCut({...blocked(), cutsLeft: 1}), null);
  assert.equal(E.rewardCut({...blocked(), rewardedCutUsed: true}), null);
  assert.equal(E.rewardCut(blocked('dot')), null);
  const state = E.rewardCut(blocked());
  state.adRoundId = 'saved_round'; state.adEndHandled = true;
  const cut = E.cut(state, 0, 'vertical', 1).state;
  const restored = E.restore(JSON.parse(JSON.stringify(cut)));
  assert.ok(restored);
  assert.equal(restored.cutsLeft, 0);
  assert.equal(restored.rewardedCutUsed, true);
  assert.equal(restored.adRoundId, 'saved_round');
  assert.equal(restored.adEndHandled, true);
  assert.equal(E.canRewardCut(restored), false);
  const restarted = E.newGame();
  restarted.cutsLeft = 0; restarted.tray[0] = {shape: 'h2', color: 1};
  assert.equal(E.canRewardCut(restarted), true);
});

test('save validation allows the single earned cut and rejects malformed reward metadata', () => {
  const state = {...E.newGame(), cutsLeft: 4};
  assert.equal(E.validState(state), false);
  assert.equal(E.validState({...state, rewardedCutUsed: true}), true);
  assert.equal(E.validState({...state, cutsLeft: 5, rewardedCutUsed: true}), false);
  assert.equal(E.validState({...E.newGame(), rewardedCutUsed: 1}), false);
  assert.equal(E.validState({...E.newGame(), adRoundId: '<script>'}), false);
  assert.equal(E.validState({...E.newGame(), adEndHandled: 'true'}), false);
  assert.equal(E.validState({...E.newChallenge(E.CHALLENGES[0].id), rewardedCutUsed: true}), false);
});

test('classic interstitials qualify after the first game and every subsequent completion', () => {
  let policy = P.restore();
  for (let round = 1; round <= 4; round++) {
    const now = 200000 * round;
    const result = P.finishRound(policy, now, {mode: 'classic'});
    assert.equal(result.eligible, true, `classic round ${round}`);
    policy = P.shown(result.state, now, 'interstitial');
    policy = P.restore(JSON.parse(JSON.stringify(policy)));
  }
});

test('challenge interstitials start at the third completion and repeat every three completions', () => {
  let policy = P.restore();
  for (let round = 1; round <= 9; round++) {
    const now = 200000 * round;
    const result = P.finishRound(policy, now, {mode: 'challenge'});
    assert.equal(result.eligible, round % 3 === 0, `round ${round}`);
    policy = result.eligible ? P.shown(result.state, now, 'interstitial') : result.state;
    policy = P.restore(JSON.parse(JSON.stringify(policy)));
  }
});

test('switching from classic keeps the existing challenge completion interval', () => {
  const classic = P.finishRound(P.restore(), 200000, {mode: 'classic'});
  let policy = P.restore(JSON.parse(JSON.stringify(P.shown(classic.state, 200000, 'interstitial'))));
  for (let round = 1; round <= 3; round++) {
    const result = P.finishRound(policy, 400000, {mode: 'challenge'});
    assert.equal(result.eligible, round === 3, `challenge round ${round} after classic ad`);
    policy = result.state;
  }
});

test('classic still observes the fullscreen cooldown when the completion count is low', () => {
  const first = P.finishRound(P.restore(), 200000, {mode: 'classic'});
  const afterAd = P.shown(first.state, 200000, 'interstitial');
  assert.equal(P.finishRound(afterAd, 379999, {mode: 'classic'}).eligible, false);
  assert.equal(P.finishRound(afterAd, 380000, {mode: 'classic'}).eligible, true);
});

test('upgrading counts initial rounds without resetting an existing ad interval', () => {
  const beforeThird = {rounds: 2, sinceAd: 0, lastFullscreen: 0};
  assert.equal(P.finishRound(beforeThird, 200000).eligible, true);
  const pastThird = {rounds: 3, sinceAd: 0, lastFullscreen: 0};
  assert.equal(P.finishRound(pastThird, 200000).eligible, true);
  let afterAd = {rounds: 6, sinceAd: 0, lastFullscreen: 200000};
  for (let round = 1; round <= 3; round++) {
    const result = P.finishRound(afterAd, 400000);
    assert.equal(result.eligible, round === 3);
    afterAd = P.restore(JSON.parse(JSON.stringify(result.state)));
  }
  const afterNewFirstAd = P.shown(P.finishRound(beforeThird, 200000).state, 200000, 'interstitial');
  assert.equal(P.restore(afterNewFirstAd).sinceAd, 0, 'new saves must not repeat the legacy migration');
});

test('a skipped third-round ad remains eligible at the next permitted round end', () => {
  const beforeThird = P.finishRound(P.finishRound(P.restore(), 200000).state, 200000).state;
  for (const options of [{rewarded: true}, {recoverable: true}]) {
    const third = P.finishRound(beforeThird, 200000, options);
    assert.equal(third.eligible, false);
    assert.equal(P.finishRound(third.state, 400000).eligible, true);
  }
  const unavailable = P.finishRound(beforeThird, 200000);
  assert.equal(unavailable.eligible, true);
  assert.equal(P.finishRound(unavailable.state, 400000).eligible, true, 'only a shown ad resets the interval');
  const recentReward = P.shown(beforeThird, 200000, 'rewarded');
  const tooSoon = P.finishRound(recentReward, 379999);
  assert.equal(tooSoon.eligible, false);
  assert.equal(P.finishRound(tooSoon.state, 380000).eligible, true);
});

test('rewarded/rescuable rounds and the three-minute cooldown suppress interstitials', () => {
  const ready = {...P.restore(), rounds: 8, sinceAd: 5, lastFullscreen: 200000};
  const afterReward = P.shown(ready, 500000, 'rewarded');
  assert.equal(afterReward.sinceAd, 5);
  for (const mode of ['classic', 'challenge']) {
    assert.equal(P.finishRound(ready, 379999, {mode}).eligible, false);
    assert.equal(P.finishRound(ready, 380000, {mode}).eligible, true);
    assert.equal(P.finishRound(ready, 500000, {mode, rewarded: true}).eligible, false);
    assert.equal(P.finishRound(ready, 500000, {mode, recoverable: true}).eligible, false);
    assert.equal(P.finishRound(ready, 100000, {mode}).eligible, false, 'clock rollback must not bypass cooldown');
    assert.equal(P.finishRound(afterReward, 600000, {mode}).eligible, false);
  }
  assert.deepEqual(P.restore({rounds: -1, sinceAd: NaN, lastFullscreen: 'bad'}), P.restore());
});

function harness() {
  const sent = [], timeouts = new Map();
  let timerId = 0;
  const bridge = {postMessage: message => sent.push(JSON.parse(message))};
  const client = createAds(bridge, {
    setTimeout(fn) { timeouts.set(++timerId, fn); return timerId; },
    clearTimeout(id) { timeouts.delete(id); }
  });
  return {client, sent, timeouts, receive: value => bridge.onmessage({data: JSON.stringify(value)})};
}

test('browser without native bridge keeps ads optional and gameplay available', async () => {
  const ads = createAds();
  assert.equal(ads.supported, false);
  assert.deepEqual(await ads.reward('round1'), {status: 'unavailable'});
  assert.deepEqual(await ads.interstitial('round1'), {status: 'unavailable'});
});

test('a dismissed or failed ad never emits a reward', async () => {
  for (const status of ['dismissed', 'unavailable']) {
    const h = harness(); let rewards = 0;
    h.client.on('reward', () => rewards++);
    const done = h.client.reward('round1');
    h.receive({type: 'result', id: h.sent[0].id, status});
    assert.equal((await done).status, status);
    assert.equal(rewards, 0);
    assert.equal(h.timeouts.size, 0);
  }
});

test('visible ads hold the input lock until dismissed; duplicate results are harmless', async () => {
  const h = harness(); let finished = false;
  const done = h.client.reward('round1').then(result => { finished = true; return result; });
  const id = h.sent[0].id;
  assert.ok(h.sent[0].expiresAt > Date.now());
  h.receive({type: 'shown', id, format: 'rewarded'});
  assert.equal(h.timeouts.size, 0);
  await Promise.resolve();
  assert.equal(finished, false);
  assert.equal((await h.client.reward('round1')).status, 'unavailable');
  h.receive({type: 'result', id, status: 'rewarded'});
  h.receive({type: 'result', id, status: 'dismissed'});
  assert.equal((await done).status, 'rewarded');
});

test('native startup failure times out without a late interstitial retry', async () => {
  const h = harness();
  const done = h.client.interstitial('round1');
  [...h.timeouts.values()][0]();
  assert.equal((await done).status, 'unavailable');
  h.receive({type: 'result', id: h.sent[0].id, status: 'dismissed'});
  assert.equal(h.sent.length, 1);
});

test('unacknowledged earned rewards recover after restart without granting twice', () => {
  const h = harness();
  let state = {...blocked(), adRoundId: 'round1'};
  h.client.on('reward', receipt => {
    if (state.adRoundId === receipt.roundId) {
      state = E.rewardCut(state) || state;
      state = E.restore(JSON.parse(JSON.stringify(state)));
      h.client.acknowledge(receipt.token);
    }
  });
  const receipt = {roundId: 'round1', token: 'receipt1'};
  h.receive({type: 'status', rewardedReady: true, pendingReward: receipt});
  h.receive({type: 'reward', receipt});
  assert.equal(state.cutsLeft, 1);
  assert.equal(state.rewardedCutUsed, true);
  assert.equal(h.sent[0].action, 'ackReward');
  assert.equal(h.sent[0].token, 'receipt1');
});
