(function (root, factory) {
  const engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  else root.BlockEngine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 8;
  const CUTS_PER_GAME = 3;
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
  function getShape(piece) {
    if (!piece) return undefined;
    if (piece.shape !== 'custom') return shapeMap.get(piece.shape);
    const cells = piece.cells;
    if (!Array.isArray(cells) || cells.length < 1 || cells.length > 9 || !cells.every(p =>
      Array.isArray(p) && p.length === 2 && p.every(v => Number.isInteger(v) && v >= 0 && v < 5))) return undefined;
    if (new Set(cells.map(p => p.join(','))).size !== cells.length ||
      Math.min(...cells.map(p => p[0])) !== 0 || Math.min(...cells.map(p => p[1])) !== 0 || components(cells).length !== 1) return undefined;
    return { id: 'custom', cells, rows: Math.max(...cells.map(p => p[0])) + 1, cols: Math.max(...cells.map(p => p[1])) + 1 };
  }
  const copy = value => JSON.parse(JSON.stringify(value));
  function components(cells) {
    const remaining = new Map(cells.map(([r, c]) => [`${r},${c}`, [r, c]])), groups = [];
    while (remaining.size) {
      const first = remaining.values().next().value, queue = [first], group = [];
      remaining.delete(first.join(','));
      for (let i = 0; i < queue.length; i++) {
        const [r, c] = queue[i]; group.push([r, c]);
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const key = `${r + dr},${c + dc}`;
          if (remaining.has(key)) { queue.push(remaining.get(key)); remaining.delete(key); }
        }
      }
      groups.push(group);
    }
    return groups;
  }
  function fragment(cells, color) {
    const minR = Math.min(...cells.map(p => p[0])), minC = Math.min(...cells.map(p => p[1]));
    return { shape: 'custom', color, cells: cells.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]) };
  }
  function splitPiece(piece, row, col) {
    const shape = getShape(piece);
    if (!shape || shape.cells.length <= 1 || !shape.cells.some(([r, c]) => r === row && c === col)) return null;
    const rest = shape.cells.filter(([r, c]) => r !== row || c !== col);
    const parts = components(rest).sort((a, b) => b.length - a.length);
    // The cut-out cell is preserved as a separate piece: cutting never destroys tiles.
    return [...parts.map(cells => fragment(cells, piece.color)), fragment([[row, col]], piece.color)];
  }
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
  function canCut(state) {
    return state.cutsLeft > 0 && state.tray.some(piece => (getShape(piece)?.cells.length || 0) > 1);
  }
  function canContinue(state) {
    return hasMoves(state.board, state.tray) || (canCut(state) && state.board.some(row => row.includes(0)));
  }
  function cut(state, slot, row, col) {
    if (state.over || !canCut(state)) return null;
    const pieces = splitPiece(state.tray[slot], row, col);
    if (!pieces) return null;
    const next = copy(state);
    next.tray = next.tray.flatMap((piece, i) => i === slot ? pieces : piece ? [piece] : []);
    next.cutsLeft--;
    next.over = !canContinue(next);
    return { state: next, pieces };
  }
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
    return { version: 2, board: emptyBoard(), tray: deal(random), score: 0, lines: 0,
      moves: 0, combo: 0, misses: 0, maxCombo: 0, cutsLeft: CUTS_PER_GAME, over: false };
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
    next.over = !canContinue(next);
    return { state: next, gained, cleared, placed, color: piece.color, allClear, newTray };
  }
  function validState(value) {
    if (!value || ![1, 2].includes(value.version) || !Array.isArray(value.board) || value.board.length !== SIZE) return false;
    if (!value.board.every(row => Array.isArray(row) && row.length === SIZE && row.every(v => Number.isInteger(v) && v >= 0 && v <= 6))) return false;
    if (!Array.isArray(value.tray) || value.tray.length < 1 || value.tray.length > 15 || value.tray.every(p => p === null)) return false;
    if (value.version === 1 && value.tray.length !== 3) return false;
    if (!value.tray.every(p => p === null || (getShape(p) && Number.isInteger(p.color) && p.color >= 1 && p.color <= 6))) return false;
    if (value.tray.reduce((sum, piece) => sum + (getShape(piece)?.cells.length || 0), 0) > 27) return false;
    if (value.version === 2 && (!Number.isInteger(value.cutsLeft) || value.cutsLeft < 0 || value.cutsLeft > CUTS_PER_GAME)) return false;
    if (!['score', 'lines', 'moves', 'combo', 'misses', 'maxCombo'].every(k => Number.isSafeInteger(value[k]) && value[k] >= 0)) return false;
    return typeof value.over === 'boolean' && value.misses <= 3 && value.combo <= value.maxCombo && fullLines(value.board).count === 0;
  }
  function restore(value) {
    if (!validState(value)) return null;
    const next = copy(value);
    if (next.version === 1) { next.version = 2; next.cutsLeft = CUTS_PER_GAME; }
    next.over = !canContinue(next);
    return next;
  }
  return { SIZE, CUTS_PER_GAME, SHAPES, emptyBoard, getShape, deal, canPlace, placements, hasMoves,
    canContinue, canCut, splitPiece, cut, fullLines, preview, newGame, place, validState, restore };
});
