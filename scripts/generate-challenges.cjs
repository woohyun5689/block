// Offline, deterministic puzzle authoring. The game ships the resulting catalog;
// no generation, random difficulty changes, or solution search runs in the browser.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const E = require('../dist/engine.js');
const root = path.resolve(__dirname, '..');
const chapters = [
  ['빛의 시작', '입문', '빈틈과 블록의 모양을 읽어보세요.'],
  ['방향의 전환', '기초', '가로와 세로, 다른 방향의 해법을 찾아보세요.'],
  ['조각 공방', '기초', '한 번의 컷으로 서로 다른 빈틈을 채우세요.'],
  ['콤보 회로', '중급', '여러 세트에 걸쳐 콤보를 이어가세요.'],
  ['네온 격자', '중급', '꺾인 블록과 여러 줄의 공간을 읽어보세요.'],
  ['정밀 절단', '상급', '두 번의 컷을 어디에 쓸지 계획하세요.'],
  ['연쇄 반응', '상급', '더 긴 배치 순서와 복합 목표에 도전하세요.'],
  ['빛의 미로', '고급', '작은 조각과 복잡한 빈틈을 연결하세요.'],
  ['한계 돌파', '전문가', '적은 여유 횟수 안에 모든 목표를 채우세요.'],
  ['마지막 빛', '마스터', '컷과 콤보를 이어 200번째 빛을 완성하세요.']
].map(([title, difficulty, description], index) => ({ id: index + 1, title, difficulty, description, start: index * 20 + 1, end: (index + 1) * 20 }));
const profiles = [
  [[1, 1, 1], [2, 1]], [[2, 1, 1], [2, 2]], [[2, 2, 1], [3, 1, 1]],
  [[1, 1, 2, 1], [2, 1, 2, 1]], [[2, 2, 2], [3, 2, 1], [2, 1, 1, 2]],
  [[2, 2, 2, 1], [1, 2, 1, 2, 1]], [[2, 1, 1, 2, 1], [1, 2, 2, 1, 1]],
  [[1, 2, 1, 2, 1], [2, 1, 2, 1, 1]], [[2, 1, 2, 1, 1], [1, 1, 2, 2, 1]],
  [[1, 2, 1, 2, 1], [1, 1, 2, 2, 1]]
];
const kinds = ['lines', 'burst', 'cut', 'combo', 'allClear', 'score', 'shapes', 'mixed'];
const names = { lines: '빛의 연결', burst: '겹친 파동', cut: '분리된 빛', combo: '콤보 흐름', allClear: '빈 보드의 순간', score: '점수의 궤적', shapes: '조각의 자리', mixed: '네온 교향곡' };
const hints = {
  lines: '작은 틈부터 채우고 다음 세트가 놓일 자리를 남겨보세요.',
  burst: '여러 줄에 걸친 빈칸을 모두 채우면 한 번에 지울 수 있어요.',
  cut: '큰 블록을 잘랐을 때 나오는 두 조각의 자리를 먼저 찾아보세요.',
  combo: '한 줄을 지운 뒤 세 번 안에 다음 줄을 완성해 콤보를 이어가세요.',
  allClear: '남는 조각이 없도록 빈틈의 모양과 배치 순서를 살펴보세요.',
  score: '여러 줄을 동시에 지우고 콤보를 이어 점수를 높여보세요.',
  shapes: '꺾인 부분까지 빈칸과 맞는지 살펴보세요. 블록은 회전하지 않아요.',
  mixed: '각 목표를 확인하고, 컷과 여러 줄 클리어의 순서를 계획해 보세요.'
};
function rng(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
const normalize = cells => {
  const minR = Math.min(...cells.map(p => p[0])), minC = Math.min(...cells.map(p => p[1]));
  return cells.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};
const signature = cells => JSON.stringify(normalize(cells));
const shapeByCells = new Map(E.SHAPES.map(shape => [signature(shape.cells), shape.id]));
const shape = id => E.getShape({ shape: id, color: 1 });
function transform(cells, symmetry) {
  return cells.map(([r, c]) => {
    if (symmetry >= 4) c = 7 - c;
    for (let turn = 0; turn < symmetry % 4; turn++) [r, c] = [c, 7 - r];
    return [r, c];
  });
}
function boardSignature(rows) {
  const cells = rows.flatMap((row, r) => [...row].flatMap((v, c) => v === '1' ? [[r, c]] : []));
  return Array.from({ length: 8 }, (_, i) => signature(transform(cells, i))).sort()[0];
}
function generate(number, attempt) {
  const tier = Math.floor((number - 1) / 20), offset = (number - 1) % 20 + 1;
  const random = rng(20261102 + number * 104729 + attempt * 7919);
  const pick = list => list[Math.floor(random() * list.length)];
  const shuffle = list => {
    const items = [...list];
    for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
    return items;
  };
  const distribute = (amount, count) => {
    const values = Array(count).fill(0);
    for (let i = 0; i < amount; i++) values[Math.floor(random() * count)]++;
    return values;
  };
  const kind = offset === 20 ? 'mixed' : kinds[(number + tier) % kinds.length];
  const heights = pick(profiles[tier]);
  const counts = heights.map(() => 1);
  const targetMoves = Math.max(heights.length, 3 + tier + (offset > 10 ? 1 : 0));
  for (let i = heights.length; i < targetMoves; i++) counts[pick(counts.flatMap((n, index) => n < 3 ? [index] : []))]++;
  const desiredCuts = tier >= 8 ? 3 : tier >= 5 ? 2 : tier >= 2 || kind === 'cut' || kind === 'mixed' ? 1 : 0;
  const cutBands = new Set(shuffle(counts.flatMap((n, index) => n >= 2 ? [index] : [])).slice(0, desiredCuts));
  if (cutBands.size < desiredCuts) return null;
  const gaps = distribute(8 - heights.reduce((sum, n) => sum + n, 0), heights.length + 1);
  const board = E.emptyBoard(), bands = [];
  let row = gaps[0], token = 0;
  heights.forEach((height, bandIndex) => {
    const groups = [], keys = [], count = counts[bandIndex];
    for (let r = row; r < row + height; r++) board[r].fill(1);
    if (cutBands.has(bandIndex)) {
      const id = height === 1 ? count === 3 ? pick(['h3', 'h4']) : pick(['h3', 'h4', 'h5']) : height === 2 ? pick(['square', 'wide']) : pick(['tall', 'bigSquare']);
      const option = pick(E.cutOptions({ shape: id, color: 1 }).filter(item => item.axis === 'vertical'));
      const group = { token: token++, shape: id, cut: { axis: option.axis, at: option.at }, targets: [] };
      option.pieces.forEach((piece, part) => {
        const key = { id: shapeByCells.get(signature(E.getShape(piece).cells)), part, group };
        keys.push(key); group.targets.push(key);
      });
      groups.push(group);
    }
    while (keys.length < count) {
      const used = keys.reduce((sum, key) => sum + shape(key.id).cols, 0);
      const room = 8 - used - (count - 1) - (count - keys.length - 1) * 2;
      const candidates = E.SHAPES.filter(item => item.rows === height && item.cols >= 2 && item.cols <= room);
      const id = pick(candidates).id, group = { token: token++, shape: id, targets: [] };
      const key = { id, part: null, group }; keys.push(key); group.targets.push(key); groups.push(group);
    }
    const arranged = shuffle(keys), widths = arranged.map(key => shape(key.id).cols);
    const spaces = distribute(8 - widths.reduce((sum, n) => sum + n, 0) - (count - 1), count + 1);
    let col = spaces[0];
    arranged.forEach(key => {
      const cells = shape(key.id).cells.map(([r, c]) => [r + row, c + col]);
      key.cells = cells; cells.forEach(([r, c]) => { board[r][c] = 0; });
      col += shape(key.id).cols + 1 + spaces[arranged.indexOf(key) + 1];
    });
    bands.push(shuffle(groups)); row += height + gaps[bandIndex + 1];
  });
  const symmetry = Math.floor(random() * 8), groups = shuffle(bands).flat();
  const initial = E.emptyBoard();
  transform(board.flatMap((line, r) => line.flatMap((v, c) => v ? [[r, c]] : [])), symmetry).forEach(([r, c]) => { initial[r][c] = 1; });
  groups.forEach(group => {
    group.shape = shapeByCells.get(signature(transform(shape(group.shape).cells, symmetry)));
    group.targets.forEach(key => {
      key.cells = transform(key.cells, symmetry);
      key.id = shapeByCells.get(signature(key.cells));
      key.row = Math.min(...key.cells.map(p => p[0])); key.col = Math.min(...key.cells.map(p => p[1]));
    });
    if (group.cut) {
      const signatures = group.targets.map(key => signature(key.cells));
      const option = E.cutOptions({ shape: group.shape, color: 1 }).find(item => {
        const actual = item.pieces.map(piece => signature(E.getShape(piece).cells));
        return actual[0] === signatures[0] && actual[1] === signatures[1] || actual[0] === signatures[1] && actual[1] === signatures[0];
      });
      assert.ok(option); group.cut = { axis: option.axis, at: option.at };
      const direct = signature(E.getShape(option.pieces[0]).cells) === signatures[0];
      group.targets.forEach((key, i) => { key.part = direct ? i : 1 - i; });
    }
  });
  const deck = groups.map(group => group.shape);
  while (deck.length % 3) deck.push(pick(tier < 3 ? ['h2', 'v2', 'corner1'] : ['t1', 'l4', 's2', 'square']));
  let state = { ...E.newGame(() => 0), board: initial, cutsLeft: Math.max(1, desiredCuts) }, labels, nextDeal = 0;
  function deal() {
    labels = Array.from({ length: 3 }, (_, i) => ({ token: nextDeal + i, part: null }));
    state.tray = labels.map((_, i) => ({ shape: deck[(nextDeal + i) % deck.length], color: 1 + (nextDeal + i) % 6 }));
    labels.forEach((item, i) => { item.token = groups[nextDeal + i]?.token ?? -1; });
    nextDeal += 3; state.over = !E.canContinue(state);
  }
  deal();
  const actions = []; let maxBurst = 0, allClears = 0;
  for (const group of groups) {
    if (group.cut) {
      const slot = labels.findIndex(item => item?.token === group.token);
      const result = E.cut(state, slot, group.cut.axis, group.cut.at); if (!result) return null;
      actions.push(['cut', slot, group.cut.axis, group.cut.at]); state = result.state;
      labels = labels.flatMap((item, i) => i === slot ? [{ token: group.token, part: 0 }, { token: group.token, part: 1 }] : item ? [item] : []);
    }
    for (const target of group.targets) {
      const slot = labels.findIndex(item => item?.token === group.token && item.part === target.part);
      const result = E.place(state, slot, target.row, target.col, () => 0); if (!result) return null;
      actions.push(['place', slot, target.row, target.col]); state = result.state; labels[slot] = null;
      maxBurst = Math.max(maxBurst, result.cleared.count); if (result.allClear) allClears++;
      if (result.newTray) deal();
    }
  }
  if (!allClears || state.board.flat().some(Boolean) || state.moves !== targetMoves) return null;
  const goal = (metric, target, label) => ({ metric, target, label });
  const goals = [goal('lines', state.lines, '줄 지우기')];
  if (kind === 'burst') goals.push(goal('maxBurst', maxBurst, '한 번에 지운 줄'));
  if (kind === 'combo') goals.push(goal('maxCombo', state.maxCombo, '최고 콤보'));
  if (kind === 'allClear') goals.push(goal('allClears', 1, '전체 비우기'));
  if (kind === 'score') goals.push(goal('score', Math.floor(state.score * .9 / 10) * 10, '점수'));
  if (kind === 'mixed') {
    goals.push(goal('maxCombo', state.maxCombo, '최고 콤보'));
    goals.push(goal('score', Math.floor(state.score * .95 / 10) * 10, '점수'));
  }
  const id = `stage-${String(number).padStart(3, '0')}`;
  return { stage: { id, title: number === 200 ? '200번째 빛' : `${offset === 20 ? '챕터 피날레' : names[kind]} ${String(number).padStart(3, '0')}`,
    subtitle: offset === 20 ? `${chapters[tier].title}의 마지막 도전이에요.` : hints[kind], hint: hints[kind],
    kind, moves: targetMoves + (tier < 3 ? 4 : tier < 7 ? 3 : 2), par: targetMoves, cuts: Math.max(1, desiredCuts),
    goals, rows: initial.map(line => line.join('')), deck }, actions };
}

const stages = [], solutions = {}, unique = new Set(E.CHALLENGES.slice(0, 6).map(stage => boardSignature(stage.rows)));
for (let number = 7; number <= 200; number++) {
  let created;
  for (let attempt = 0; attempt < 500; attempt++) {
    const candidate = generate(number, attempt); if (!candidate) continue;
    const key = boardSignature(candidate.stage.rows); if (unique.has(key)) continue;
    unique.add(key); created = candidate; break;
  }
  assert.ok(created, `Unable to author stage ${number}`);
  stages.push(created.stage); solutions[created.stage.id] = created.actions;
}
const catalog = { chapters, stages };
const script = `// Generated by scripts/generate-challenges.cjs. Do not edit the catalog by hand.\n(function (root, factory) {\n  if (typeof module === 'object' && module.exports) module.exports = factory();\n  else root.BlockChallenges = factory();\n})(typeof globalThis !== 'undefined' ? globalThis : this, function () {\n  return ${JSON.stringify(catalog, null, 2)};\n});\n`;
const outputs = [
  ['dist/challenges.js', script],
  ['tests/fixtures/challenge-solutions.json', JSON.stringify(solutions, null, 2) + '\n']
];
if (process.argv.includes('--check')) {
  outputs.forEach(([file, content]) => assert.equal(fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n'), content, `${file} matches the deterministic generator`));
  console.log(`Verified ${stages.length} generated puzzles and their solution fixtures; ${unique.size} distinct boards.`);
} else {
  fs.mkdirSync(path.join(root, 'tests/fixtures'), { recursive: true });
  outputs.forEach(([file, content]) => fs.writeFileSync(path.join(root, file), content));
  console.log(`Authored ${stages.length} new puzzles, ${unique.size} distinct boards, 10 chapters. Solution fixtures saved separately from shipped assets.`);
}
