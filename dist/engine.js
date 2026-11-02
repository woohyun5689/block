(function (root, factory) {
  const catalog = typeof module === 'object' && module.exports ? require('./challenges.js') : root.BlockChallenges;
  const engine = factory(catalog);
  if (typeof module === 'object' && module.exports) module.exports = engine;
  else root.BlockEngine = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (catalog) {
  'use strict';
  const SIZE = 8;
  const CUTS_PER_GAME = 3;
  const CUT_REWARD_SCORE = 10000;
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
  const INTRO_CHALLENGES = [
    { id: 'first-light', title: '첫 번째 불빛', subtitle: '빈틈을 찾아 두 줄을 밝혀보세요.',
      hint: '가로 블록의 길이와 빈칸의 길이를 맞춰보세요.', moves: 5, par: 2, cuts: 1,
      goals: [{ metric: 'lines', target: 2, label: '줄 지우기' }],
      rows: ['00000000', '00000000', '00000000', '00000000', '00000000', '11111000', '00000000', '11111100'],
      deck: ['h3', 'h2', 'corner1', 'h2', 'h3', 'dot'] },
    { id: 'double-line', title: '더블 라인', subtitle: '한 번의 배치로 두 줄을 지워보세요.',
      hint: '두 줄에 걸친 빈 공간에는 어떤 블록이 맞을까요?', moves: 5, par: 1, cuts: 1,
      goals: [{ metric: 'maxBurst', target: 2, label: '한 번에 지운 줄' }],
      rows: ['00000000', '00000000', '00000000', '00000000', '00000000', '11111100', '11111100', '00000000'],
      deck: ['square', 'v3', 'h4', 'h2', 'h2', 'dot'] },
    { id: 'cut-and-fit', title: '한 번의 컷', subtitle: '하나의 블록, 두 곳의 빈틈.',
      hint: '5칸 막대를 2칸과 3칸으로 잘라보세요. 컷은 배치 횟수를 쓰지 않아요.', moves: 5, par: 2, cuts: 1,
      goals: [{ metric: 'lines', target: 2, label: '줄 지우기' }],
      rows: ['00000000', '00000000', '11111100', '00000000', '00000000', '11111000', '00000000', '00000000'],
      deck: ['h5', 'square', 'v3', 'h2', 'h3', 'dot'] },
    { id: 'combo-relay', title: '콤보 릴레이', subtitle: '네 번의 클리어를 하나의 흐름으로.',
      hint: '세 블록을 모두 놓으면 다음 세트가 나와요. 콤보를 이어가세요.', moves: 8, par: 4, cuts: 1,
      goals: [{ metric: 'maxCombo', target: 4, label: '최고 콤보' }],
      rows: ['00000000', '11111100', '00000000', '11111000', '00000000', '11111100', '00000000', '11111000'],
      deck: ['h2', 'h3', 'h2', 'h3', 'square', 'v3', 'dot', 'h2', 'h3'] },
    { id: 'all-clear', title: '완벽한 정리', subtitle: '모든 불빛을 비우고 보너스를 받으세요.',
      hint: '네모 블록들을 알맞게 놓으면 두 줄씩 지울 수 있어요.', moves: 6, par: 2, cuts: 1,
      goals: [{ metric: 'allClears', target: 1, label: '전체 비우기' }, { metric: 'score', target: 1500, label: '점수' }],
      rows: ['00000000', '00000000', '00000000', '00000000', '11111100', '11111100', '00011111', '00011111'],
      deck: ['square', 'wide', 'h3', 'h2', 'h3', 'dot'] },
    { id: 'neon-master', title: '네온 마스터', subtitle: '컷, 더블 라인, 콤보를 모두 연결하세요.',
      hint: '긴 막대를 먼저 나누고, 네모 블록으로 두 줄을 함께 지워보세요.', moves: 8, par: 4, cuts: 1,
      goals: [{ metric: 'lines', target: 5, label: '줄 지우기' }, { metric: 'maxCombo', target: 4, label: '최고 콤보' }, { metric: 'score', target: 2200, label: '점수' }],
      rows: ['00000000', '11111100', '00000000', '11111000', '00000000', '00111111', '00111111', '11111000'],
      deck: ['h5', 'square', 'h3', 'h2', 'h3', 'dot', 'square', 'v2', 'h3'] }
  ];
  const CHAPTER_SIZE = 20;
  const CHAPTERS = catalog.chapters;
  const CHALLENGES = [...INTRO_CHALLENGES, ...catalog.stages].map((stage, index) => ({
    ...stage, number: index + 1, chapter: Math.floor(index / CHAPTER_SIZE) + 1
  }));
  const challengeMap = new Map(CHALLENGES.map(stage => [stage.id, stage]));
  function unlockedChallenge(progress = {}) {
    let index = 0;
    while (index < CHALLENGES.length - 1 && Number.isInteger(progress[CHALLENGES[index].id]?.stars) &&
      progress[CHALLENGES[index].id].stars >= 1 && progress[CHALLENGES[index].id].stars <= 3) index++;
    return index;
  }
  function challengeDeal(stage, index) {
    return Array.from({ length: 3 }, (_, i) => ({
      shape: stage.deck[(index * 3 + i) % stage.deck.length], color: 1 + (index * 3 + i) % 6
    }));
  }
  function newChallenge(id) {
    const stage = challengeMap.get(id);
    if (!stage) return null;
    return { ...newGame(() => 0), version: 3,
      board: stage.rows.map((row, r) => [...row].map((v, c) => v === '1' ? 1 + (r + c) % 6 : 0)),
      tray: challengeDeal(stage, 0), cutsLeft: stage.cuts,
      challenge: { id, dealIndex: 1, maxBurst: 0, allClears: 0 } };
  }
  function challengeStatus(state) {
    const stage = challengeMap.get(state.challenge?.id);
    if (!stage) return null;
    const goals = stage.goals.map(goal => ({ ...goal,
      value: ['maxBurst', 'allClears'].includes(goal.metric) ? state.challenge[goal.metric] : state[goal.metric] }));
    const won = goals.every(goal => goal.value >= goal.target);
    const movesLeft = Math.max(0, stage.moves - state.moves);
    const reason = won ? null : movesLeft === 0 ? 'moves' : !canContinue(state) ? 'blocked' : null;
    return { stage, goals, movesLeft, status: won ? 'won' : reason ? 'failed' : 'playing', reason,
      stars: won ? state.moves <= stage.par ? 3 : state.moves <= stage.par + 2 ? 2 : 1 : 0 };
  }
  function updateOver(state) {
    state.over = state.challenge ? challengeStatus(state).status !== 'playing' : !canContinue(state);
  }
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
  function splitPiece(piece, axis, at) {
    const shape = getShape(piece);
    if (!shape || !['vertical', 'horizontal'].includes(axis) || !Number.isInteger(at)) return null;
    const coordinate = axis === 'vertical' ? 1 : 0;
    const limit = axis === 'vertical' ? shape.cols : shape.rows;
    if (at <= 0 || at >= limit) return null;
    const first = shape.cells.filter(cell => cell[coordinate] < at);
    const second = shape.cells.filter(cell => cell[coordinate] >= at);
    // Cut the connections along a grid seam. Both sides must remain single pieces.
    if (!first.length || !second.length || components(first).length !== 1 || components(second).length !== 1) return null;
    return [fragment(first, piece.color), fragment(second, piece.color)];
  }
  function cutOptions(piece) {
    const shape = getShape(piece), options = [];
    if (!shape) return options;
    for (const axis of ['vertical', 'horizontal']) {
      const limit = axis === 'vertical' ? shape.cols : shape.rows;
      for (let at = 1; at < limit; at++) {
        const pieces = splitPiece(piece, axis, at);
        if (pieces) options.push({ axis, at, pieces });
      }
    }
    return options;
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
    return state.cutsLeft > 0 && state.tray.some(piece => cutOptions(piece).length > 0);
  }
  function canContinue(state) {
    if (hasMoves(state.board, state.tray)) return true;
    if (state.cutsLeft <= 0 || !state.board.some(row => row.includes(0))) return false;
    const memo = new Map();
    function canMakeFit(piece, budget) {
      const shape = getShape(piece);
      if (!shape) return false;
      const key = `${budget}:${shape.cells.map(cell => cell.join(',')).join(';')}`;
      if (memo.has(key)) return memo.get(key);
      const fits = placements(state.board, piece).length > 0 ||
        (budget > 0 && cutOptions(piece).some(option => option.pieces.some(part => canMakeFit(part, budget - 1))));
      memo.set(key, fits);
      return fits;
    }
    return state.tray.some(piece => piece && canMakeFit(piece, state.cutsLeft));
  }
  function cut(state, slot, axis, at) {
    if (state.over || !canCut(state)) return null;
    const pieces = splitPiece(state.tray[slot], axis, at);
    if (!pieces) return null;
    const next = copy(state);
    next.tray = next.tray.flatMap((piece, i) => i === slot ? pieces : piece ? [piece] : []);
    next.cutsLeft--;
    updateOver(next);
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
    return { version: 4, board: emptyBoard(), tray: deal(random), score: 0, lines: 0,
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
    const cutsEarned = next.challenge ? 0 : Math.floor(next.score / CUT_REWARD_SCORE) - Math.floor(state.score / CUT_REWARD_SCORE);
    next.cutsLeft += cutsEarned;
    next.lines += cleared.count;
    if (next.challenge) {
      next.challenge.maxBurst = Math.max(next.challenge.maxBurst, cleared.count);
      if (allClear) next.challenge.allClears++;
    }
    next.tray[slot] = null;
    const newTray = next.tray.every(p => p === null);
    if (newTray) next.tray = next.challenge
      ? challengeDeal(challengeMap.get(next.challenge.id), next.challenge.dealIndex++) : deal(random);
    updateOver(next);
    return { state: next, gained, cutsEarned, cleared, placed, color: piece.color, allClear, newTray };
  }
  function validState(value) {
    if (!value || ![1, 2, 3, 4].includes(value.version) || !Array.isArray(value.board) || value.board.length !== SIZE) return false;
    if (!value.board.every(row => Array.isArray(row) && row.length === SIZE && row.every(v => Number.isInteger(v) && v >= 0 && v <= 6))) return false;
    if (!Array.isArray(value.tray) || value.tray.length < 1 || value.tray.length > (value.version === 4 ? 27 : 15) || value.tray.every(p => p === null)) return false;
    if (value.version === 1 && value.tray.length !== 3) return false;
    if (!value.tray.every(p => p === null || (getShape(p) && Number.isInteger(p.color) && p.color >= 1 && p.color <= 6))) return false;
    if (value.tray.reduce((sum, piece) => sum + (getShape(piece)?.cells.length || 0), 0) > 27) return false;
    if (!['score', 'lines', 'moves', 'combo', 'misses', 'maxCombo'].every(k => Number.isSafeInteger(value[k]) && value[k] >= 0)) return false;
    const cutBudget = CUTS_PER_GAME + (value.version === 4 ? Math.floor(value.score / CUT_REWARD_SCORE) : 0);
    if (value.version >= 2 && (!Number.isSafeInteger(value.cutsLeft) || value.cutsLeft < 0 || value.cutsLeft > cutBudget)) return false;
    if (value.version === 3) {
      const challenge = value.challenge, stage = challengeMap.get(challenge?.id);
      if (!stage || value.moves > stage.moves || value.cutsLeft > stage.cuts ||
        !['dealIndex', 'maxBurst', 'allClears'].every(k => Number.isSafeInteger(challenge[k]) && challenge[k] >= 0) ||
        challenge.dealIndex < 1 || challenge.dealIndex > Math.floor(value.moves / 3) + 1 ||
        challenge.maxBurst > Math.min(16, value.lines) || challenge.allClears > value.moves) return false;
    } else if (value.challenge !== undefined) return false;
    return typeof value.over === 'boolean' && value.misses <= 3 && value.combo <= value.maxCombo && fullLines(value.board).count === 0;
  }
  function restore(value) {
    if (!validState(value)) return null;
    const next = copy(value);
    if (next.version === 1 || next.version === 2) {
      next.cutsLeft = (next.version === 1 ? CUTS_PER_GAME : next.cutsLeft) + Math.floor(next.score / CUT_REWARD_SCORE);
      next.version = 4;
    }
    updateOver(next);
    return next;
  }
  return { SIZE, CUTS_PER_GAME, CUT_REWARD_SCORE, SHAPES, emptyBoard, getShape, deal, canPlace, placements, hasMoves,
    canContinue, canCut, cutOptions, splitPiece, cut, fullLines, preview, newGame, place, validState, restore,
    CHALLENGES, CHAPTERS, CHAPTER_SIZE, unlockedChallenge, newChallenge, challengeStatus };
});
