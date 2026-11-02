const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const dot = { shape: 'dot', color: 1 };
const square = { shape: 'square', color: 2 };
const fixture = () => ({ ...E.newGame(() => 0), tray: [dot, square, dot] });

test('new game has an empty 8×8 board and 3 valid pieces', () => {
  const s = E.newGame(); assert.equal(s.board.flat().filter(Boolean).length, 0);
  assert.equal(s.tray.length, 3); assert.ok(E.validState(s)); assert.equal(s.over, false);
  assert.equal(E.SHAPES.length, 37);
});
test('placement respects edges, overlaps and occupied shape cells', () => {
  const board = E.emptyBoard(); board[0][0] = 1;
  assert.equal(E.canPlace(board, square, 0, 0), false);
  assert.equal(E.canPlace(board, square, 7, 7), false);
  assert.equal(E.canPlace(board, square, -1, 0), false);
  assert.equal(E.canPlace(board, square, .5, 0), false);
  assert.equal(E.canPlace(board, square, 6, 6), true);
  assert.equal(E.canPlace(board, { shape: 'corner2', color: 2 }, 0, 0), true);
});
test('invalid moves leave state untouched; placed blocks cannot move', () => {
  const s = fixture(), original = JSON.stringify(s);
  assert.equal(E.place(s, 1, 7, 7), null); assert.equal(JSON.stringify(s), original);
  const placed = E.place(s, 0, 0, 0); assert.equal(placed.state.score, 10);
  assert.equal(placed.state.tray[0], null); assert.equal(E.place(placed.state, 0, 1, 1), null);
  assert.equal(JSON.stringify(s), original);
});
test('row and column clear simultaneously, counting their intersection once', () => {
  const s = fixture();
  for (let i = 1; i < 8; i++) { s.board[0][i] = 2; s.board[i][0] = 3; }
  s.board[7][7] = 4;
  const result = E.place(s, 0, 0, 0);
  assert.equal(result.cleared.count, 2); assert.equal(result.cleared.cells.length, 15);
  assert.equal(result.state.board.flat().filter(Boolean).length, 1);
  assert.equal(result.state.board[7][7], 4); assert.equal(result.gained, 410);
  assert.equal(result.state.lines, 2); assert.equal(result.state.combo, 1);
});
test('full board clear receives a 300-point bonus', () => {
  const s = fixture(); for (let i = 0; i < 7; i++) s.board[4][i] = 2;
  const result = E.place(s, 0, 4, 7);
  assert.equal(result.allClear, true); assert.equal(result.gained, 410);
  assert.equal(result.state.board.flat().some(Boolean), false);
});
test('line preview does not mutate the board', () => {
  const s = fixture(); s.board[0] = [0, 1, 1, 1, 1, 1, 1, 1];
  const original = JSON.stringify(s.board);
  assert.equal(E.preview(s.board, dot, 0, 0).count, 1);
  assert.equal(JSON.stringify(s.board), original);
  assert.equal(E.preview(s.board, dot, 0, 1), null);
});
test('combo survives two misses and resets on the third', () => {
  const s = fixture(); s.combo = 3; s.maxCombo = 3; s.tray = [dot, dot, dot];
  let next = E.place(s, 0, 0, 0).state; assert.equal(next.combo, 3);
  next = E.place(next, 1, 1, 1).state; assert.equal(next.combo, 3); assert.equal(next.misses, 2);
  next = E.place(next, 2, 2, 2, () => 0).state; assert.equal(next.combo, 0); assert.equal(next.misses, 3);
  assert.equal(next.maxCombo, 3);
});
test('clearing after two misses extends the combo', () => {
  const s = fixture(); s.combo = 2; s.maxCombo = 2; s.misses = 2;
  s.board[0] = [0, 1, 1, 1, 1, 1, 1, 1]; s.board[7][7] = 2;
  const result = E.place(s, 0, 0, 0);
  assert.equal(result.state.combo, 3); assert.equal(result.state.misses, 0); assert.equal(result.gained, 310);
});
test('new pieces are dealt only after all three are used', () => {
  let s = fixture(); s.tray = [dot, dot, dot];
  let r = E.place(s, 2, 0, 0, () => 0); assert.equal(r.newTray, false);
  r = E.place(r.state, 0, 2, 2, () => 0); assert.equal(r.newTray, false);
  r = E.place(r.state, 1, 4, 4, () => 0); assert.equal(r.newTray, true);
  assert.equal(r.state.tray.filter(Boolean).length, 3);
});
test('a blocked large piece does not end the game if a smaller one fits', () => {
  const board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));
  assert.equal(E.placements(board, square).length, 0);
  assert.equal(E.hasMoves(board, [square, null, dot]), true);
  assert.equal(E.hasMoves(board, [square, null, square]), false);
});
test('game ends when all remaining pieces are blocked', () => {
  const s = fixture(); s.board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));
  s.tray = [dot, square, square];
  const r = E.place(s, 0, 0, 0); assert.equal(r.state.over, true);
  assert.equal(E.place(r.state, 1, 0, 0), null);
});
test('saved state validation rejects corrupted boards and trays', () => {
  const s = fixture(); assert.ok(E.validState(JSON.parse(JSON.stringify(s))));
  for (const bad of [null, {}, { ...s, score: -1 }, { ...s, board: [[0]] }, { ...s, tray: [null, null, null] }, { ...s, tray: [{shape:'unknown',color:1}, dot, dot] }, { ...s, misses: 4 }]) assert.equal(E.validState(bad), false);
});
test('random complete games preserve board, score and terminal-state invariants', () => {
  let seed = 12563;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let totalMoves = 0;
  for (let game = 0; game < 100; game++) {
    let s = E.newGame(random), moves = 0;
    while (!s.over && moves < 1000) {
      const options = s.tray.flatMap((piece, slot) => E.placements(s.board, piece).map(([r, c]) => [slot, r, c]));
      assert.ok(options.length > 0);
      const [slot, row, col] = options[Math.floor(random() * options.length)];
      const result = E.place(s, slot, row, col, random);
      assert.ok(result); assert.ok(result.state.score > s.score); assert.ok(E.validState(result.state));
      assert.equal(result.state.over, !E.hasMoves(result.state.board, result.state.tray));
      s = result.state; moves++; totalMoves++;
    }
    assert.ok(s.over, 'random game reaches a real terminal state');
  }
  assert.ok(totalMoves > 1000);
});
