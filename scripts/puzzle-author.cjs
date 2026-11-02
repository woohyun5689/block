// Reverse-author a legal sequence of crossing line clears, then independently
// replay it through the public engine. This runs offline, never in the game.
const E = require('../dist/engine.js');
const bit = (r, c) => 1n << BigInt(r * 8 + c);
const FULL = (1n << 64n) - 1n;
const lineMasks = [
  ...Array.from({ length: 8 }, (_, r) => 255n << BigInt(r * 8)),
  ...Array.from({ length: 8 }, (_, c) => Array.from({ length: 8 }, (_, r) => bit(r, c)).reduce((a, b) => a | b, 0n))
];
const placements = E.SHAPES.flatMap(shape => Array.from({ length: 9 - shape.rows }, (_, r) =>
  Array.from({ length: 9 - shape.cols }, (_, c) => ({ shape: shape.id, row: r, col: c,
    mask: shape.cells.reduce((m, [dr, dc]) => m | bit(r + dr, c + dc), 0n), size: shape.cells.length }))).flat());
const byShape = new Map(E.SHAPES.map(s => [s.id, placements.filter(p => p.shape === s.id)]));
const signature = cells => JSON.stringify(cells.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]));
const shapeIds = new Map(E.SHAPES.map(s => [signature(s.cells), s.id]));
const joins = new Map();
for (const shape of E.SHAPES) for (const cut of E.cutOptions({ shape: shape.id, color: 1 })) {
  const ids = cut.pieces.map(p => shapeIds.get(signature(E.getShape(p).cells)));
  if (ids.every(Boolean)) for (const reverse of [false, true]) {
    const key = (reverse ? ids.slice().reverse() : ids).join('/');
    if (!joins.has(key)) joins.set(key, []);
    joins.get(key).push({ shape: shape.id, axis: cut.axis, at: cut.at, parts: reverse ? [1, 0] : [0, 1] });
  }
}
function rng(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
function clear(mask) {
  const lines = lineMasks.filter(line => (mask & line) === line);
  return { board: mask & (FULL ^ lines.reduce((a, b) => a | b, 0n)), count: lines.length };
}
function rows(mask) { return Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => mask & bit(r, c) ? '1' : '0').join('')); }
function boardMask(board) { return board.flatMap((row, r) => row.map((v, c) => v ? bit(r, c) : 0n)).reduce((a, b) => a | b, 0n); }
function backward(length, random, tier, desiredCuts) {
  let board = 0n;
  const steps = [];
  for (let i = 0; i < length; i++) {
    const pairEnd = i === 2 && desiredCuts >= 1 || i === 5 && desiredCuts >= 2;
    const pairStart = i === 1 && desiredCuts >= 1 || i === 4 && desiredCuts >= 2;
    const allowed = p => pairEnd ? joins.has(`${p.shape}/${steps[0].shape}`) : pairStart ? [...joins.keys()].some(key => key.endsWith(`/${p.shape}`)) : p.size >= 2;
    const setup = i > 0 && (i % 3 === 1 || random() < .12);
    let options = [];
    if (setup) options = placements.filter(p => allowed(p) && (board & p.mask) === p.mask && board !== p.mask)
      .map(p => ({ ...p, before: board ^ p.mask, cleared: 0 }));
    if (!options.length) {
      for (let axis = 0; axis < 2; axis++) for (let n = 1; n <= (tier >= 3 ? 3 : 2); n++) for (let start = 0; start <= 8 - n; start++) {
        const lines = lineMasks.slice(axis * 8 + start, axis * 8 + start + n);
        const union = lines.reduce((a, b) => a | b, 0n);
        if (board & union) continue;
        const full = board | union;
        for (const p of placements) {
          if (!allowed(p) || (full & p.mask) !== p.mask || !lines.every(line => line & p.mask)) continue;
          const before = full ^ p.mask;
          if (!before || clear(before).count) continue;
          const result = clear(before | p.mask);
          if (result.board === board) options.push({ ...p, before, cleared: result.count });
        }
      }
    }
    if (!options.length) return null;
    // Prefer crossing existing material and different shape families. The seeded
    // sample keeps the catalog reproducible without repeating one template.
    const scored = options.map(p => ({ p, weight: random() + (p.mask & board ? .5 : 0) + (p.size >= 4 ? .15 : 0) }));
    scored.sort((a, b) => b.weight - a.weight);
    const chosen = { ...scored[0].p, paired: pairEnd };
    steps.unshift(chosen); board = chosen.before;
  }
  return { board, steps };
}
function author(number, attempt) {
  const tier = Math.floor((number - 1) / 20), offset = (number - 1) % 20;
  const random = rng(20261102 + number * 104729 + attempt * 7919);
  const pick = list => list[Math.floor(random() * list.length)];
  const length = 6 + tier + (offset >= 10 ? 1 : 0);
  const desiredCuts = number === 3 || offset % 4 === 2 ? 1 : tier >= 5 && offset % 4 === 3 ? 2 : 0;
  const puzzle = backward(length, random, tier, desiredCuts); if (!puzzle) return null;
  const { board, steps } = puzzle;
  const setupMoves = steps.filter(p => !p.cleared).length;
  const dependencies = steps.filter(p => p.mask & board).length;
  if (setupMoves < 2 || dependencies < Math.max(2, Math.floor(length / 3))) return null;
  const groups = steps.map((step, i) => ({ shape: step.shape, targets: [{ ...step, part: null }], token: i }));
  for (let used = 0; used < desiredCuts; used++) {
    const candidates = groups.flatMap((g, i) => !g.cut && g.targets[0].paired && groups[i + 1] && !groups[i + 1].cut && joins.has(`${g.shape}/${groups[i + 1].shape}`) ? [i] : []);
    if (!candidates.length) return null;
    const i = pick(candidates), join = pick(joins.get(`${groups[i].shape}/${groups[i + 1].shape}`));
    groups.splice(i, 2, { ...join, token: groups[i].token, cut: true,
      targets: [groups[i].targets[0], groups[i + 1].targets[0]].map((p, index) => ({ ...p, part: join.parts[index] })) });
  }
  // Shuffle within each fixed tray; the intended order is never simply 1,2,3.
  const deckGroups = [];
  for (let i = 0; i < groups.length; i += 3) {
    const batch = groups.slice(i, i + 3);
    for (let j = batch.length - 1; j > 0; j--) { const k = Math.floor(random() * (j + 1)); [batch[j], batch[k]] = [batch[k], batch[j]]; }
    deckGroups.push(...batch);
  }
  const deck = deckGroups.map(g => g.shape);
  while (deck.length % 3) deck.push(pick(['bigSquare', 'bigL1', 'bigL2', 'l4', 't3', 's2']));
  let state = { ...E.newGame(() => 0), board: rows(board).map(row => [...row].map(Number)), cutsLeft: desiredCuts };
  let labels, nextDeal = 0;
  function deal() {
    labels = Array.from({ length: 3 }, (_, i) => ({ token: deckGroups[nextDeal + i]?.token ?? -1, part: null }));
    state.tray = labels.map((_, i) => ({ shape: deck[(nextDeal + i) % deck.length], color: 1 + (nextDeal + i) % 6 }));
    nextDeal += 3; state.over = false;
  }
  deal();
  const actions = []; let maxBurst = 0;
  for (const group of groups) {
    if (group.cut) {
      const slot = labels.findIndex(item => item?.token === group.token);
      const result = E.cut(state, slot, group.axis, group.at); if (!result) return null;
      actions.push(['cut', slot, group.axis, group.at]); state = result.state;
      labels = labels.flatMap((item, i) => i === slot ? [{ token: group.token, part: 0 }, { token: group.token, part: 1 }] : item ? [item] : []);
    }
    for (const target of group.targets) {
      const slot = labels.findIndex(item => item?.token === group.token && item.part === target.part);
      const result = E.place(state, slot, target.row, target.col, () => 0); if (!result) return null;
      actions.push(['place', slot, target.row, target.col]); state = result.state; labels[slot] = null;
      // Classic score rewards are deliberately disabled in authored challenges.
      state.cutsLeft -= result.cutsEarned;
      maxBurst = Math.max(maxBurst, result.cleared.count);
      if (result.newTray) deal();
    }
  }
  if (state.board.flat().some(Boolean) || state.moves !== length) return null;
  return { rows: rows(board), deck, cuts: desiredCuts, par: length, moves: length + (tier < 3 ? 3 : tier < 7 ? 2 : 1),
    actions, evidence: { setupMoves, dependencies }, result: { lines: state.lines, maxBurst, maxCombo: state.maxCombo, score: state.score } };
}
module.exports = { author, rows, boardMask, byShape, clear };
