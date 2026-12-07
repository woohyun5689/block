// Build and grade an offline pool of real boards for each length of puzzle.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const original = require('../dist/challenges.js');
const { backward, boardSignature, chooseSetups, rng, rows, shuffle } = require('./puzzle-author.cjs');
const { compareDifficulty, difficultyProfile, hasOpeningShortcut, traceRoute } = require('./puzzle-difficulty.cjs');
const root = path.resolve(__dirname, '..');
const openingHint = '세 블록 중 어느 것을 마지막에 놓을지 먼저 생각해 보세요.';
const crossHint = '줄을 지우면 그 줄과 교차하는 블록의 자리가 열려요.';
const boardHint = '마지막 블록으로 어느 줄을 비울지 먼저 살펴보세요.';
const burstHint = '두 줄이 함께 찰 때까지 한쪽 빈칸을 남겨 두세요.';
const comboHint = '지울 줄을 미리 찾아두고 차례로 완성하면 콤보가 올라가요.';
const mixedHint = '콤보와 함께 달성할 목표를 확인하고 다음 세트의 자리를 남겨 두세요.';
const lessons = [
  ['첫 갈림길', openingHint], ['다음 수의 자리', crossHint], ['교차하는 빛', boardHint],
  ['연쇄 설계', comboHint], ['콤보 회로', mixedHint], ['네온 격자', mixedHint],
  ['연쇄 반응', mixedHint], ['빛의 미로', mixedHint], ['한계 돌파', mixedHint], ['마지막 갈림길', mixedHint]
];
// [last stage, verified placements, dependent chain length, upper bound on
// measured placement difficulty]. Adjacent bands share a boundary, so increasing
// the length never resets the difficulty of choosing useful placements.
const bands = [[4, 3, 3, 5.25], [16, 4, 3, 7.75], [40, 5, 4, 9], [64, 6, 4, 10.75],
  [90, 7, 5, 12.1], [116, 8, 5, 13.8], [142, 9, 6, 15.4], [164, 10, 6, 17.2],
  [186, 11, 7, 19.2], [200, 12, 7, 22.5]];
const labels = { lines: '줄 지우기', maxBurst: '한 번에 지운 줄', maxCombo: '최고 콤보', allClears: '전체 비우기' };
const goal = (metric, target) => ({ metric, target, label: labels[metric] });

function firstPuzzle() {
  // Both arrangements can clear the horizontal line. On only one side does
  // the corner leave room for the vertical bar after the line disappears.
  return {
    rows: ['00000110', '00000010', '01000000', '11000011', '00000000', '00000011', '10000010', '10000010'],
    deck: ['v3', 'corner1', 't2', 'h2', 'v2', 'corner3'],
    actions: [['place', 1, 3, 2], ['place', 2, 2, 3], ['place', 0, 2, 6]], goals: [goal('lines', 2)]
  };
}
function buildCandidate(length, serial) {
  const random = rng(7142026 + length * 179426549 + serial * 104729);
  const setupCount = length <= 4 ? 1 : length <= 7 ? 2 : 3;
  const setupMoves = chooseSetups(length, setupCount, random);
  if (!setupMoves) return null;
  const puzzle = backward(length, random, length >= 9 && serial % 4 === 0 ? 3 : 2, 0, {
    setupMoves, maxPieceSize: length <= 4 ? 4 : length <= 7 ? 5 : 6
  });
  if (!puzzle) return null;
  const { board, steps } = puzzle;
  const clears = steps.map(s => s.cleared), clearTurns = length - setupCount;
  const lines = clears.reduce((sum, n) => sum + n, 0), burst = Math.max(...clears);
  const twoGoals = length >= 7;
  const options = [goal('allClears', 1)];
  if (!twoGoals || lines > clearTurns) options.push(goal('lines', lines));
  if (!twoGoals && length >= 4) options.push(goal('maxCombo', clearTurns));
  if (burst >= 2 && (twoGoals || clears.at(-1) > Math.max(...clears.slice(0, -1)))) options.push(goal('maxBurst', burst));
  const main = options[serial % options.length];
  const goals = twoGoals ? [goal('maxCombo', clearTurns), main] : [main];
  const deck = [], actions = [];
  const fillers = ['h3', 'v3', 'corner1', 'corner4', 'square', 't3'];
  for (let from = 0; from < length; from += 3) {
    const tray = steps.slice(from, from + 3);
    while (tray.length < 3) tray.push({ shape: fillers[Math.floor(random() * fillers.length)] });
    shuffle(tray, random);
    deck.push(...tray.map(s => s.shape));
    for (const step of steps.slice(from, from + 3)) actions.push(['place', tray.indexOf(step), step.row, step.col]);
  }
  if (new Set(deck.slice(0, 3)).size < 2) return null;
  return { rows: rows(board), deck, goals, actions };
}
function gradeCandidate(serial, length, depth, lower, upper, cuts, seen) {
  const stage = serial === 0 ? firstPuzzle() : buildCandidate(length, serial);
  if (!stage) return null;
  const trace = traceRoute(stage, stage.actions);
  if (trace.depth !== depth || trace.unlocks < Math.max(1, Math.floor(length / 3))) return null;
  const key = boardSignature(stage.rows);
  if (seen.has(key)) return null;
  const profile = difficultyProfile(stage, stage.actions, trace);
  if (profile.effort <= lower || profile.effort > upper || profile.legal < 4) return null;
  if (length <= 6 && hasOpeningShortcut({ ...stage, cuts }, length === 3 ? 2 : 3)) return null;
  return { serial, stage, profile, key };
}
function pickBand(first, last, length, depth, lower, upper, seen, savedSeeds) {
  const group = [], count = last - first + 1, cuts = last > 20 ? 1 : 0;
  if (savedSeeds) {
    return savedSeeds.slice(first - 1, last).map((serial, i) => {
      const candidate = gradeCandidate(serial, length, depth, lower, upper, cuts, seen);
      assert.ok(candidate, 'Invalid calibrated seed at stage ' + (first + i));
      seen.add(candidate.key);
      return candidate;
    });
  }
  const poolSize = Math.ceil(count * 1.25) + 3;
  for (let serial = first === 1 ? 0 : 1; serial <= 120000 && group.length < poolSize; serial++) {
    const candidate = gradeCandidate(serial, length, depth, lower, upper, cuts, seen);
    if (!candidate) continue;
    if (first === 1 && serial && compareDifficulty(candidate.profile, group[0].profile) <= 0) continue;
    if (group.some(other => Math.abs(compareDifficulty(other.profile, candidate.profile)) < .007)) continue;
    seen.add(candidate.key); group.push(candidate);
  }
  assert.ok(group.length >= count, 'Too few distinct difficulty profiles for stages ' + first + '–' + last + ': ' + group.length);
  group.sort((a, b) => compareDifficulty(a.profile, b.profile));
  // Spread the selected puzzles across the measured range instead of taking
  // twenty near-identical finishes from the middle of the pool.
  return Array.from({ length: count }, (_, i) => group[Math.round(i * (group.length - 1) / (count - 1))]);
}
const chapters = lessons.map(([title, description], i) => ({
  id: i + 1, title, difficulty: '쉬움', description, start: i * 20 + 1, end: (i + 1) * 20
}));
const seen = new Set(original.stages.map(stage => boardSignature(stage.rows)));
const seedFile = 'tests/fixtures/easy-seeds.json', checking = process.argv.includes('--check');
const savedSeeds = checking ? JSON.parse(fs.readFileSync(path.join(root, seedFile), 'utf8')) : null;
if (checking) assert.ok(Array.isArray(savedSeeds) && savedSeeds.length === 200 && savedSeeds[0] === 0 &&
  savedSeeds.every(seed => Number.isSafeInteger(seed) && seed >= 0));
const stages = [], solutions = {}, seeds = [];
let lower = 0, previous;
for (const [last, length, depth, upper] of bands) {
  const first = stages.length + 1;
  for (const candidate of pickBand(first, last, length, depth, lower, upper, seen, savedSeeds)) {
    const { stage: puzzle, profile, serial } = candidate;
    assert.ok(!previous || compareDifficulty(previous, profile) < 0, 'Difficulty must rise at every stage');
    previous = profile; seeds.push(serial);
    const number = stages.length + 1, suffix = String(number).padStart(3, '0'), id = 'easy-' + suffix;
    const { goals, deck, actions } = puzzle, main = goals.at(-1);
    const names = { lines: '교차 점화', allClears: '빈 보드', maxCombo: '콤보 연습', maxBurst: '두 줄 한 번에' };
    const combined = { lines: '교차하는 빛', allClears: '빈 보드의 조건', maxBurst: '연쇄 설계' };
    const hints = { lines: crossHint, allClears: boardHint, maxCombo: comboHint, maxBurst: burstHint };
    let title = names[main.metric], hint = hints[main.metric];
    if (goals.length === 2) {
      title = combined[main.metric];
      hint = mixedHint;
    }
    if (number === 1) { title = '첫 갈림길'; hint = openingHint; }
    stages.push({ id, revision: number === 1 ? 2 : 4, title: title + ' ' + suffix, subtitle: hint, hint,
      moves: length + 2, par: length, cuts: number <= 20 ? 0 : 1, goals, rows: puzzle.rows, deck });
    solutions[id] = actions;
  }
  lower = upper;
  if (!process.argv.includes('--check')) console.log('Graded stages ' + first + '–' + last);
}
const catalog = JSON.stringify({ chapters, stages }, null, 2);
const script = '// Generated by scripts/generate-easy-challenges.cjs.\n(function (root, catalog) {\n  if (typeof module === "object" && module.exports) module.exports = catalog;\n  else root.BlockEasyChallenges = catalog;\n})(typeof globalThis !== "undefined" ? globalThis : this, ' + catalog + ');\n';
for (const [file, content] of [['dist/easy-challenges.js', script], ['tests/fixtures/easy-solutions.json', JSON.stringify(solutions, null, 2) + '\n'], [seedFile, JSON.stringify(seeds) + '\n']]) {
  const output = path.join(root, file);
  if (process.argv.includes('--check')) assert.equal(fs.readFileSync(output, 'utf8').replace(/\r\n/g, '\n'), content, file);
  else fs.writeFileSync(output, content, 'utf8');
}
console.log('Verified 200 graded easy puzzles and their cut-free solutions.');
