(function (root, factory) {
  const engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  else root.BlockEngine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 8;
  const patterns = [
    ['dot', ['1']], ['h2', ['11']], ['v2', ['1', '1']],
    ['h3', ['111']], ['v3', ['1', '1', '1']],
    ['h4', ['1111']], ['v4', ['1', '1', '1', '1']],
    ['h5', ['11111']], ['v5', ['1', '1', '1', '1', '1']],
    ['square', ['11', '11']], ['bigSquare', ['111', '111', '111']],
    ['wide', ['111', '111']], ['tall', ['11', '11', '11']],
    ['corner1', ['10', '11']], ['corner2', ['01', '11']],
    ['corner3', ['11', '10']], ['corner4', ['11', '01']],
    ['l1', ['10', '10', '11']], ['l2', ['01', '01', '11']],
    ['l3', ['111', '100']], ['l4', ['111', '001']],
    ['l5', ['11', '01', '01']], ['l6', ['11', '10', '10']],
    ['l7', ['100', '111']], ['l8', ['001', '111']],
    ['t1', ['111', '010']], ['t2', ['010', '111']],
    ['t3', ['10', '11', '10']], ['t4', ['01', '11', '01']],
    ['s1', ['011', '110']], ['s2', ['110', '011']],
    ['s3', ['10', '11', '01']], ['s4', ['01', '11', '10']],
    ['bigL1', ['100', '100', '111']], ['bigL2', ['001', '001', '111']],
    ['bigL3', ['111', '100', '100']], ['bigL4', ['111', '001', '001']]
  ];
  const SHAPES = patterns.map(([id, rows]) => ({
    id, rows: rows.length, cols: rows[0].length,
    cells: rows.flatMap((row, r) => [...row].flatMap((v, c) => v === '1' ? [[r, c]] : []))
  }));
  const shapeMap = new Map(SHAPES.map(shape => [shape.id, shape]));
  const emptyBoard = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  const getShape = piece => piece && shapeMap.get(piece.shape);
  const copy = value => JSON.parse(JSON.stringify(value));
  function deal(random = Math.random) {
    return Array.from({ length: 3 }, () => ({
      shape: SHAPES[Math.min(SHAPES.length - 1, Math.floor(random() * SHAPES.length))].id,
      color: 1 + Math.min(5, Math.floor(random() * 6))
    }));
  }
  function canPlace(board, piece, row, col) {
    const shape = getShape(piece);
    return !!shape && Number.isInteger(row) && Number.isInteger(col) && shape.cells.every(([r, c]) =>
      r + row >= 0 && r + row < SIZE && c + col >= 0 && c + col < SIZE && board[r + row][c + col] === 0);
  }
  function placements(board, piece) {
    const shape = getShape(piece), result = [];
    if (!shape) return result;
    for (let r = 0; r <= SIZE - shape.rows; r++) {
      for (let c = 0; c <= SIZE - shape.cols; c++) {
        if (canPlace(board, piece, r, c)) result.push([r, c]);
      }
    }
    return result;
  }
  const hasMoves = (board, tray) => tray.some(piece => piece && placements(board, piece).length > 0);
  function fullLines(board) {
    const rows = [], cols = [];
    for (let i = 0; i < SIZE; i++) {
      if (board[i].every(Boolean)) rows.push(i);
      if (board.every(row => row[i] !== 0)) cols.push(i);
    }
    const cells = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (rows.includes(r) || cols.includes(c)) cells.push([r, c]);
    }
    return { rows, cols, cells, count: rows.length + cols.length };
  }
  function preview(board, piece, row, col) {
    if (!canPlace(board, piece, row, col)) return null;
    const next = board.map(r => [...r]);
    getShape(piece).cells.forEach(([r, c]) => { next[r + row][c + col] = piece.color; });
    return fullLines(next);
  }
  function newGame(random = Math.random) {
    return { version: 1, board: emptyBoard(), tray: deal(random), score: 0, lines: 0,
      moves: 0, combo: 0, misses: 0, maxCombo: 0, over: false };
  }
  function place(state, slot, row, col, random = Math.random) {
    const piece = state.tray[slot];
    if (state.over || !piece || !canPlace(state.board, piece, row, col)) return null;
    const next = copy(state), shape = getShape(piece);
    const placed = shape.cells.map(([r, c]) => [r + row, c + col]);
    placed.forEach(([r, c]) => { next.board[r][c] = piece.color; });
    const cleared = fullLines(next.board);
    cleared.cells.forEach(([r, c]) => { next.board[r][c] = 0; });
    next.moves++;
    if (cleared.count) {
      next.combo++;
      next.misses = 0;
      next.maxCombo = Math.max(next.maxCombo, next.combo);
    } else {
      next.misses++;
      if (next.misses >= 3) { next.combo = 0; next.misses = 3; }
    }
    const allClear = cleared.count > 0 && next.board.every(r => r.every(v => v === 0));
    const gained = shape.cells.length * 10 + 100 * cleared.count ** 2 * next.combo + (allClear ? 300 : 0);
    next.score += gained;
    next.lines += cleared.count;
    next.tray[slot] = null;
    const newTray = next.tray.every(p => p === null);
    if (newTray) next.tray = deal(random);
    next.over = !hasMoves(next.board, next.tray);
    return { state: next, gained, cleared, placed, color: piece.color, allClear, newTray };
  }
  function validState(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.board) || value.board.length !== SIZE) return false;
    if (!value.board.every(row => Array.isArray(row) && row.length === SIZE && row.every(v => Number.isInteger(v) && v >= 0 && v <= 6))) return false;
    if (!Array.isArray(value.tray) || value.tray.length !== 3 || value.tray.every(p => p === null)) return false;
    if (!value.tray.every(p => p === null || (p && shapeMap.has(p.shape) && Number.isInteger(p.color) && p.color >= 1 && p.color <= 6))) return false;
    if (!['score', 'lines', 'moves', 'combo', 'misses', 'maxCombo'].every(k => Number.isSafeInteger(value[k]) && value[k] >= 0)) return false;
    return typeof value.over === 'boolean' && value.misses <= 3 && value.combo <= value.maxCombo && fullLines(value.board).count === 0;
  }
  return { SIZE, SHAPES, emptyBoard, getShape, deal, canPlace, placements, hasMoves, fullLines, preview, newGame, place, validState };
});
