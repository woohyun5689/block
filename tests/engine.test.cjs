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
  const s = fixture(); s.cutsLeft = 0; s.board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));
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
    let s = E.newGame(random), moves = 0; s.cutsLeft = 0;
    while (!s.over && moves < 1000) {
      const options = s.tray.flatMap((piece, slot) => E.placements(s.board, piece).map(([r, c]) => [slot, r, c]));
      if (!options.length) {
        const cuts = s.tray.flatMap((piece, slot) => E.cutOptions(piece).map(seam => E.cut(s, slot, seam.axis, seam.at))).filter(Boolean);
        assert.ok(cuts.length > 0, 'earned cuts allow play to continue');
        s = cuts.find(result => !result.state.over)?.state || cuts[0].state;
        assert.ok(E.validState(s));
        continue;
      }
      assert.ok(options.length > 0);
      const [slot, row, col] = options[Math.floor(random() * options.length)];
      const result = E.place(s, slot, row, col, random);
      assert.ok(result); assert.ok(result.state.score > s.score); assert.ok(E.validState(result.state));
      assert.equal(result.state.over, !E.canContinue(result.state));
      s = result.state; moves++; totalMoves++;
    }
    assert.ok(s.over, 'random game reaches a real terminal state');
  }
  assert.ok(totalMoves > 1000);
});

test('the seam after cell 2 splits a five-cell line into exactly 2 + 3', () => {
  const piece = { shape: 'h5', color: 2 }, original = JSON.stringify(piece);
  const parts = E.splitPiece(piece, 'vertical', 2);
  assert.deepEqual(parts.map(p => E.getShape(p).cells.length), [2, 3]);
  assert.deepEqual(parts[0].cells, [[0, 0], [0, 1]]);
  assert.deepEqual(parts[1].cells, [[0, 0], [0, 1], [0, 2]]);
  assert.deepEqual(E.splitPiece(piece, 'vertical', 1).map(p => E.getShape(p).cells.length), [1, 4]);
  assert.ok(parts.every(p => p.color === 2)); assert.equal(JSON.stringify(piece), original);
});
test('a horizontal seam separates a T into its three-cell bar and one-cell stem', () => {
  const parts = E.splitPiece({ shape: 't1', color: 3 }, 'horizontal', 1);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts.map(p => E.getShape(p).cells.length), [3, 1]);
  const board = E.emptyBoard(); parts.forEach((part, i) => {
    assert.ok(E.canPlace(board, part, i * 2, i * 2)); board[i * 2][i * 2] = part.color;
  });
});
test('a square is split along all connections on one seam while keeping every cell', () => {
  const parts = E.splitPiece({ shape: 'bigSquare', color: 1 }, 'vertical', 1);
  assert.deepEqual(parts.map(p => E.getShape(p).cells.length), [3, 6]);
  assert.equal(E.getShape(parts[0]).cols, 1); assert.equal(E.getShape(parts[1]).cols, 2);
  const board = E.emptyBoard(); board[1][1] = 2;
  assert.ok(E.canPlace(board, parts[0], 0, 0));
  const secondCut = E.splitPiece(parts[1], 'horizontal', 1);
  assert.deepEqual(secondCut.map(p => E.getShape(p).cells.length), [2, 4]);
});
test('cutting consumes exactly one charge without points, moves, board or combo changes', () => {
  const s = fixture(); s.tray = [null, { shape: 'h5', color: 5 }, square];
  s.combo = 2; s.maxCombo = 2; s.misses = 1; s.score = 120; s.moves = 5; s.board[7][7] = 4;
  s.cutProgress.points = s.score;
  const before = JSON.stringify(s), result = E.cut(s, 1, 'vertical', 2);
  assert.equal(result.state.cutsLeft, 2); assert.equal(result.state.tray.length, 3);
  for (const key of ['score', 'moves', 'combo', 'misses', 'maxCombo', 'lines']) assert.equal(result.state[key], s[key]);
  assert.deepEqual(result.state.cutProgress, s.cutProgress);
  assert.deepEqual(result.state.board, s.board); assert.equal(JSON.stringify(s), before);
  assert.ok(E.validState(result.state));
});
test('invalid seams, single cells, spent charges and ended games cannot be cut', () => {
  const s = fixture(), before = JSON.stringify(s);
  assert.equal(E.cut(s, 0, 'vertical', 1), null); assert.equal(E.cut(s, 1, 'vertical', 0), null);
  assert.equal(E.cut(s, 1, 'horizontal', 3), null); assert.equal(E.cut(s, 8, 'vertical', 1), null);
  assert.equal(E.splitPiece(square, 'diagonal', 1), null);
  assert.equal(E.splitPiece(square, 'vertical', 1.5), null);
  assert.equal(E.cut({ ...s, cutsLeft: 0 }, 1, 'vertical', 1), null);
  assert.equal(E.cut({ ...s, over: true }, 1, 'vertical', 1), null);
  assert.equal(JSON.stringify(s), before);
});
test('blocked squares remain playable when two successive cuts can make a fitting piece', () => {
  const s = fixture(); s.board = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2));
  s.tray = [square, square, null];
  assert.equal(E.hasMoves(s.board, s.tray), false); assert.equal(E.canContinue(s), true);
  const firstCut = E.cut(s, 0, 'vertical', 1); assert.equal(firstCut.state.over, false);
  assert.equal(E.hasMoves(firstCut.state.board, firstCut.state.tray), false);
  const cut = E.cut(firstCut.state, 0, 'horizontal', 1);
  assert.equal(E.getShape(cut.state.tray[0]).cells.length, 1);
  const placed = E.place(cut.state, 0, 0, 0); assert.ok(placed); assert.equal(placed.gained, 10);
  assert.equal(E.canContinue({ ...s, cutsLeft: 0 }), false);
});
test('a new tray waits for every cut fragment and never replenishes cut charges', () => {
  const s = fixture(); s.tray = [{shape:'h5',color:1}, null, null];
  let next = E.cut(s, 0, 'vertical', 2).state;
  let result = E.place(next, 0, 0, 0, () => 0); assert.equal(result.newTray, false);
  result = E.place(result.state, 1, 2, 0, () => 0); assert.equal(result.newTray, true);
  assert.equal(result.state.tray.length, 3); assert.equal(result.state.cutsLeft, 2);
});
test('custom shapes and charges survive saving; legacy saves migrate without clearing the board', () => {
  const cut = E.cut(fixture(), 1, 'vertical', 1).state;
  assert.deepEqual(E.restore(JSON.parse(JSON.stringify(cut))), cut);
  const old = fixture(); old.version = 1; delete old.cutsLeft; old.board[7][7] = 3; old.score = 990;
  const restored = E.restore(old); assert.equal(restored.version, 9); assert.equal(restored.cutsLeft, 3);
  assert.deepEqual(restored.board, old.board); assert.equal(restored.score, 990);
  for (const bad of [
    { ...cut, cutsLeft: -1 }, { ...cut, cutsLeft: 4 },
    { ...cut, tray: [{shape:'custom',color:1,cells:[[0,0],[0,0]]}] },
    { ...cut, tray: [{shape:'custom',color:1,cells:[[0,0],[2,2]]}] },
    { ...cut, tray: [{shape:'custom',color:1,cells:[[1,1]]}] }
  ]) assert.equal(E.restore(bad), null);
});
test('random cut-mode games preserve cells on cutting and reach a real terminal state', () => {
  let seed = 98712;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const cellCount = s => s.tray.reduce((n, p) => n + (E.getShape(p)?.cells.length || 0), 0);
  for (let game = 0; game < 100; game++) {
    let s = E.newGame(random), actions = 0;
    while (!s.over && actions++ < 1000) {
      const options = s.tray.flatMap((piece, slot) => E.placements(s.board, piece).map(([r, c]) => [slot, r, c]));
      if (E.canCut(s) && (!options.length || random() < .12)) {
        const slots = s.tray.flatMap((p, i) => E.cutOptions(p).length > 0 ? [i] : []);
        const slot = slots[Math.floor(random() * slots.length)], seams = E.cutOptions(s.tray[slot]);
        const seam = seams[Math.floor(random() * seams.length)];
        const result = E.cut(s, slot, seam.axis, seam.at);
        assert.equal(result.pieces.length, 2);
        const next = result.state; assert.equal(cellCount(next), cellCount(s)); s = next;
      } else {
        assert.ok(options.length); const [slot, r, c] = options[Math.floor(random() * options.length)];
        s = E.place(s, slot, r, c, random).state;
      }
      assert.ok(E.validState(s)); assert.equal(s.over, !E.canContinue(s));
    }
    assert.ok(s.over);
  }
});

test('vertical lines split top and bottom while preserving orientation', () => {
  const parts = E.splitPiece({shape:'v5',color:4}, 'horizontal', 2);
  assert.deepEqual(parts.map(p => E.getShape(p).cells.length), [2, 3]);
  assert.deepEqual(parts[1].cells, [[0, 0], [1, 0], [2, 0]]);
  assert.equal(E.splitPiece({shape:'v5',color:4}, 'vertical', 1), null);
});
test('a seam that would produce three disconnected parts is not offered', () => {
  const u = { shape:'custom', color:1, cells:[[0,0],[0,2],[1,0],[1,1],[1,2]] };
  assert.equal(E.splitPiece(u, 'horizontal', 1), null);
  assert.ok(E.cutOptions(u).every(option => option.axis === 'vertical'));
  assert.equal(E.cutOptions(u).length, 2);
});
test('every offered seam on every standard shape preserves every cell in exactly two pieces', () => {
  for (const shape of E.SHAPES) {
    const piece = {shape:shape.id,color:5}, options = E.cutOptions(piece);
    if (shape.cells.length > 1) assert.ok(options.length > 0);
    for (const option of options) {
      assert.equal(option.pieces.length, 2);
      assert.equal(option.pieces.reduce((n, p) => n + E.getShape(p).cells.length, 0), shape.cells.length);
      assert.ok(option.pieces.every(part => part.color === 5 && E.getShape(part)));
    }
  }
});
test('remaining cuts are a real budget and a bad final cut can end the game', () => {
  const s = fixture(); s.board = Array.from({length:8}, (_,r) => Array.from({length:8}, (_,c) => (r+c)%2));
  s.tray = [{shape:'bigSquare',color:1}]; s.cutsLeft = 1;
  assert.equal(E.canContinue(s), false);
  s.cutsLeft = 2; assert.equal(E.canContinue(s), true);
  s.tray = [{shape:'h4',color:1}]; s.cutsLeft = 1;
  assert.equal(E.canContinue(s), true);
  assert.equal(E.cut(s, 0, 'vertical', 1).state.over, false);
  assert.equal(E.cut(s, 0, 'vertical', 2).state.over, true);
});
