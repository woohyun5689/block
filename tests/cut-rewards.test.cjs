const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const dot = { shape: 'dot', color: 1 };
const fixture = () => ({ ...E.newGame(() => 0), tray: [dot, dot, { shape: 'square', color: 2 }] });
const reload = state => E.restore(JSON.parse(JSON.stringify(state)));
const checkerboard = () => Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));

function classic(score, earned, points, cutsLeft) {
  return { ...fixture(), score, cutsLeft, cutProgress: { earned, points } };
}

function legacy(version, score, cutsLeft) {
  const state = { ...fixture(), version, score, cutsLeft };
  delete state.cutProgress;
  if (version === 1) delete state.cutsLeft;
  return state;
}

test('classic awards cuts at round totals of 1,000, 3,000, 5,000, 7,000 and every 2,000 thereafter', () => {
  for (const [target, count, price] of [[1000, 0, 1000], [3000, 1, 2000], [5000, 2, 2000], [7000, 3, 2000], [9000, 4, 2000], [99000, 49, 2000]]) {
    const state = classic(target - 20, count, price - 20, 3 + count);
    const below = E.place(state, 0, 0, 0);
    assert.equal(below.cutsEarned, 0);
    assert.equal(E.pointsToNextCut(below.state.cutProgress), 10);
    const reward = E.place(below.state, 1, 2, 2);
    assert.equal(reward.state.score, target); assert.equal(reward.cutsEarned, 1);
    assert.equal(reward.state.cutsLeft, 4 + count);
    assert.deepEqual(reward.state.cutProgress, { earned: count + 1, points: 0 });
    assert.equal(E.pointsToNextCut(reward.state.cutProgress), 2000);
    assert.deepEqual(reload(reward.state), reward.state);
  }
});

test('a combo can award multiple cuts in one placement and keep the surplus for the following cut', () => {
  const state = classic(990, 0, 990, 0);
  state.tray[0] = { shape: 'bigSquare', color: 1 };
  state.combo = state.maxCombo = 1;
  for (let i = 0; i < 3; i++) {
    for (let j = 3; j < 8; j++) { state.board[i][j] = 2; state.board[j][i] = 3; }
  }
  state.board[7][7] = 4;
  const original = JSON.stringify(state), result = E.place(state, 0, 0, 0);
  assert.equal(result.gained, 7290); assert.equal(result.state.score, 8280);
  assert.equal(result.cutsEarned, 4); assert.equal(result.state.cutsLeft, 4);
  assert.deepEqual(result.state.cutProgress, { earned: 4, points: 1280 });
  assert.equal(E.pointsToNextCut(result.state.cutProgress), 720);
  assert.equal(JSON.stringify(state), original); assert.deepEqual(reload(result.state), result.state);
});

test('the all-clear bonus counts toward a cut and invalid placements cannot advance progress', () => {
  const state = classic(590, 0, 590, 3);
  state.board[0] = [0, 1, 1, 1, 1, 1, 1, 1];
  assert.equal(E.place(state, 0, 0, 1), null);
  assert.equal(state.cutProgress.points, 590);
  const result = E.place(state, 0, 0, 0);
  assert.equal(result.allClear, true); assert.equal(result.state.score, 1000);
  assert.equal(result.cutsEarned, 1); assert.equal(result.state.cutsLeft, 4);
});

test('a blocked board survives only if the placement actually fills its current reward meter', () => {
  for (const points of [990, 1990]) {
    const state = classic(1000 + points, 1, points, 0);
    state.board = checkerboard(); state.tray = [dot, { shape: 'h2', color: 2 }];
    const result = E.place(state, 0, 0, 0);
    assert.equal(E.hasMoves(result.state.board, result.state.tray), false);
    if (points === 990) {
      assert.equal(result.state.score, 2000); assert.equal(result.cutsEarned, 0);
      assert.equal(result.state.over, true); assert.equal(reload(result.state).over, true);
    } else {
      assert.equal(result.cutsEarned, 1); assert.equal(result.state.over, false);
      const rescued = E.cut(result.state, 1, 'vertical', 1);
      assert.ok(E.hasMoves(rescued.state.board, rescued.state.tray));
      assert.deepEqual(rescued.state.cutProgress, result.state.cutProgress);
    }
  }
});

test('new games reset both the reward price and partial points, while resuming keeps the same round', () => {
  const current = classic(2600, 1, 1600, 0);
  assert.equal(E.pointsToNextCut(reload(current).cutProgress), 400);
  const ended = { ...current, board: checkerboard(), tray: [{ shape: 'h2', color: 1 }], over: true };
  for (const previous of [current, ended]) {
    const fresh = E.newGame(() => 0, reload(previous));
    assert.equal(fresh.score, 0); assert.equal(fresh.cutsLeft, 3);
    assert.deepEqual(fresh.cutProgress, { earned: 0, points: 0 });
    assert.equal(E.pointsToNextCut(fresh.cutProgress), 1000);
    const move = E.place(fresh, 0, 0, 0);
    assert.equal(move.cutsEarned, 0); assert.equal(E.pointsToNextCut(move.state.cutProgress), 990);
    assert.deepEqual(reload(move.state), move.state);
  }
});

test('v6 saves remove previous rounds from the price and partial points without replaying awards', () => {
  for (const [score, oldProgress, bank, expectedProgress, expectedBank] of [
    [0, { earned: 1, points: 3600, earnedAtStart: 1 }, 3, { earned: 0, points: 0 }, 3],
    [60, { earned: 0, points: 960, earnedAtStart: 0 }, 3, { earned: 0, points: 60 }, 3],
    [1100, { earned: 4, points: 4300, earnedAtStart: 4 }, 2, { earned: 1, points: 100 }, 3],
    [10, { earned: 2, points: 0, earnedAtStart: 1 }, 4, { earned: 0, points: 10 }, 4],
    [4690, { earned: 1, points: 3690, earnedAtStart: 0 }, 2, { earned: 2, points: 1690 }, 3],
    [24990, { earned: 24, points: 990, earnedAtStart: 0 }, 21, { earned: 12, points: 1990 }, 21]
  ]) {
    const old = { ...fixture(), version: 6, score, cutProgress: oldProgress, cutsLeft: bank };
    const next = reload(old);
    assert.equal(next.version, 9); assert.equal(next.cutsLeft, expectedBank);
    assert.deepEqual(next.cutProgress, expectedProgress); assert.deepEqual(reload(next), next);
    assert.deepEqual(next.board, old.board); assert.deepEqual(next.tray, old.tray);
  }
});

test('v7 and v8 rounds switch to absolute score milestones once and preserve their board and rewards', () => {
  for (const [version, score, paid, partial, earned, points] of [
    [7, 2990, 1, 1990, 1, 1990],
    [7, 3000, 1, 2000, 2, 0],
    [7, 4000, 1, 3000, 2, 1000],
    [7, 6350, 2, 1350, 3, 1350],
    [7, 9000, 2, 4000, 5, 0],
    [7, 145000, 10, 0, 73, 0],
    [7, 6350, 6, 350, 3, 1350], // Six cuts paid under an earlier rate.
    [8, 6990, 2, 2990, 3, 1990],
    [8, 7000, 2, 3000, 4, 0]
  ]) {
    const old = { ...classic(score, paid, partial, 1), version, rewardedCutUsed: true, adRoundId: 'in-progress' };
    old.board[5][6] = 2;
    old.tray = E.splitPiece({ shape: 'h5', color: 1 }, 'vertical', 2);
    const upgraded = reload(old);
    const expected = { ...old, version: 9, cutsLeft: 1 + Math.max(0, earned - paid), cutProgress: { earned, points } };
    if (paid > earned) expected.legacyExtraCuts = paid - earned;
    assert.deepEqual(upgraded, expected);
    assert.deepEqual(reload(upgraded), upgraded);
  }
});

test('a newly earned v7 cut is usable on a previously blocked board', () => {
  const old = { ...classic(3000, 1, 2000, 0), version: 7, board: checkerboard(), tray: [{ shape: 'h2', color: 1 }], over: true };
  const resumed = reload(old);
  assert.equal(resumed.cutsLeft, 1); assert.equal(resumed.over, false);
  assert.deepEqual(resumed.cutProgress, { earned: 2, points: 0 });
  assert.ok(E.cut(resumed, 0, 'vertical', 1));
});

test('spending a cut or accepting a rewarded ad does not change the score reward price', () => {
  const state = classic(2990, 1, 1990, 0);
  const ad = E.rewardCut(state);
  const spent = E.cut(ad, 2, 'vertical', 1).state;
  assert.equal(spent.cutsLeft, 0); assert.deepEqual(spent.cutProgress, state.cutProgress);
  const restored = reload(spent);
  assert.equal(E.rewardCut(restored), null);
  const result = E.place(restored, 0, 0, 0);
  assert.equal(result.cutsEarned, 1); assert.equal(result.state.cutsLeft, 1);
});

test('challenge points never advance classic score-cut progress', () => {
  const state = E.newChallenge('cut-and-fit'); state.score = 990;
  const [action, ...args] = require('./fixtures/challenge-solutions.json')['cut-and-fit'][0];
  const result = E[action](state, ...args);
  assert.ok(result.state.score >= 1000); assert.equal(result.cutsEarned, 0);
  assert.equal(result.state.cutsLeft, 1); assert.equal(result.state.version, 3);
  assert.equal(result.state.cutProgress, undefined); assert.deepEqual(reload(result.state), result.state);
});

test('legacy games without score rewards credit their saved points once and retain spent cuts', () => {
  for (const version of [1, 2]) {
    const old = legacy(version, 2500, 1); old.moves = 30; old.board[3][4] = 5;
    const original = JSON.stringify(old), next = reload(old);
    assert.equal(next.version, 9); assert.equal(next.cutsLeft, version === 1 ? 4 : 2);
    assert.deepEqual(next.cutProgress, { earned: 1, points: 1500 });
    assert.equal(next.score, old.score); assert.equal(next.moves, old.moves);
    assert.deepEqual(next.board, old.board); assert.deepEqual(next.tray, old.tray);
    assert.deepEqual(reload(next), next); assert.equal(JSON.stringify(old), original);
  }
});

test('v4 receives missing milestones based on its round score and preserves spent cuts', () => {
  for (const [score, earned, points] of [[999, 0, 999], [5000, 3, 0], [9999, 5, 999], [10000, 5, 1000],
    [12999, 6, 1999], [13000, 7, 0], [14000, 7, 1000], [20000, 10, 1000], [35000, 18, 0], [100000, 50, 1000]]) {
    const old = legacy(4, score, 1 + Math.floor(score / 10000)); // Two cuts already spent.
    const next = reload(old);
    assert.equal(next.version, 9); assert.equal(next.cutsLeft, 1 + earned);
    assert.deepEqual(next.cutProgress, { earned, points });
    assert.deepEqual(reload(next), next);
  }
});

test('previously earned surplus cuts do not delay the next score milestone or duplicate ad rewards', () => {
  const old = legacy(5, 4990, 6); old.rewardedCutUsed = true; old.adRoundId = 'old-round';
  const next = reload(old);
  assert.deepEqual(next.cutProgress, { earned: 2, points: 1990 });
  assert.equal(next.legacyExtraCuts, 2);
  assert.equal(next.cutsLeft, 6); assert.equal(E.pointsToNextCut(next.cutProgress), 10);
  assert.deepEqual(reload(next), next);
  const result = E.place(next, 0, 0, 0);
  assert.equal(result.state.score, 5000); assert.equal(result.cutsEarned, 1);
  assert.equal(result.state.cutsLeft, 7); assert.deepEqual(reload(result.state), result.state);
  assert.equal(result.state.rewardedCutUsed, true); assert.equal(result.state.adRoundId, 'old-round');
  const fresh = E.newGame(() => 0, result.state);
  assert.equal(E.pointsToNextCut(fresh.cutProgress), 1000);
});

test('banked v5 cuts still allow all 27 tray cells to become saved, playable fragments', () => {
  const old = legacy(5, 24000, 27);
  old.tray = Array.from({ length: 3 }, () => ({ shape: 'bigSquare', color: 2 }));
  let state = reload(old);
  for (let i = 0; i < 24; i++) {
    const slot = state.tray.findIndex(piece => E.cutOptions(piece).length);
    const seam = E.cutOptions(state.tray[slot])[0];
    state = E.cut(state, slot, seam.axis, seam.at).state;
    assert.ok(E.validState(state));
  }
  assert.equal(state.tray.length, 27); assert.equal(state.cutsLeft, 3);
  assert.ok(state.tray.every(piece => E.getShape(piece).cells.length === 1));
  assert.deepEqual(reload(state), state);
});

test('save validation enforces the current round budget and rejects invalid progress', () => {
  const state = classic(1000, 1, 0, 4);
  assert.ok(E.validState(state));
  const fresh = E.newGame(() => 0, state);
  for (const bad of [
    { ...state, cutsLeft: 5 }, { ...fresh, cutsLeft: 4 },
    { ...state, cutProgress: null },
    { ...state, cutProgress: { earned: -1, points: 0 } },
    { ...state, cutProgress: { earned: 1, points: -1 } },
    { ...state, cutProgress: { earned: 1, points: 2000 } },
    { ...state, cutProgress: { earned: 1, points: 1 } },
    { ...state, version: 7, cutProgress: { earned: 1, points: 4000 } },
    { ...state, version: 8, cutProgress: { earned: 1, points: 3000 } },
    { ...state, legacyExtraCuts: -1 }, { ...state, legacyExtraCuts: 2 }, { ...fresh, legacyExtraCuts: 1 },
    { ...state, version: 6, cutProgress: { earned: 1, points: 0, earnedAtStart: 2 } },
    { ...state, cutProgress: { earned: 1.5, points: 0 } },
    { ...fresh, cutProgress: { earned: 2, points: 0 } },
    legacy(2, 1000, 4), legacy(4, 9990, 4), legacy(5, 1000, 5)
  ]) assert.equal(reload(bad), null);
});

test('an older blocked game can resume if its uncredited points earn a usable cut', () => {
  const old = legacy(4, 1500, 0);
  old.over = true; old.board = checkerboard(); old.tray = [{ shape: 'h2', color: 1 }];
  const resumed = reload(old);
  assert.equal(resumed.cutsLeft, 1); assert.equal(resumed.over, false);
  assert.deepEqual(resumed.cutProgress, { earned: 1, points: 500 });
  assert.ok(E.cut(resumed, 0, 'vertical', 1));
});
