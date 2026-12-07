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

test('every classic ending qualifies, including the first and consecutive short games', () => {
  let policy = P.restore();
  for (let round = 0; round < 5; round++) {
    const result = P.finishRound(policy, 'classic', () => assert.fail('Classic must not roll a challenge interval'));
    assert.equal(result.eligible, true);
    assert.deepEqual(result.state, policy);
    policy = P.restore(JSON.parse(JSON.stringify(result.state)));
  }
});

test('challenge intervals of two and three are sampled once per cycle and survive mode changes and reloads', () => {
  for (const interval of [2, 3]) {
    let samples = 0, policy = P.restore();
    const random = () => { samples++; return interval === 2 ? 0.49 : 0.5; };
    for (let round = 1; round <= interval; round++) {
      const result = P.finishRound(policy, 'challenge', random);
      assert.equal(result.eligible, round === interval);
      assert.equal(result.state.challengeRoundsLeft, interval - round);
      const classic = P.finishRound(result.state, 'classic', random);
      assert.equal(classic.eligible, true);
      policy = P.restore(JSON.parse(JSON.stringify(classic.state)));
    }
    assert.equal(samples, 1);
    for (let round = 0; round < 3; round++) {
      const waiting = P.finishRound(policy, 'challenge', random);
      assert.equal(waiting.eligible, true, 'an unavailable or failed show stays due for the next challenge');
      policy = waiting.state;
    }
    assert.equal(samples, 1);
  }
});

test('legacy mixed-mode counts start a new challenge interval', () => {
  for (const old of [{ rounds: 20, sinceAd: 8 }, { version: 2, rounds: 20, sinceAd: 2, lastFullscreen: 123 }]) {
    assert.deepEqual(P.restore(old), P.restore());
    assert.equal(P.finishRound(old, 'challenge', () => 0).eligible, false);
  }
  for (const invalid of [-1, 1.5, 3, '2']) {
    assert.deepEqual(P.restore({ version: 3, challengeRoundsLeft: invalid }), P.restore());
  }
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

test('only the confirmed display of the requested interstitial starts a new challenge cycle', async () => {
  const h = harness();
  let policy = { version: 3, challengeRoundsLeft: 0 }, shown = 0;
  const onShown = () => { shown++; policy = P.restore(); };
  const failed = h.client.interstitial('first', onShown);
  h.receive({ type: 'result', id: h.sent[0].id, status: 'unavailable' });
  await failed;
  h.receive({ type: 'shown', id: h.sent[0].id, format: 'interstitial' });
  assert.equal(shown, 0); assert.equal(policy.challengeRoundsLeft, 0);
  const done = h.client.interstitial('second', onShown);
  const id = h.sent[1].id;
  h.receive({ type: 'shown', id, format: 'rewarded' });
  assert.equal(shown, 0);
  h.receive({ type: 'shown', id, format: 'interstitial' });
  h.receive({ type: 'shown', id, format: 'interstitial' });
  assert.equal(shown, 1); assert.equal(policy.challengeRoundsLeft, null);
  h.receive({ type: 'result', id, status: 'dismissed' });
  await done;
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
