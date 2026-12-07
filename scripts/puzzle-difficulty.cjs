// Offline measurements from the actual board, fixed trays, goals and reference route.
const E = require('../dist/engine.js');
const { clear, lineMasks, placementMasks } = require('./puzzle-author.cjs');
const bits = Array.from({ length: 64 }, (_, i) => 1n << BigInt(i));
const pieces = new Map(), sizes = new Map();
function register(piece) {
  const positions = placementMasks(piece);
  if (!pieces.has(positions)) {
    const shape = E.getShape(piece);
    pieces.set(positions, { piece, shape });
    for (const mask of positions) sizes.set(mask, shape.cells.length);
  }
  return positions;
}
const masks = new Map(E.SHAPES.map(shape => [shape.id, register({ shape: shape.id, color: 1 })]));

function deal(deck, offset) {
  return Array.from({ length: 3 }, (_, i) => masks.get(deck[(offset + i) % deck.length]));
}
function startState(stage) {
  return { board: BigInt('0b' + [...stage.rows.join('')].reverse().join('')), tray: deal(stage.deck, 0), offset: 3,
    combo: 0, maxCombo: 0, misses: 0, lines: 0, allClears: 0, maxBurst: 0, score: 0 };
}
function remainingTray(stage, state, slot) {
  const tray = state.tray.slice(); tray[slot] = null;
  return tray.some(Boolean) ? { tray, offset: state.offset } : { tray: deal(stage.deck, state.offset), offset: state.offset + 3 };
}
function place(state, mask, nextTray) {
  const result = clear(state.board | mask);
  const misses = result.count ? 0 : Math.min(3, state.misses + 1);
  const combo = result.count ? state.combo + 1 : misses >= 3 ? 0 : state.combo;
  const allClear = result.count > 0 && !result.board;
  return { ...nextTray, board: result.board, lines: state.lines + result.count, misses, combo,
    maxCombo: Math.max(state.maxCombo, combo), maxBurst: Math.max(state.maxBurst, result.count),
    allClears: state.allClears + Number(allClear),
    score: state.score + sizes.get(mask) * 10 + 100 * result.count ** 2 * combo + (allClear ? 300 : 0) };
}
function maskAt(positions, row, col) {
  if (!positions) return null;
  const { rows, cols } = pieces.get(positions).shape;
  if (row < 0 || col < 0 || row + rows > 8 || col + cols > 8) return null;
  return positions[row * (9 - cols) + col];
}
const seams = new Map();
function cutOptions(positions) {
  if (!seams.has(positions)) seams.set(positions, E.cutOptions(pieces.get(positions).piece).map(option => ({
    axis: option.axis, at: option.at, parts: option.pieces.map(register)
  })));
  return seams.get(positions);
}
function applyCut(state, slot, parts) {
  return { ...state, tray: state.tray.flatMap((p, i) => i === slot ? parts : p ? [p] : []) };
}
function visitMoves(stage, state, visit) {
  const tried = new Set();
  for (const [slot, positions] of state.tray.entries()) {
    if (!positions || tried.has(positions)) continue;
    tried.add(positions);
    const nextTray = remainingTray(stage, state, slot);
    for (const mask of positions) if (!(mask & state.board) && visit(place(state, mask, nextTray))) return true;
  }
  return false;
}
const complete = (stage, state) => stage.goals.every(g => state[g.metric] >= g.target);
const lastClear = new Map();
function allClearPlacements(positions) {
  if (lastClear.has(positions)) return lastClear.get(positions);
  const byBoard = new Map();
  for (const mask of positions) {
    // Every cleared line must touch the new piece, and their union must cover it.
    const unions = [0n];
    for (const line of lineMasks) if (line & mask) {
      for (let i = unions.length - 1; i >= 0; i--) unions.push(unions[i] | line);
    }
    for (const union of unions) if ((union & mask) === mask) {
      const before = union ^ mask;
      if (!byBoard.has(before)) byBoard.set(before, []);
      byBoard.get(before).push(mask);
    }
  }
  lastClear.set(positions, byBoard);
  return byBoard;
}
function canFinish(stage, state, left) {
  if (complete(stage, state)) return true;
  if (!left || stage.goals.some(g => g.metric === 'maxCombo' && state.maxCombo < g.target && state.combo + left < g.target)) return false;
  if (left === 1 && stage.goals.some(g => g.metric === 'allClears' && state.allClears < g.target)) {
    return state.tray.some((positions, slot) => positions && allClearPlacements(positions).get(state.board)?.some(
      mask => complete(stage, place(state, mask, remainingTray(stage, state, slot)))));
  }
  return visitMoves(stage, state, next => canFinish(stage, next, left - 1));
}

// Up to three placements use only the opening tray. A cut between placements
// on a still-unused piece can equivalently be made before the first placement.
function hasOpeningShortcut(stage, turns) {
  if (turns < 1 || turns > 3 || stage.cuts > 1) throw RangeError('Opening search covers three placements and at most one cut');
  const start = startState(stage);
  if (canFinish(stage, start, turns)) return true;
  if (!stage.cuts) return false;
  return start.tray.some((piece, slot) => cutOptions(piece).some(option => canFinish(stage, applyCut(start, slot, option.parts), turns)));
}

function traceRoute(stage, actions) {
  const written = Array(64).fill(0), freed = Array(64).fill(0);
  const turns = [], cuts = [];
  let state = startState(stage), depth = 0, setup = 0, unlocks = 0;
  const initial = state.board;
  for (const [i, [action, slot, r, c]] of actions.entries()) {
    if (action === 'cut') {
      const option = cutOptions(state.tray[slot]).find(o => o.axis === r && o.at === c);
      if (!option || cuts.length >= stage.cuts || i >= actions.length - 3) throw Error('Expected three final placements after all reference cuts');
      cuts.push({ before: state, slot, index: i });
      state = applyCut(state, slot, option.parts);
      continue;
    }
    const mask = maskAt(state.tray[slot], r, c);
    if (action !== 'place' || !mask || (mask & state.board)) throw Error('Invalid reference placement');
    const next = place(state, mask, remainingTray(stage, state, slot));
    turns.push({ before: state, mask, slot, nextTray: { tray: next.tray, offset: next.offset }, lines: next.lines - state.lines });
    const removed = (state.board | mask) ^ next.board;
    if (!removed) setup++;
    if (mask & initial) unlocks++;
    // A placement needs its cells free. To clear a line it also needs the
    // previously placed blocks still present in that line.
    let parent = 0;
    for (const [cell, bit] of bits.entries()) {
      if (mask & bit) parent = Math.max(parent, freed[cell]);
      if (removed & bit) parent = Math.max(parent, written[cell]);
    }
    const current = parent + 1;
    for (const [cell, bit] of bits.entries()) {
      if (removed & bit) {
        if (state.board & bit) freed[cell] = current;
        written[cell] = 0;
      } else if (mask & bit) written[cell] = current;
    }
    depth = Math.max(depth, current);
    state = next;
  }
  return { endgame: turns.at(-3).before, depth, setup, unlocks, turns, cuts };
}
function preservesContinuation(stage, turns, state, index) {
  for (let i = index; i < turns.length; i++) {
    if (complete(stage, state)) return true;
    const { mask, nextTray } = turns[i];
    if (state.board & mask) return false;
    state = place(state, mask, nextTray);
  }
  return complete(stage, state);
}
function winsAfterCut(stage, actions, state, from) {
  for (let i = from; i < actions.length; i++) {
    if (complete(stage, state)) return true;
    const [action, slot, r, c] = actions[i], positions = state.tray[slot];
    if (!positions) return false;
    if (action === 'cut') {
      const option = cutOptions(positions).find(o => o.axis === r && o.at === c);
      if (!option) return false;
      state = applyCut(state, slot, option.parts);
    } else {
      const mask = maskAt(positions, r, c);
      if (!mask || (mask & state.board)) return false;
      state = place(state, mask, remainingTray(stage, state, slot));
    }
  }
  return complete(stage, state);
}
function difficultyProfile(stage, actions, trace = traceRoute(stage, actions)) {
  // Before the finish, compare alternative locations for the same piece
  // which clear at least as many lines immediately as the reference move.
  // A compatible choice can still win by following the remaining route.
  let effort = 0;
  for (const [i, turn] of trace.turns.slice(0, -3).entries()) {
    let choices = 0, compatible = 0;
    for (const position of turn.before.tray[turn.slot]) {
      if (turn.before.board & position) continue;
      const next = place(turn.before, position, turn.nextTray);
      if (next.lines - turn.before.lines < turn.lines) continue;
      choices++;
      if (preservesContinuation(stage, trace.turns, next, i + 1)) compatible++;
    }
    if (!compatible) throw Error('Expected a compatible reference move');
    effort += Math.log2(choices / compatible);
  }
  let winning = 0, legal = 0;
  visitMoves(stage, trace.endgame, next => {
    legal++;
    if (canFinish(stage, next, 2)) winning++;
    return false;
  });
  if (!winning) throw Error('The reference finish must be reachable');
  effort += Math.log2(legal / winning);
  for (const { before, slot, index } of trace.cuts) {
    const options = cutOptions(before.tray[slot]);
    const compatible = options.filter(o => winsAfterCut(stage, actions, applyCut(before, slot, o.parts), index + 1));
    if (!compatible.length) throw Error('Expected a compatible reference cut');
    effort += Math.log2(options.length / compatible.length);
  }
  return { moves: trace.turns.length, depth: trace.depth, winning, legal, effort };
}
function compareDifficulty(a, b) {
  return a.effort - b.effort;
}
module.exports = { compareDifficulty, difficultyProfile, hasOpeningShortcut, traceRoute };
