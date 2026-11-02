const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const dot = { shape: 'dot', color: 1 };
const fixture = () => ({ ...E.newGame(() => 0), tray: [dot, dot, { shape: 'square', color: 2 }] });
const reload = state => E.restore(JSON.parse(JSON.stringify(state)));

test('classic awards a cut exactly at each 1,000-point boundary, without a three-cut cap', () => {
  let state = fixture(); state.score = 980;
  const below = E.place(state, 0, 0, 0);
  assert.equal(below.state.score, 990); assert.equal(below.cutsEarned, 0);
  assert.equal(below.state.cutsLeft, 3);
  const first = E.place(below.state, 1, 2, 2);
  assert.equal(first.state.score, 1000); assert.equal(first.cutsEarned, 1);
  assert.equal(first.state.cutsLeft, 4); assert.ok(E.validState(first.state));
  state = fixture(); state.score = 1990; state.cutsLeft = 4;
  const second = E.place(state, 0, 0, 0);
  assert.equal(second.state.score, 2000); assert.equal(second.cutsEarned, 1);
  assert.equal(second.state.cutsLeft, 5); assert.deepEqual(reload(second.state), second.state);
});

test('one placement awards every milestone it crosses, including combo points', () => {
  const state = fixture(); state.score = 990; state.cutsLeft = 0;
  state.combo = 4; state.maxCombo = 4;
  for (let i = 1; i < 8; i++) { state.board[0][i] = 2; state.board[i][0] = 3; }
  state.board[7][7] = 4;
  const original = JSON.stringify(state), result = E.place(state, 0, 0, 0);
  assert.equal(result.gained, 2010); assert.equal(result.state.score, 3000);
  assert.equal(result.cutsEarned, 3); assert.equal(result.state.cutsLeft, 3);
  assert.equal(JSON.stringify(state), original); assert.deepEqual(reload(result.state), result.state);
});

test('the all-clear bonus also counts toward a cut reward', () => {
  const state = fixture(); state.score = 590;
  state.board[0] = [0, 1, 1, 1, 1, 1, 1, 1];
  const result = E.place(state, 0, 0, 0);
  assert.equal(result.allClear, true); assert.equal(result.state.score, 1000);
  assert.equal(result.cutsEarned, 1); assert.equal(result.state.cutsLeft, 4);
});

test('a newly earned cut can rescue the board before game-over is evaluated', () => {
  const state = fixture(); state.score = 990; state.cutsLeft = 0;
  state.board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));
  state.tray = [dot, { shape: 'h2', color: 2 }];
  const result = E.place(state, 0, 0, 0);
  assert.equal(result.state.score, 1000); assert.equal(result.state.cutsLeft, 1);
  assert.equal(E.hasMoves(result.state.board, result.state.tray), false);
  assert.equal(result.state.over, false);
  const cut = E.cut(result.state, 1, 'vertical', 1);
  assert.equal(cut.state.cutsLeft, 0); assert.equal(cut.state.over, false);
  assert.ok(E.hasMoves(cut.state.board, cut.state.tray));
});

test('spending a reward, reloading, and playing below the next boundary cannot claim it twice', () => {
  const state = fixture(); state.score = 990;
  const earned = E.place(state, 0, 0, 0).state;
  const spent = E.cut(earned, 2, 'vertical', 1).state;
  assert.equal(spent.cutsLeft, 3);
  const restored = reload(reload(spent));
  assert.deepEqual(restored, spent);
  const original = JSON.stringify(restored);
  assert.equal(E.place(restored, 0, 0, 0), null);
  assert.equal(JSON.stringify(restored), original);
  const next = E.place(restored, 0, 3, 3);
  assert.equal(next.state.score, 1010); assert.equal(next.cutsEarned, 0);
  assert.equal(next.state.cutsLeft, 3);
  const fresh = E.newGame();
  assert.equal(fresh.score, 0); assert.equal(fresh.cutsLeft, 3);
});

test('legacy classic saves receive past score rewards once while preserving spent cuts and progress', () => {
  const old = fixture(); old.version = 2; old.score = 2500; old.moves = 30; old.cutsLeft = 1;
  old.board[3][4] = 5;
  const original = JSON.stringify(old), migrated = reload(old);
  assert.equal(migrated.version, 5); assert.equal(migrated.cutsLeft, 3);
  assert.equal(migrated.score, 2500); assert.equal(migrated.moves, 30);
  assert.deepEqual(migrated.board, old.board); assert.deepEqual(migrated.tray, old.tray);
  assert.deepEqual(reload(migrated), migrated); assert.equal(JSON.stringify(old), original);
  old.version = 1; delete old.cutsLeft;
  assert.equal(reload(old).cutsLeft, 5);
});

test('challenge mode never earns score-based cuts and retains its saved cut budget', () => {
  const state = E.newChallenge('cut-and-fit'); state.score = 990;
  const [action, ...args] = require('./fixtures/challenge-solutions.json')['cut-and-fit'][0];
  const result = E[action](state, ...args);
  assert.ok(result.state.score >= 1000); assert.equal(result.cutsEarned, 0);
  assert.equal(result.state.cutsLeft, 1); assert.equal(result.state.version, 3);
  assert.deepEqual(reload(result.state), result.state);
  assert.equal(reload({ ...result.state, cutsLeft: 2 }), null);
});

test('earned cuts allow all 27 tray cells to become saved, playable fragments', () => {
  let state = fixture(); state.score = 24000; state.cutsLeft = 27;
  state.tray = Array.from({ length: 3 }, () => ({ shape: 'bigSquare', color: 2 }));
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

test('save validation rejects cut balances that exceed the earned classic budget', () => {
  const state = fixture();
  for (const bad of [
    { ...state, score: 990, cutsLeft: 4 },
    { ...state, score: 1000, cutsLeft: 5 },
    { ...state, score: 2000, cutsLeft: 6 },
    { ...state, score: 1000, cutsLeft: 3.5 },
    { ...state, version: 2, score: 1000, cutsLeft: 4 },
    { ...state, version: 4, score: 9990, cutsLeft: 4 },
    { ...state, version: 4, score: 10000, cutsLeft: 5 }
  ]) assert.equal(reload(bad), null);
  assert.ok(reload({ ...state, score: 1000, cutsLeft: 4 }));
});

test('10,000-point saves receive only missing 1,000-point rewards, once', () => {
  for (const score of [0, 999, 1000, 1001, 4190, 9999, 10000, 10001, 25000]) {
    const old = fixture(); old.version = 4; old.score = score;
    // Two cuts have already been spent; preserve that cost across migration.
    old.cutsLeft = 1 + Math.floor(score / 10000); old.board[4][3] = 6;
    const before = JSON.stringify(old), migrated = reload(old);
    assert.equal(migrated.version, 5);
    assert.equal(migrated.cutsLeft, 1 + Math.floor(score / 1000), `${score} points`);
    assert.equal(migrated.score, score); assert.deepEqual(migrated.board, old.board);
    assert.deepEqual(migrated.tray, old.tray); assert.deepEqual(reload(reload(migrated)), migrated);
    assert.equal(JSON.stringify(old), before);
  }
});

test('a saved game blocked before 10,000 points resumes with its missing cuts', () => {
  const old = fixture(); old.version = 4; old.score = 1500; old.cutsLeft = 0; old.over = true;
  old.board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));
  old.tray = [{ shape: 'h2', color: 1 }];
  const resumed = reload(old);
  assert.equal(resumed.cutsLeft, 1); assert.equal(resumed.over, false);
  assert.equal(E.hasMoves(resumed.board, resumed.tray), false);
  assert.ok(E.cut(resumed, 0, 'vertical', 1));
});
