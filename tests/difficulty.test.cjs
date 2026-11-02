const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const solutions = require('./fixtures/challenge-solutions.json');
const evidence = require('./fixtures/challenge-difficulty.json');

test('every revised puzzle has setup moves and placements unlocked by earlier clears', () => {
  let crossing = 0;
  for (const stage of E.CHALLENGES) {
    const initial = E.newChallenge(stage.id);
    let state = initial, setupMoves = 0, dependencies = 0, rows = 0, cols = 0;
    for (const [action, ...args] of solutions[stage.id]) {
      if (action === 'place') {
        const [slot, row, col] = args;
        if (!E.canPlace(initial.board, state.tray[slot], row, col)) dependencies++;
      }
      const result = E[action](state, ...args);
      if (action === 'place') {
        if (result.cleared.count === 0) setupMoves++;
        rows += result.cleared.rows.length; cols += result.cleared.cols.length;
      }
      state = result.state;
    }
    assert.ok(setupMoves >= 2, `${stage.id}: needs planning before a clear`);
    assert.ok(dependencies >= Math.floor(stage.par / 3), `${stage.id}: later placements must first be unlocked`);
    assert.deepEqual({ setupMoves, dependencies }, evidence[stage.id]);
    assert.ok(stage.goals.some(g => g.metric === 'allClears' && g.target === 1));
    assert.equal(stage.revision, 2);
    assert.ok(stage.moves - stage.par <= 3);
    if (rows && cols) crossing++;
  }
  assert.ok(crossing >= 150, 'most puzzles interleave horizontal and vertical clears');
});

test('an immediate-clear strategy cannot bypass the redesigned no-cut puzzles', () => {
  // This is a fixed one-step baseline, not a proof of optimal difficulty. It
  // catches regressions back to independent holes that can be filled in any order.
  let wins = 0, count = 0;
  for (const stage of E.CHALLENGES.filter(stage => stage.cuts === 0)) {
    count++;
    let state = E.newChallenge(stage.id);
    while (!state.over) {
      let best;
      state.tray.forEach((piece, slot) => E.placements(state.board, piece).forEach(([r, c]) => {
        const result = E.place(state, slot, r, c);
        const rank = result.cleared.count * 100000 + result.gained;
        if (!best || rank > best.rank) best = { result, rank };
      }));
      if (!best) break;
      state = best.result.state;
    }
    if (E.challengeStatus(state).status === 'won') wins++;
  }
  assert.ok(count >= 100);
  assert.ok(wins <= Math.floor(count * .1), `one-step baseline solved ${wins}/${count}`);
});
