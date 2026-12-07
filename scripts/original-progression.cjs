const assert = require('node:assert/strict');
const { author, boardSignature, cutBudget } = require('./puzzle-author.cjs');
const { difficultyProfile, hasOpeningShortcut, traceRoute } = require('./puzzle-difficulty.cjs');
const easy = require('../dist/easy-challenges.js');

// The bands meet at their effort boundaries. Each has a fixed reference length
// and dependency depth. Within it, selection uses real boards, goals and cuts.
const bands = [
  [1, 10, 6, 4, 8.5, 11.1], [11, 30, 7, 4, 11.1, 13], [31, 50, 8, 5, 13, 15.1],
  [51, 70, 9, 5, 15.1, 17.4], [71, 90, 10, 6, 17.4, 19.6], [91, 110, 11, 6, 19.6, 21.8],
  [111, 130, 12, 7, 21.8, 23.9], [131, 150, 13, 7, 23.9, 26], [151, 170, 14, 8, 26, 28.7],
  [171, 190, 15, 8, 28.7, 32.2], [191, 200, 16, 9, 32.2, 37.4]
].map(([first, last, moves, depth, low, high]) => ({ first, last, moves, depth, low, high }));
const easyBoards = new Set(easy.stages.map(s => boardSignature(s.rows)));
const labels = { allClears: '전체 비우기', lines: '줄 지우기', maxBurst: '한 번에 지운 줄', maxCombo: '최고 콤보', score: '점수' };
const goal = (metric, target) => ({ metric, target, label: labels[metric] });

function secondary(number) {
  if (number % 20 === 0) return 'score';
  if (number > 60) return ['score', 'maxBurst', 'lines'][number % 3];
  return ['lines', 'maxBurst', 'lines', 'maxCombo', 'lines', 'score', 'maxBurst', 'lines'][(number - 1) % 8];
}
function role(number) {
  return [cutBudget(number), number > 60, secondary(number)].join('/');
}
function layout(band, source, attempt) {
  const combo = Math.ceil(band.moves * .6);
  const rules = source > 60 && attempt % 5 !== 0 ? {
    setups: band.moves - combo, maxLines: attempt % 4 === 0 ? 3 : 2, maxPieceSize: attempt % 3 === 0 ? 9 : 6
  } : undefined;
  const puzzle = author(source, attempt, rules);
  if (!puzzle) return null;
  const trace = traceRoute(puzzle, puzzle.actions);
  if (trace.depth !== band.depth) return null;
  const key = boardSignature(puzzle.rows);
  if (easyBoards.has(key)) return null;
  return { puzzle, trace, key };
}
function grade(band, source, attempt, number = source, board = layout(band, source, attempt)) {
  if (!board) return null;
  const { puzzle, trace, key } = board;
  const { result } = puzzle, metric = secondary(number), mixed = number > 60;
  const combo = Math.ceil(band.moves * .6);
  if (puzzle.cuts !== cutBudget(number) || mixed && result.maxCombo < combo || metric === 'maxBurst' && result.maxBurst < 2) return null;
  const goals = [goal('allClears', 1)];
  if (mixed) goals.push(goal('maxCombo', combo));
  const target = metric === 'score' ? Math.floor(result.score * (mixed ? .96 : .9) / 10) * 10 : result[metric];
  goals.push(goal(metric, target));
  const stage = { ...puzzle, goals };
  const profile = difficultyProfile(stage, puzzle.actions, trace);
  if (profile.effort <= band.low + .025 || profile.effort >= band.high - .025) return null;
  if (!mixed && hasOpeningShortcut(stage, 3)) return null;
  return { source, attempt, key, stage, profile, role: role(number) };
}

// Select distinct boards in strictly increasing order while minimizing their
// squared deviations from an evenly spaced progression within the band.
function select(band, pool) {
  const sorted = pool.slice().sort((a, b) => a.profile.effort - b.profile.effort);
  let prior = [];
  for (let n = band.first; n <= band.last; n++) {
    const target = band.low + (band.high - band.low) * (n - band.first + .5) / (band.last - band.first + 1);
    const next = [], required = role(n);
    let from = 0, best;
    for (const item of sorted) {
      if (item.role !== required || n === 1 && !(item.source === 1 && item.attempt === 1)) continue;
      const effort = item.profile.effort;
      while (from < prior.length && prior[from].item.profile.effort + .045 < effort) {
        const entry = prior[from++];
        if (!best || entry.cost < best.cost) best = entry;
      }
      if (n === band.first || best) next.push({ item, cost: (best?.cost ?? 0) + (effort - target) ** 2, previous: best });
    }
    if (!next.length) return null;
    prior = next;
  }
  let best = prior.reduce((a, b) => a.cost < b.cost ? a : b);
  const selection = [];
  while (best) { selection.unshift(best.item); best = best.previous; }
  const used = new Set();
  for (const item of selection) {
    if (used.has(item.key)) return select(band, pool.filter(p => p !== item));
    used.add(item.key);
  }
  return selection.map(item => [item.source, item.attempt]);
}
function calibrate(band) {
  const pool = [], seen = new Set();
  const roles = new Map();
  for (let n = band.first; n <= band.last; n++) roles.set(role(n), n);
  for (let attempt = 0; attempt < 12000; attempt++) {
    for (let source = band.first; source <= band.last; source++) {
      const board = layout(band, source, attempt);
      if (!board || seen.has(board.key)) continue;
      seen.add(board.key);
      for (const target of roles.values()) {
        const item = grade(band, source, attempt, target, board);
        if (item) pool.push(item);
      }
    }
    if ((attempt + 1) % 20 === 0 && pool.length >= (band.last - band.first + 1) * 4) {
      const selection = select(band, pool);
      if (selection) return selection;
    }
  }
  assert.fail('Unable to calibrate Original stages ' + band.first + '–' + band.last);
}
module.exports = { bands, calibrate, grade, role };
