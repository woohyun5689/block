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
const lineGroups = [];
for (let axis = 0; axis < 2; axis++) for (let count = 1; count <= 3; count++) for (let start = 0; start <= 8 - count; start++) {
  const lines = lineMasks.slice(axis * 8 + start, axis * 8 + start + count);
  lineGroups.push({ count, union: lines.reduce((a, b) => a | b), pieces: placements.filter(p => lines.every(line => line & p.mask)) });
}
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
const joinEnds = new Set([...joins.keys()].map(key => key.split('/')[1]));
function cutBudget(number) {
  const tier = Math.floor((number - 1) / 20), offset = (number - 1) % 20;
  if (offset % 4 === 2) return 1;
  return tier >= 5 && offset % 4 === 3 ? 2 : 0;
}
function rng(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}
function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function chooseSetups(length, count, random) {
  const moves = new Set([0]);
  for (const i of shuffle(Array.from({ length: length - 2 }, (_, j) => j + 1), random)) {
    if (moves.size >= count) break;
    moves.add(i);
    if ([i - 2, i - 1, i].some(j => moves.has(j) && moves.has(j + 1) && moves.has(j + 2))) moves.delete(i);
  }
  return moves.size === count ? moves : null;
}
function clear(mask) {
  let removed = 0n, count = 0;
  for (const line of lineMasks) if ((mask & line) === line) { removed |= line; count++; }
  return { board: mask & (FULL ^ removed), count };
}
function rows(mask) { return Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => mask & bit(r, c) ? '1' : '0').join('')); }
function backward(length, random, maxLines, desiredCuts, plan) {
  let board = 0n;
  const steps = [];
  for (let i = 0; i < length; i++) {
    const pairEnd = i === 2 && desiredCuts >= 1 || i === 5 && desiredCuts >= 2;
    const pairStart = i === 1 && desiredCuts >= 1 || i === 4 && desiredCuts >= 2;
    const allowed = p => pairEnd ? joins.has(`${p.shape}/${steps[0].shape}`) : pairStart ? joinEnds.has(p.shape) : p.size >= 2 && (!plan || p.size <= plan.maxPieceSize);
    const setup = plan ? plan.setupMoves.has(length - 1 - i) : i > 0 && (i % 3 === 1 || random() < .12);
    let options = [];
    if (setup) options = placements.filter(p => allowed(p) && (board & p.mask) === p.mask && board !== p.mask)
      .map(p => ({ ...p, before: board ^ p.mask, cleared: 0 }));
    if (plan && setup && !options.length) return null;
    if (!options.length) {
      for (const { count, union, pieces } of lineGroups) {
        if (count > maxLines || (board & union)) continue;
        const full = board | union;
        const result = clear(full);
        if (result.board !== board) continue;
        for (const p of pieces) {
          if (!allowed(p) || (full & p.mask) !== p.mask) continue;
          const before = full ^ p.mask;
          // Every group line intersects the piece. Only additional full
          // lines could survive removing it from this reverse position.
          if (!before || (result.count > count && clear(before).count)) continue;
          options.push({ ...p, before, cleared: result.count });
        }
      }
    }
    if (!options.length) return null;
    // Prefer crossing existing material. The seeded sample keeps the catalog
    // reproducible without repeating one template.
    let best, highest = -Infinity;
    for (const p of options) {
      const weight = random() + (p.mask & board ? .5 : 0) + (p.size >= 4 ? .15 : 0);
      if (weight > highest) { best = p; highest = weight; }
    }
    const chosen = { ...best, paired: pairEnd };
    steps.unshift(chosen); board = chosen.before;
  }
  return { board, steps };
}
function author(number, attempt, rules) {
  const tier = Math.floor((number - 1) / 20), offset = (number - 1) % 20;
  const random = rng(20261102 + number * 104729 + attempt * 7919);
  const pick = list => list[Math.floor(random() * list.length)];
  const length = 6 + tier + (offset >= 10 ? 1 : 0);
  const desiredCuts = cutBudget(number);
  let plan;
  if (rules) {
    const setupMoves = chooseSetups(length, rules.setups, random);
    if (!setupMoves) return null;
    plan = { setupMoves, maxPieceSize: rules.maxPieceSize };
  }
  const maxLines = rules?.maxLines ?? (tier >= 3 ? 3 : 2);
  const puzzle = backward(length, random, maxLines, desiredCuts, plan);
  if (!puzzle) return null;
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
  return { rows: rows(board), deck, cuts: desiredCuts, par: length,
    actions, evidence: { setupMoves, dependencies }, result: { lines: state.lines, maxBurst, maxCombo: state.maxCombo, score: state.score } };
}
function boardSignature(rows) {
  const cells = rows.flatMap((row, r) => [...row].flatMap((v, c) => v === '1' ? [[r, c]] : []));
  return Array.from({ length: 8 }, (_, symmetry) => {
    const moved = cells.map(([r, c]) => {
      if (symmetry >= 4) c = 7 - c;
      for (let turn = 0; turn < symmetry % 4; turn++) [r, c] = [c, 7 - r];
      return [r, c];
    });
    const minR = Math.min(...moved.map(p => p[0])), minC = Math.min(...moved.map(p => p[1]));
    return moved.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(p => p.join(',')).join(';');
  }).sort()[0];
}
const masksByShape = new Map();
function placementMasks(piece) {
  const cells = E.getShape(piece).cells, key = signature(cells);
  if (!masksByShape.has(key)) {
    masksByShape.set(key, E.placements(E.emptyBoard(), piece).map(([r, c]) =>
      cells.reduce((mask, [dr, dc]) => mask | bit(r + dr, c + dc), 0n)));
  }
  return masksByShape.get(key);
}
module.exports = { author, backward, boardSignature, chooseSetups, clear, cutBudget, lineMasks, placementMasks, rng, rows, shuffle };
