(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./challenges.js'), require('./easy-challenges.js'));
  else root.BlockEngine = factory(root.BlockChallenges, root.BlockEasyChallenges);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (catalog, easyCatalog) {
  'use strict';
  const SIZE = 8;
  const CLASSIC_VERSION = 9;
  const CUTS_PER_GAME = 3;
  const FIRST_CUT_SCORE = 1000;
  const CUT_SCORE_INTERVAL = 2000;
  const LEGACY_CUT_STEPS = { 6: 3000, 7: 3000, 8: 2000 };
  const LEGACY_CUT_INTERVALS = { 4: 10000, 5: 1000 };
  const INITIAL_STATS = { score: 0, lines: 0, moves: 0, combo: 0, misses: 0, maxCombo: 0, over: false };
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
  const CHAPTER_SIZE = 20;
  const CHAPTERS = catalog.chapters;
  function challengeTrack(source, difficulty) {
    return { chapters: source.chapters, stages: source.stages.map((stage, index) => ({
      ...stage, difficulty, number: index + 1, chapter: Math.floor(index / CHAPTER_SIZE) + 1
    })) };
  }
  const CHALLENGE_TRACKS = { original: challengeTrack(catalog, 'original'), easy: challengeTrack(easyCatalog, 'easy') };
  const CHALLENGES = [...CHALLENGE_TRACKS.original.stages, ...CHALLENGE_TRACKS.easy.stages];
  const challengeMap = new Map(CHALLENGES.map(stage => [stage.id, stage]));
  function unlockedChallenge(progress = {}, difficulty = 'original') {
    const stages = CHALLENGE_TRACKS[difficulty].stages;
    let index = 0;
    while (index < stages.length - 1 && Number.isInteger(progress[stages[index].id]?.stars) &&
      progress[stages[index].id].stars >= 1 && progress[stages[index].id].stars <= 3) index++;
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
    return { ...INITIAL_STATS, version: 3,
      board: stage.rows.map((row, r) => [...row].map((v, c) => v === '1' ? 1 + (r + c) % 6 : 0)),
      tray: challengeDeal(stage, 0), cutsLeft: stage.cuts,
      challenge: { id, revision: stage.revision, dealIndex: 1, maxBurst: 0, allClears: 0 } };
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
      stars: won ? state.moves <= stage.par ? 3 : state.moves <= stage.par + 1 ? 2 : 1 : 0 };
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
  function canRewardCut(state) {
    return !state.challenge && state.rewardedCutUsed !== true && state.cutsLeft === 0 &&
      state.tray.some(piece => cutOptions(piece).length > 0) && canContinue({ ...state, cutsLeft: 1 });
  }
  function rewardCut(state) {
    if (!canRewardCut(state)) return null;
    const next = copy(state);
    next.rewardedCutUsed = true;
    next.cutsLeft++;
    updateOver(next);
    return next;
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
    return { ...INITIAL_STATS, version: CLASSIC_VERSION, board: emptyBoard(), tray: deal(random), cutsLeft: CUTS_PER_GAME,
      cutProgress: scoreCutProgress(0) };
  }
  function scoreCutProgress(score) {
    if (score < FIRST_CUT_SCORE) return { earned: 0, points: score };
    const afterFirst = score - FIRST_CUT_SCORE;
    return { earned: 1 + Math.floor(afterFirst / CUT_SCORE_INTERVAL), points: afterFirst % CUT_SCORE_INTERVAL };
  }
  function pointsToNextCut(progress) {
    return (progress.earned === 0 ? FIRST_CUT_SCORE : CUT_SCORE_INTERVAL) - progress.points;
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
    let cutsEarned = 0;
    if (!next.challenge) {
      next.cutProgress = scoreCutProgress(next.score);
      cutsEarned = next.cutProgress.earned - state.cutProgress.earned;
      next.cutsLeft += cutsEarned;
    }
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
  function savedScoreCuts(value) {
    if (value.version === CLASSIC_VERSION) {
      const expected = scoreCutProgress(value.score);
      if (value.cutProgress?.earned !== expected.earned || value.cutProgress?.points !== expected.points) return null;
      return expected.earned + (value.legacyExtraCuts ?? 0);
    }
    const step = LEGACY_CUT_STEPS[value.version];
    if (step) {
      const progress = value.cutProgress;
      if (!progress || !['earned', 'points'].every(key => Number.isSafeInteger(progress[key]) && progress[key] >= 0)) return null;
      const atStart = value.version === 6 ? progress.earnedAtStart : 0;
      if (!Number.isSafeInteger(atStart) || atStart < 0) return null;
      const earnedThisRound = progress.earned - atStart;
      if (earnedThisRound < 0 || earnedThisRound > Math.ceil(value.score / FIRST_CUT_SCORE) ||
        progress.points >= FIRST_CUT_SCORE + progress.earned * step) return null;
      return earnedThisRound;
    }
    const interval = LEGACY_CUT_INTERVALS[value.version];
    return interval ? Math.floor(value.score / interval) : 0;
  }
  function validState(value) {
    if (!value || ![1, 2, 3, 4, 5, 6, 7, 8, CLASSIC_VERSION].includes(value.version) || !Array.isArray(value.board) || value.board.length !== SIZE) return false;
    if (!value.board.every(row => Array.isArray(row) && row.length === SIZE && row.every(v => Number.isInteger(v) && v >= 0 && v <= 6))) return false;
    if (!Array.isArray(value.tray) || value.tray.length < 1 || value.tray.length > (value.version >= 4 ? 27 : 15) || value.tray.every(p => p === null)) return false;
    if (value.version === 1 && value.tray.length !== 3) return false;
    if (!value.tray.every(p => p === null || (getShape(p) && Number.isInteger(p.color) && p.color >= 1 && p.color <= 6))) return false;
    if (value.tray.reduce((sum, piece) => sum + (getShape(piece)?.cells.length || 0), 0) > 27) return false;
    if (!['score', 'lines', 'moves', 'combo', 'misses', 'maxCombo'].every(k => Number.isSafeInteger(value[k]) && value[k] >= 0)) return false;
    if (value.legacyExtraCuts !== undefined && (value.version !== CLASSIC_VERSION || !Number.isSafeInteger(value.legacyExtraCuts) ||
      value.legacyExtraCuts < 0 || value.legacyExtraCuts > Math.ceil(value.score / FIRST_CUT_SCORE))) return false;
    if (value.rewardedCutUsed !== undefined && typeof value.rewardedCutUsed !== 'boolean') return false;
    if (value.rewardedCutUsed && (value.version < 5 || value.challenge)) return false;
    if (value.adRoundId !== undefined && (typeof value.adRoundId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value.adRoundId))) return false;
    if (value.adEndHandled !== undefined && typeof value.adEndHandled !== 'boolean') return false;
    const earnedCuts = savedScoreCuts(value);
    if (earnedCuts === null) return false;
    const cutBudget = CUTS_PER_GAME + earnedCuts + (value.rewardedCutUsed ? 1 : 0);
    if (value.version >= 2 && (!Number.isSafeInteger(value.cutsLeft) || value.cutsLeft < 0 || value.cutsLeft > cutBudget)) return false;
    if (value.version === 3) {
      const challenge = value.challenge, stage = challengeMap.get(challenge?.id);
      if (!stage || challenge.revision !== stage.revision || value.moves > stage.moves || value.cutsLeft > stage.cuts ||
        !['dealIndex', 'maxBurst', 'allClears'].every(k => Number.isSafeInteger(challenge[k]) && challenge[k] >= 0) ||
        challenge.dealIndex < 1 || challenge.dealIndex > Math.floor(value.moves / 3) + 1 ||
        challenge.maxBurst > Math.min(16, value.lines) || challenge.allClears > value.moves) return false;
    } else if (value.challenge !== undefined) return false;
    return typeof value.over === 'boolean' && value.misses <= 3 && value.combo <= value.maxCombo && fullLines(value.board).count === 0;
  }
  function restore(value) {
    // Old boards cannot be resumed against a different fixed deck/goal set.
    // Stable IDs let a retired puzzle restart at the same stage; earned records
    // live separately and are preserved by the UI.
    if (value?.version === 3) {
      const stage = challengeMap.get(value.challenge?.id), revision = value.challenge?.revision;
      if (stage && ((revision === undefined && stage.difficulty === 'original') ||
        (Number.isInteger(revision) && revision >= 1 && revision < stage.revision))) return newChallenge(stage.id);
    }
    if (!validState(value)) return null;
    const next = copy(value);
    if (next.version !== 3 && next.version < CLASSIC_VERSION) {
      const paid = savedScoreCuts(next);
      next.cutProgress = scoreCutProgress(next.score);
      const due = next.cutProgress.earned;
      next.cutsLeft = (next.version === 1 ? CUTS_PER_GAME : next.cutsLeft) + Math.max(0, due - paid);
      // Older rates could have paid more cuts. Keep that balance separate from future milestones.
      if (paid > due) next.legacyExtraCuts = paid - due;
      next.version = CLASSIC_VERSION;
    }
    updateOver(next);
    return next;
  }
  return { SIZE, CUTS_PER_GAME, pointsToNextCut, SHAPES, emptyBoard, getShape, deal, canPlace, placements, hasMoves,
    canContinue, canCut, canRewardCut, rewardCut, cutOptions, splitPiece, cut, fullLines, preview, newGame, place, validState, restore,
    CHALLENGES, CHALLENGE_TRACKS, CHAPTERS, CHAPTER_SIZE, unlockedChallenge, newChallenge, challengeStatus };
});
