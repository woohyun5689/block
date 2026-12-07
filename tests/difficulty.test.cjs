const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const solutions = require('./fixtures/challenge-solutions.json');
const evidence = require('./fixtures/challenge-difficulty.json');
const easySolutions = require('./fixtures/easy-solutions.json');
const { compareDifficulty, difficultyProfile, hasOpeningShortcut } = require('../scripts/puzzle-difficulty.cjs');

test('Original increases placement and cutting difficulty at all 199 transitions', () => {
  let crossing = 0, previous;
  for (const stage of E.CHALLENGE_TRACKS.original.stages) {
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
    const profile = difficultyProfile(stage, solutions[stage.id]);
    assert.deepEqual({ setupMoves, dependencies, depth: profile.depth, effort: Number(profile.effort.toFixed(6)) }, evidence[stage.id]);
    if (previous) {
      assert.ok(profile.effort > previous.effort && profile.depth >= previous.depth && profile.moves >= previous.moves, stage.id);
    }
    previous = profile;
    assert.equal(profile.moves, stage.par);
    assert.ok(stage.goals.some(g => g.metric === 'allClears' && g.target === 1));
    assert.equal(stage.revision, stage.number === 1 ? 2 : 3);
    assert.equal(stage.moves - stage.par, stage.number <= 60 ? 3 : 2);
    assert.equal(stage.goals.length, stage.number <= 60 ? 2 : 3);
    if (stage.number <= 60) assert.equal(hasOpeningShortcut(stage, 3), false, stage.id);
    else {
      assert.equal(stage.goals.find(g => g.metric === 'maxCombo').target, Math.ceil(stage.par * .6));
    }
    if (stage.number === 1) assert.equal(profile.depth, 4);
    if (rows && cols) crossing++;
  }
  assert.ok(crossing >= 150, 'most puzzles interleave horizontal and vertical clears');
  assert.equal(previous.moves, 16); assert.equal(previous.depth, 9);
});

function greedyWin(stage) {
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
  return E.challengeStatus(state).status === 'won';
}
test('choosing only the best immediate clear seldom completes either track', () => {
  const original = E.CHALLENGE_TRACKS.original.stages.filter(stage => stage.cuts === 0);
  assert.ok(original.length >= 100);
  assert.ok(original.filter(greedyWin).length <= Math.floor(original.length * .1));
  const easy = E.CHALLENGE_TRACKS.easy.stages;
  assert.ok(easy.filter(greedyWin).length <= Math.floor(easy.length * .25));
});

test('easy stage goals and planning demands grow throughout the campaign', () => {
  const metrics = new Set();
  let previous;
  for (const stage of E.CHALLENGE_TRACKS.easy.stages) {
    const actions = easySolutions[stage.id];
    assert.equal(stage.goals.length, stage.number < 65 ? 1 : 2);
    stage.goals.forEach(g => metrics.add(g.metric));
    assert.ok(actions.length >= 3 && actions.length <= 12);
    assert.equal(stage.moves - actions.length, 2);
    assert.equal(stage.cuts, stage.chapter === 1 ? 0 : 1);
    assert.equal(stage.revision, stage.number === 1 ? 2 : 4);
    if (stage.par <= 6) {
      assert.equal(hasOpeningShortcut(stage, stage.par === 3 ? 2 : 3), false, stage.id);
    } else {
      // A combo advances at most once per placement, including when a cut is used.
      assert.equal(stage.goals.find(g => g.metric === 'maxCombo').target, stage.par - (stage.par === 7 ? 2 : 3));
    }
    const profile = difficultyProfile(stage, actions);
    const original = E.CHALLENGE_TRACKS.original.stages[stage.number - 1];
    assert.ok(evidence[original.id].effort > profile.effort, 'Original offers a harder puzzle at stage ' + stage.number);
    if (previous) {
      assert.ok(profile.moves >= previous.moves, stage.id);
      assert.ok(profile.depth >= previous.depth, stage.id);
      assert.ok(compareDifficulty(previous, profile) < 0, stage.id);
    }
    previous = profile;
    const initial = E.newChallenge(stage.id);
    let state = initial, newSpace = false, clearMoves = 0;
    for (const [action, slot, row, col] of actions) {
      assert.equal(action, 'place');
      if (!E.canPlace(initial.board, state.tray[slot], row, col)) newSpace = true;
      const result = E.place(state, slot, row, col);
      if (state.moves === 0) assert.equal(result.cleared.count, 0, stage.id);
      if (result.cleared.count) clearMoves++;
      state = result.state;
    }
    assert.ok(newSpace && clearMoves >= 2, stage.id);
    assert.equal(E.challengeStatus(state).stars, 3);
  }
  assert.deepEqual([...metrics].sort(), ['allClears', 'lines', 'maxBurst', 'maxCombo']);
  assert.equal(previous.moves, 12); assert.ok(previous.depth >= 7);
});

test('whole-puzzle difficulty and finishing choices agree with the public game engine', () => {
  function visit(state, predicate) {
    const seen = new Set();
    return state.tray.some((piece, slot) => {
      const key = piece && JSON.stringify(E.getShape(piece).cells);
      if (!piece || seen.has(key)) return false;
      seen.add(key);
      return E.placements(state.board, piece).some(([r, c]) => predicate(E.place(state, slot, r, c).state));
    });
  }
  function wins(state, left) {
    if (state.over) return E.challengeStatus(state).status === 'won';
    return left > 0 && visit(state, next => wins(next, left - 1));
  }
  function follows(state, actions) {
    for (const [action, ...args] of actions) {
      if (!state || state.over) break;
      state = E[action](state, ...args)?.state;
    }
    return state && E.challengeStatus(state).status === 'won';
  }
  for (const id of ['easy-001', 'easy-005', 'easy-065', 'easy-200', 'first-light', 'cut-and-fit', 'stage-061', 'stage-200']) {
    const stage = E.CHALLENGES.find(s => s.id === id), actions = solutions[id] || easySolutions[id];
    let state = E.newChallenge(stage.id), legal = 0, winning = 0, effort = 0;
    for (const [i, [action, slot, r, c]] of actions.slice(0, -3).entries()) {
      if (action === 'cut') {
        const options = E.cutOptions(state.tray[slot]);
        const compatible = options.filter(o => follows(E.cut(state, slot, o.axis, o.at).state, actions.slice(i + 1)));
        effort += Math.log2(options.length / compatible.length);
        state = E.cut(state, slot, r, c).state;
        continue;
      }
      const ref = E.place(state, slot, r, c);
      let choices = 0, compatible = 0;
      for (const [y, x] of E.placements(state.board, state.tray[slot])) {
        const variant = E.place(state, slot, y, x);
        if (variant.cleared.count < ref.cleared.count) continue;
        choices++;
        if (follows(variant.state, actions.slice(i + 1))) compatible++;
      }
      effort += Math.log2(choices / compatible);
      state = ref.state;
    }
    assert.ok(actions.slice(-3).every(([action]) => action === 'place'));
    visit(state, next => { legal++; if (wins(next, 2)) winning++; return false; });
    const profile = difficultyProfile(stage, actions);
    assert.deepEqual({ legal, winning }, { legal: profile.legal, winning: profile.winning }, stage.id);
    assert.ok(Math.abs(profile.effort - effort - Math.log2(legal / winning)) < 1e-9, stage.id);
  }
});

test('easy 001 offers two ways to clear the same row but only one leaves the column open', () => {
  const start = E.newChallenge('easy-001');
  for (const p of start.tray) for (const [r, c] of E.placements(start.board, p)) {
    assert.equal(E.preview(start.board, p, r, c).count, 0, 'no immediate clear at the start');
  }
  const cornerFirst = E.place(start, 1, 3, 2).state, tFirst = E.place(start, 2, 2, 2).state;
  const open = E.place(cornerFirst, 2, 2, 3), blocked = E.place(tFirst, 1, 3, 5);
  assert.deepEqual(open.cleared.rows, [3]); assert.deepEqual(blocked.cleared.rows, [3]);
  assert.equal(E.challengeStatus(E.place(open.state, 0, 2, 6).state).stars, 3);
  const bar = blocked.state.tray[0];
  assert.ok(E.placements(blocked.state.board, bar).every(([r, c]) => !E.preview(blocked.state.board, bar, r, c).count));
});
