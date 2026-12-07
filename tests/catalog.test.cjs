const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const solutions = { ...require('./fixtures/challenge-solutions.json'), ...require('./fixtures/easy-solutions.json') };

test('each difficulty has 200 distinct puzzles and its own ten chapters', () => {
  assert.equal(E.CHALLENGES.length, 400);
  assert.equal(new Set(E.CHALLENGES.map(stage => stage.id)).size, 400);
  assert.equal(new Set(E.CHALLENGES.map(stage => stage.rows.join('/'))).size, 400);
  assert.equal(E.CHAPTER_SIZE, 20);
  assert.equal(Object.keys(solutions).length, 400);
  for (const [level, track] of Object.entries(E.CHALLENGE_TRACKS)) {
    assert.equal(track.chapters.length, 10); assert.equal(track.stages.length, 200);
    for (const chapter of track.chapters) {
      const stages = track.stages.filter(stage => stage.chapter === chapter.id);
      assert.equal(stages.length, 20); assert.ok(stages.every(stage => stage.difficulty === level));
      assert.equal(stages[0].number, chapter.start); assert.equal(stages.at(-1).number, chapter.end);
    }
  }
  const original = E.CHALLENGE_TRACKS.original.stages;
  for (const [index, chapter] of E.CHAPTERS.entries()) {
    const stages = original.filter(stage => stage.chapter === chapter.id);
    if (index > 0) {
      const previous = original.filter(stage => stage.chapter === chapter.id - 1);
      assert.ok(stages.reduce((n, s) => n + s.par, 0) > previous.reduce((n, s) => n + s.par, 0), 'reference solutions grow longer by chapter');
    }
  }
  assert.equal(original.at(-1).id, 'stage-200');
  assert.equal(E.CHALLENGE_TRACKS.easy.stages.at(-1).id, 'easy-200');
  assert.deepEqual(E.CHALLENGES.slice(0, 6).map(stage => stage.id), ['first-light', 'double-line', 'cut-and-fit', 'combo-relay', 'all-clear', 'neon-master']);
});

test('all added puzzles win with three stars through real placements and cuts', () => {
  const coverage = { cuts: new Set(), goals: new Set(), shapes: new Set(), trays: 0 };
  for (const stage of E.CHALLENGES) {
    let state = E.newChallenge(stage.id);
    assert.ok(E.validState(state), stage.id); assert.equal(state.over, false, stage.id);
    assert.deepEqual(state, E.newChallenge(stage.id));
    stage.goals.forEach(goal => coverage.goals.add(goal.metric));
    stage.deck.forEach(id => coverage.shapes.add(id));
    const actions = solutions[stage.id];
    assert.ok(actions?.length, `solution exists: ${stage.id}`);
    for (const [i, [action, slot, a, b]] of actions.entries()) {
      assert.equal(state.over, false, `${stage.id}: premature ending at action ${i}`);
      const before = JSON.stringify(state), result = E[action](state, slot, a, b);
      assert.ok(result, `${stage.id}: ${action} ${slot}, ${a}, ${b}`);
      assert.equal(JSON.stringify(state), before, 'source state is not mutated');
      if (action === 'cut') { coverage.cuts.add(a); assert.equal(result.state.moves, state.moves); }
      if (result.newTray) coverage.trays++;
      state = result.state;
      assert.ok(E.validState(state), `${stage.id}: action ${i} saves correctly`);
      state = E.restore(JSON.parse(JSON.stringify(state)));
      assert.deepEqual(state, result.state, `${stage.id}: resume preserves next tray and cut fragments`);
    }
    const result = E.challengeStatus(state);
    assert.equal(result.status, 'won', stage.id); assert.equal(result.stars, 3, stage.id);
    assert.equal(state.moves, stage.par, stage.id);
    assert.ok(state.cutsLeft >= 0); assert.ok(state.moves <= stage.moves);
    assert.equal(E.place(state, 0, 0, 0), null); assert.equal(E.cut(state, 0, 'vertical', 1), null);
  }
  assert.deepEqual([...coverage.cuts].sort(), ['horizontal', 'vertical']);
  assert.ok(coverage.shapes.size >= 25, 'catalog uses a broad set of shapes');
  assert.equal(coverage.goals.size, 5); assert.ok(coverage.trays >= 100);
});

test('old six-stage progress unlocks stage 7 and chapter boundaries advance one stage', () => {
  const progress = {};
  assert.equal(E.unlockedChallenge(progress), 0);
  for (let i = 0; i < 200; i++) {
    progress[E.CHALLENGES[i].id] = { stars: 3, moves: E.CHALLENGES[i].par, score: 1000 };
    assert.equal(E.unlockedChallenge(progress), Math.min(i + 1, 199));
    if (i === 5) assert.equal(E.CHALLENGES[E.unlockedChallenge(progress)].id, 'stage-007');
    if (i === 19) assert.equal(E.CHALLENGES[E.unlockedChallenge(progress)].chapter, 2);
  }
  delete progress['first-light']; assert.equal(E.unlockedChallenge(progress), 0, 'a later record cannot skip a locked predecessor');
  progress['first-light'] = { stars: 0 }; assert.equal(E.unlockedChallenge(progress), 0);
});

test('late-stage saves enforce their individual move and cut budgets', () => {
  const stage = E.CHALLENGE_TRACKS.original.stages.at(-1), state = E.newChallenge(stage.id);
  assert.equal(state.cutsLeft, 2);
  const nearEnd = { ...state, moves: stage.moves - 1 };
  const pieceSlot = nearEnd.tray.findIndex(piece => E.placements(nearEnd.board, piece).length > 0);
  const [row, col] = E.placements(nearEnd.board, nearEnd.tray[pieceSlot])[0];
  const ended = E.place(nearEnd, pieceSlot, row, col).state;
  assert.equal(ended.over, true); assert.equal(E.challengeStatus(ended).reason, 'moves');
  assert.equal(E.restore({ ...state, moves: stage.moves + 1 }), null);
  assert.equal(E.restore({ ...state, cutsLeft: 4 }), null);
  assert.equal(E.restore({ ...state, challenge: { ...state.challenge, id: 'stage-201' } }), null);
});

test('easy and original unlock independently across every chapter boundary', () => {
  const progress = { 'first-light': { stars: 2 } };
  for (let i = 0; i < 200; i++) {
    assert.equal(E.unlockedChallenge(progress, 'easy'), i);
    assert.equal(E.unlockedChallenge(progress, 'original'), 1);
    progress[E.CHALLENGE_TRACKS.easy.stages[i].id] = { stars: 1 };
  }
  assert.equal(E.unlockedChallenge(progress, 'easy'), 199);
  assert.equal(E.unlockedChallenge(progress), 1);
});
