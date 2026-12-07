const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');

// Authored solutions are independent fixtures: each puzzle must be winnable,
// including cuts, a second tray, simultaneous clears and multiple objectives.
const solutions = require('./fixtures/challenge-solutions.json');

E.CHALLENGES.slice(0, 6).forEach((stage, index) => test(`${stage.id}: authored solution earns 3 stars and persists`, () => {
  let state = E.newChallenge(stage.id);
  assert.ok(E.validState(state)); assert.equal(state.over, false);
  assert.equal(E.fullLines(state.board).count, 0);
  assert.deepEqual(state, E.newChallenge(stage.id));
  for (const [action, ...args] of solutions[stage.id]) {
    const before = JSON.stringify(state), result = E[action](state, ...args);
    assert.ok(result, `valid ${action} ${args}`);
    assert.equal(JSON.stringify(state), before, 'does not mutate input');
    state = result.state;
    assert.ok(E.validState(state));
    assert.deepEqual(E.restore(JSON.parse(JSON.stringify(state))), state);
  }
  const result = E.challengeStatus(state);
  assert.equal(result.status, 'won'); assert.equal(result.stars, 3); assert.equal(state.over, true);
  assert.ok(result.goals.every(goal => goal.value >= goal.target));
  assert.equal(E.place(state, 0, 0, 0), null); assert.equal(E.cut(state, 0, 'vertical', 1), null);
}));

test('success on the final allowed move takes priority over exhaustion', () => {
  let state = E.newChallenge('first-light');
  const stage = E.challengeStatus(state).stage;
  state.moves = stage.moves - stage.par;
  for (const [action, ...args] of solutions[stage.id]) {
    assert.equal(state.over, false);
    state = E[action](state, ...args).state;
  }
  const result = E.challengeStatus(state);
  assert.equal(result.movesLeft, 0); assert.equal(result.status, 'won'); assert.equal(result.stars, 1);
  assert.deepEqual(E.restore(state), state);
});

test('move exhaustion ends a challenge even with legal placements remaining', () => {
  const state = E.newChallenge('first-light'); state.moves = E.challengeStatus(state).stage.moves - 1;
  const [action, ...args] = solutions['first-light'][0];
  const next = E[action](state, ...args).state;
  assert.equal(E.canContinue(next), true);
  assert.equal(next.over, true); assert.equal(E.challengeStatus(next).reason, 'moves');
  assert.equal(E.challengeStatus(next).stars, 0);
  const forged = { ...next, over: false };
  assert.equal(E.restore(forged).over, true);
});

test('a blocked challenge fails before its move budget runs out', () => {
  const state = E.newChallenge('first-light');
  state.board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));
  state.tray = [{ shape: 'square', color: 1 }]; state.cutsLeft = 0;
  const restored = E.restore(state);
  assert.equal(restored.over, true); assert.equal(E.challengeStatus(restored).reason, 'blocked');
});

test('cuts do not consume a placement and remain spent after restoring and redealing', () => {
  let state = E.newChallenge('cut-and-fit');
  for (const [action, ...args] of solutions['cut-and-fit']) {
    const before = state;
    state = E.restore(E[action](state, ...args).state);
    if (action === 'cut') { assert.equal(state.moves, before.moves); assert.equal(state.cutsLeft, before.cutsLeft - 1); }
  }
  assert.equal(state.cutsLeft, 0); assert.ok(state.challenge.dealIndex >= 2);
  assert.ok(E.validState(state)); assert.equal(E.challengeStatus(state).status, 'won');
});

test('every objective must be met, and the two-star threshold is respected', () => {
  let state = E.newChallenge('all-clear'); const stage = E.challengeStatus(state).stage;
  state.challenge.allClears = 1; state.moves = 1;
  assert.equal(E.challengeStatus(state).status, 'playing');
  state.lines = stage.goals.find(goal => goal.metric === 'lines').target; state.moves = stage.par + 1;
  assert.equal(E.challengeStatus(state).status, 'won'); assert.equal(E.challengeStatus(state).stars, 2);
  state.moves++; assert.equal(E.challengeStatus(state).stars, 1);
});

test('invalid challenge saves are rejected; classic saves stay separate', () => {
  const state = E.newChallenge('neon-master');
  for (const bad of [
    { ...state, version: 2 }, { ...state, challenge: null },
    { ...state, challenge: { ...state.challenge, id: 'missing' } },
    { ...state, challenge: { ...state.challenge, allClears: -1 } },
    { ...state, challenge: { ...state.challenge, dealIndex: 100 } },
    { ...state, challenge: { ...state.challenge, maxBurst: 3 } },
    { ...state, moves: E.challengeStatus(state).stage.moves + 1 }, { ...state, cutsLeft: 3 },
    { ...state, challenge: { ...state.challenge, revision: 999 } }
  ]) assert.equal(E.restore(bad), null);
  assert.equal(E.newChallenge('missing'), null);
  const classic = E.newGame(); assert.equal(classic.version, 9);
  assert.equal(E.challengeStatus(classic), null); assert.deepEqual(E.restore(classic), classic);
});

test('retired challenge saves restart the same stable stage without reusing an old board or counters', () => {
  const legacy = E.newChallenge('stage-180');
  legacy.moves = 99; legacy.score = 99999; legacy.challenge.allClears = 1;
  delete legacy.challenge.revision;
  const before = JSON.stringify(legacy);
  assert.deepEqual(E.restore(legacy), E.newChallenge('stage-180'));
  assert.equal(JSON.stringify(legacy), before);
  legacy.challenge.revision = 1;
  assert.deepEqual(E.restore(legacy), E.newChallenge('stage-180'));
  legacy.challenge.revision = 2;
  assert.deepEqual(E.restore(legacy), E.newChallenge('stage-180'));
  const first = E.newChallenge('first-light');
  const [action, ...args] = solutions[first.challenge.id][0];
  const played = E[action](first, ...args).state;
  assert.equal(played.challenge.revision, 2);
  assert.deepEqual(E.restore(played), played);
  legacy.challenge.id = 'missing'; assert.equal(E.restore(legacy), null);
});

test('a saved easy puzzle from before the rebalance restarts at the same stage', () => {
  const stage = E.newChallenge('easy-125');
  const retired = { ...stage, board: E.emptyBoard(), moves: 1, score: 200, cutsLeft: 2,
    challenge: { ...stage.challenge, revision: 1 } };
  assert.deepEqual(E.restore(retired), stage);
  assert.deepEqual(E.restore({ ...retired, challenge: { ...retired.challenge, revision: 2 } }), stage);
  assert.deepEqual(E.restore({ ...retired, challenge: { ...retired.challenge, revision: 3 } }), stage);
  assert.equal(E.restore({ ...retired, challenge: { ...retired.challenge, revision: 999 } }), null);
  const first = E.place(E.newChallenge('easy-001'), 1, 3, 2).state;
  assert.deepEqual(E.restore(first), first, 'the unchanged opening puzzle still resumes in place');
});

test('random challenge play always terminates within the placement and cut budgets', () => {
  let seed = 81723;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (const stage of E.CHALLENGES) for (let game = 0; game < 20; game++) {
    let state = E.newChallenge(stage.id), actions = 0;
    while (!state.over && actions++ < stage.moves + stage.cuts + 1) {
      const options = state.tray.flatMap((piece, slot) => E.placements(state.board, piece).map(([r, c]) => [slot, r, c]));
      const cuts = state.cutsLeft ? state.tray.flatMap((piece, slot) => E.cutOptions(piece).map(option => [slot, option.axis, option.at])) : [];
      if (cuts.length && (!options.length || random() < .2)) state = E.cut(state, ...cuts[Math.floor(random() * cuts.length)]).state;
      else { assert.ok(options.length); state = E.place(state, ...options[Math.floor(random() * options.length)]).state; }
      assert.ok(E.validState(state)); assert.deepEqual(E.restore(state), state);
    }
    assert.ok(state.over); assert.ok(state.moves <= stage.moves); assert.ok(state.cutsLeft >= 0);
  }
});
