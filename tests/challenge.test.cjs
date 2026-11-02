const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');

// Authored solutions are independent fixtures: each puzzle must be winnable,
// including cuts, a second tray, simultaneous clears and multiple objectives.
const solutions = [
  [['place', 0, 5, 5], ['place', 1, 7, 6]],
  [['place', 0, 5, 6]],
  [['cut', 0, 'vertical', 2], ['place', 0, 2, 6], ['place', 1, 5, 5]],
  [['place', 0, 1, 6], ['place', 1, 3, 5], ['place', 2, 5, 6], ['place', 0, 7, 5]],
  [['place', 0, 4, 6], ['place', 1, 6, 0]],
  [['cut', 0, 'vertical', 2], ['place', 0, 1, 6], ['place', 1, 3, 5], ['place', 2, 5, 0], ['place', 3, 7, 5]]
];

E.CHALLENGES.slice(0, 6).forEach((stage, index) => test(`${stage.id}: authored solution earns 3 stars and persists`, () => {
  let state = E.newChallenge(stage.id);
  assert.ok(E.validState(state)); assert.equal(state.over, false);
  assert.equal(E.fullLines(state.board).count, 0);
  assert.deepEqual(state, E.newChallenge(stage.id));
  for (const [action, ...args] of solutions[index]) {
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
  state.moves = 3;
  state = E.place(state, 0, 5, 5).state;
  assert.equal(state.over, false);
  state = E.place(state, 1, 7, 6).state;
  const result = E.challengeStatus(state);
  assert.equal(result.movesLeft, 0); assert.equal(result.status, 'won'); assert.equal(result.stars, 1);
  assert.deepEqual(E.restore(state), state);
});

test('move exhaustion ends a challenge even with empty space and cuts left', () => {
  const state = E.newChallenge('first-light'); state.moves = 4;
  const next = E.place(state, 0, 0, 0).state;
  assert.equal(E.canContinue(next), true); assert.equal(next.cutsLeft, 1);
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
  state = E.cut(state, 0, 'vertical', 2).state;
  assert.equal(state.moves, 0); assert.equal(state.cutsLeft, 0);
  state = E.restore(state); assert.equal(state.tray.length, 4);
  state = E.place(state, 0, 0, 0).state;
  state = E.place(state, 1, 0, 3).state;
  state = E.place(state, 2, 6, 0).state;
  state = E.place(state, 3, 3, 7).state;
  assert.equal(state.cutsLeft, 0); assert.equal(state.challenge.dealIndex, 2);
  assert.ok(E.validState(state)); assert.deepEqual(state.tray.map(piece => piece.shape), ['h2', 'h3', 'dot']);
});

test('every objective must be met, and the two-star threshold is respected', () => {
  let state = E.newChallenge('all-clear');
  state.challenge.allClears = 1; state.moves = 1;
  assert.equal(E.challengeStatus(state).status, 'playing');
  state.score = 1500; state.moves = 3;
  assert.equal(E.challengeStatus(state).status, 'won'); assert.equal(E.challengeStatus(state).stars, 2);
});

test('invalid challenge saves are rejected; classic saves keep their format', () => {
  const state = E.newChallenge('neon-master');
  for (const bad of [
    { ...state, version: 2 }, { ...state, challenge: null },
    { ...state, challenge: { ...state.challenge, id: 'missing' } },
    { ...state, challenge: { ...state.challenge, allClears: -1 } },
    { ...state, challenge: { ...state.challenge, dealIndex: 100 } },
    { ...state, challenge: { ...state.challenge, maxBurst: 3 } },
    { ...state, moves: 9 }, { ...state, cutsLeft: 3 }
  ]) assert.equal(E.restore(bad), null);
  assert.equal(E.newChallenge('missing'), null);
  const classic = E.newGame(); assert.equal(classic.version, 2);
  assert.equal(E.challengeStatus(classic), null); assert.deepEqual(E.restore(classic), classic);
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
