(() => {
  'use strict';
  const E = window.BlockEngine;
  const $ = id => document.getElementById(id);
  const board = $('board'), tray = $('tray'), ghost = $('drag-ghost');
  const titleScreen = $('title-screen'), modeScreen = $('mode-select-screen'), gameScreen = $('game-screen');
  const SAVE_KEY = 'block-blaster.game.v1', BEST_KEY = 'block-blaster.best.v1', SOUND_KEY = 'block-blaster.sound.v1';
  const CHALLENGE_KEY = 'block-blaster.challenge.v1', PROGRESS_KEY = 'block-blaster.progress.v1', MODE_KEY = 'block-blaster.mode.v1';
  const colorNames = ['', '보라', '시안', '핑크', '라벤더', '파랑', '민트'];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let storageAvailable = true;
  const read = key => { try { return localStorage.getItem(key); } catch { storageAvailable = false; return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch { storageAvailable = false; } };
  const readJSON = key => { try { return JSON.parse(read(key)); } catch { return null; } };
  const progress = {};
  const savedProgress = readJSON(PROGRESS_KEY);
  E.CHALLENGES.forEach(stage => {
    const record = savedProgress?.[stage.id];
    if (record && Number.isInteger(record.stars) && record.stars >= 1 && record.stars <= 3 &&
      Number.isInteger(record.moves) && record.moves > 0 && record.moves <= stage.moves &&
      Number.isSafeInteger(record.score) && record.score >= 0) progress[stage.id] = record;
  });
  function unlockedStage() {
    return E.unlockedChallenge(progress);
  }
  let stagePage = 0;
  let best = Math.max(0, Number(read(BEST_KEY)) || 0);
  if (!Number.isSafeInteger(best)) best = 0;
  let sound = read(SOUND_KEY) === 'true', state, selected = null, cursor = { row: 0, col: 0 };
  let keyboardMode = false, drag = null, hovered = null, lock = false, ignoreClickUntil = 0;
  let cutPicking = false, cutEdit = null, pendingCut = null, cutAnimationTimer;
  let audioContext, hintTimer, endTimer, gainTimer, unlockTimer, initialBest = best;
  let classicState = E.restore(readJSON(SAVE_KEY));
  if (!classicState || classicState.challenge) classicState = E.newGame();
  let challengeState = E.restore(readJSON(CHALLENGE_KEY));
  if (!challengeState?.challenge || E.CHALLENGES.findIndex(stage => stage.id === challengeState.challenge.id) > unlockedStage()) challengeState = null;
  best = Math.max(best, classicState.score);
  state = read(MODE_KEY) === 'challenge' ? challengeState || E.newChallenge(E.CHALLENGES[unlockedStage()].id) : classicState;
  const cells = [];
  for (let r = 0; r < E.SIZE; r++) {
    const row = document.createElement('div');
    row.className = 'grid-row'; row.setAttribute('role', 'row');
    for (let c = 0; c < E.SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell'; cell.id = `cell-${r}-${c}`;
      cell.setAttribute('role', 'gridcell'); cell.dataset.row = r; cell.dataset.col = c;
      row.append(cell); cells.push(cell);
    }
    board.append(row);
  }
  const cellAt = (r, c) => cells[r * E.SIZE + c];
  const announce = message => { $('announcer').textContent = message; };
  const anyDialog = () => !!document.querySelector('dialog[open]');
  function save() {
    if (state.challenge) {
      challengeState = state;
      const result = E.challengeStatus(state);
      if (result.status === 'won') {
        const old = progress[result.stage.id];
        progress[result.stage.id] = { stars: Math.max(old?.stars || 0, result.stars),
          moves: Math.min(old?.moves ?? Infinity, state.moves), score: Math.max(old?.score || 0, state.score) };
      }
      write(CHALLENGE_KEY, JSON.stringify(state)); write(PROGRESS_KEY, JSON.stringify(progress));
    } else {
      classicState = state; write(SAVE_KEY, JSON.stringify(state)); write(BEST_KEY, String(best));
    }
    write(MODE_KEY, state.challenge ? 'challenge' : 'classic');
    $('save-status').innerHTML = storageAvailable ? '<i></i>자동 저장' : '저장 사용 불가';
    $('save-status').title = storageAvailable ? '이 브라우저에 클래식과 챌린지를 따로 저장해요.' : '브라우저 저장소가 차단되어 새로고침하면 기록이 사라질 수 있어요.';
  }
  function updateSound() {
    const b = $('sound-button');
    b.setAttribute('aria-pressed', String(sound));
    b.setAttribute('aria-label', sound ? '효과음 끄기' : '효과음 켜기'); b.title = b.getAttribute('aria-label');
    b.querySelector('use').setAttribute('href', sound ? '#i-volume' : '#i-muted');
  }
  function playTone(kind) {
    if (!sound) return;
    try {
      if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      const notes = kind === 'cut' ? [880, 1174.66] : kind === 'clear' ? [523.25, 659.25, 783.99] : kind === 'over' ? [392, 329.63, 261.63] : [330];
      notes.forEach((frequency, i) => {
        const osc = audioContext.createOscillator(), gain = audioContext.createGain();
        const now = audioContext.currentTime + i * .08;
        osc.type = 'sine'; osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(.065, now + .01);
        gain.gain.exponentialRampToValueAtTime(.001, now + .2);
        osc.connect(gain); gain.connect(audioContext.destination); osc.start(now); osc.stop(now + .22);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      });
    } catch { /* Audio support is optional; gameplay remains available. */ }
  }
  function pieceElement(piece, unit) {
    const shape = E.getShape(piece), el = document.createElement('div');
    el.className = `piece color-${piece.color}`;
    el.style.setProperty('--cols', shape.cols); el.style.setProperty('--rows', shape.rows);
    if (unit) el.style.setProperty('--unit', `${unit}px`);
    shape.cells.forEach(([r, c]) => {
      const tile = document.createElement('span'); tile.className = 'piece-cell';
      tile.style.gridRow = r + 1; tile.style.gridColumn = c + 1; el.append(tile);
    });
    return el;
  }
  function renderBoard() {
    cells.forEach((cell, i) => {
      const r = Math.floor(i / E.SIZE), c = i % E.SIZE, value = state.board[r][c];
      cell.className = value ? `cell filled color-${value}` : 'cell';
      cell.setAttribute('aria-label', `${r + 1}행 ${c + 1}열, ${value ? `${colorNames[value]} 블록` : '빈칸'}`);
      cell.setAttribute('aria-selected', 'false');
    });
    $('board-welcome').classList.toggle('hidden', !!state.challenge || state.moves > 0 || selected !== null);
  }
  function renderTray() {
    const activeSlot = document.activeElement?.dataset?.slot;
    tray.replaceChildren();
    tray.classList.toggle('expanded', state.tray.length > 3);
    tray.classList.toggle('cut-picking', cutPicking);
    state.tray.forEach((piece, i) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'tray-slot'; button.dataset.slot = i;
      if (!piece) { button.disabled = true; button.classList.add('used'); button.setAttribute('aria-label', `${i + 1}번 블록 사용 완료`); }
      else {
        const shape = E.getShape(piece), fits = E.placements(state.board, piece).length > 0;
        button.setAttribute('aria-label', `${i + 1}번 ${colorNames[piece.color]} 블록, ${shape.rows}행 ${shape.cols}열 모양 ${shape.cells.length}칸${fits ? '' : ', 현재 공간 부족'}`);
        button.setAttribute('aria-pressed', String(selected === i));
        button.classList.toggle('selected', selected === i); button.classList.toggle('unavailable', !fits);
        button.classList.toggle('cut-ready', cutPicking && E.cutOptions(piece).length > 0);
        button.classList.toggle('fragment-slot', piece.shape === 'custom');
        button.disabled = state.over;
        const number = document.createElement('span'); number.className = 'slot-number'; number.textContent = i + 1; number.setAttribute('aria-hidden', 'true');
        button.append(number, pieceElement(piece));
      }
      tray.append(button);
    });
    if (activeSlot !== undefined) tray.querySelector(`[data-slot="${activeSlot}"]:not(:disabled)`)?.focus({ preventScroll: true });
    const left = state.tray.filter(Boolean).length;
    $('tray-count').textContent = `${left}개 남음 · 모두 놓으면 다음 세트`;
  }
  function renderStats() {
    $('score').textContent = state.score.toLocaleString('ko-KR');
    $('best-score').textContent = (state.challenge ? progress[state.challenge.id]?.score || 0 : best).toLocaleString('ko-KR');
    $('best-label').textContent = state.challenge ? '클리어 최고점' : '최고 기록';
    $('lines').innerHTML = `${state.lines}<span>줄</span>`; $('max-combo').innerHTML = `${state.maxCombo}<span>×</span>`;
    $('combo-strip').classList.toggle('active', state.combo > 0);
    $('combo-text').textContent = state.combo ? `콤보 ×${state.combo} · ${3 - state.misses}번 안에 한 줄 더!` : '한 줄을 채우면 콤보 시작!';
    $('combo-value').textContent = `×${state.combo}`;
    $('combo-badge').classList.toggle('active', state.combo > 0);
    $('combo-badge').setAttribute('aria-label', `현재 콤보 ${state.combo}`);
    document.querySelectorAll('.combo-dots i').forEach((el, i) => el.classList.toggle('on', state.combo > 0 && i < 3 - state.misses));
    const cutButton = $('cut-button');
    $('cuts-left').textContent = state.cutsLeft;
    $('cuts-total').textContent = ` / ${state.challenge ? E.challengeStatus(state).stage.cuts : E.CUTS_PER_GAME}`;
    $('cut-button-label').textContent = cutPicking ? '선택 취소' : '블록 자르기';
    cutButton.disabled = !E.canCut(state) || state.over;
    cutButton.classList.toggle('picking', cutPicking);
    cutButton.classList.toggle('rescue', !state.over && !E.hasMoves(state.board, state.tray));
    cutButton.setAttribute('aria-pressed', String(cutPicking));
    cutButton.setAttribute('aria-label', `${cutPicking ? '자를 블록 선택 취소' : '블록 자르기'}, ${state.cutsLeft}회 남음`);
  }
  function setHint(message, warning = false, temporary = false) {
    clearTimeout(hintTimer);
    $('game-hint').replaceChildren();
    const dot = document.createElement('span'); dot.className = 'hint-dot';
    $('game-hint').append(dot, document.createTextNode(message)); $('game-hint').classList.toggle('warning', warning);
    if (temporary) hintTimer = setTimeout(defaultHint, 2400);
  }
  function defaultHint() {
    const challenge = E.challengeStatus(state);
    if (state.over && challenge) return setHint(challenge.status === 'won' ? '챌린지 성공! 다음 스테이지에 도전해 보세요.' : challenge.reason === 'moves' ? '배치 횟수를 모두 사용했어요. 다시 도전해 보세요.' : '더 놓을 수 있는 블록이 없어요. 다시 도전해 보세요.', challenge.status !== 'won');
    if (state.over) return setHint('놓을 공간이 없어요. 새 게임으로 다시 도전하세요.', true);
    if (cutPicking) return setHint('아래에서 자를 블록을 고르세요 · Esc로 취소');
    if (!E.hasMoves(state.board, state.tray)) return setHint('아직 끝이 아니에요! 블록을 잘라 공간에 맞춰보세요.', true);
    if (selected !== null) return setHint('모양의 왼쪽 위가 올 칸을 누르세요 · Esc로 선택 취소');
    setHint('블록을 선택한 뒤 원하는 칸을 눌러도 좋아요');
  }
  function renderChallenge() {
    const result = E.challengeStatus(state), active = !!result;
    document.body.classList.toggle('challenge-mode', active);
    $('challenge-panel').hidden = !active;
    $('classic-mode').setAttribute('aria-pressed', String(!active));
    $('challenge-mode').setAttribute('aria-pressed', String(active));
    $('mode-name').textContent = active ? 'THE NEON CHALLENGE' : 'NEON GLASS ARCADE';
    $('mode-detail').textContent = active ? '고정 퍼즐 · 시간 제한 없음' : '8 × 8 / 시간 제한 없음';
    $('restart-label').textContent = active ? '다시 도전' : '새 게임';
    if (!result) return;
    const { stage, goals, movesLeft } = result;
    $('stage-number').textContent = `CH ${String(stage.chapter).padStart(2, '0')} · STAGE ${String(stage.number).padStart(3, '0')} / ${E.CHALLENGES.length}`;
    $('stage-title').textContent = stage.title;
    $('moves-left').textContent = movesLeft; $('moves-total').textContent = `/ ${stage.moves}회`;
    $('moves-counter').classList.toggle('low', movesLeft <= 2 && result.status !== 'won');
    $('challenge-tip').textContent = result.status === 'won' ? `★ ${result.stars}개 획득 · 스테이지 버튼에서 다음 도전을 골라보세요.` : `★★★ ${stage.par}회 이내 · ${stage.subtitle}`;
    renderGoals($('challenge-goals'), goals);
  }
  function renderGoals(container, goals) {
    container.replaceChildren();
    goals.forEach(goal => {
      const item = document.createElement('div'); item.className = 'mission-goal';
      const complete = goal.value >= goal.target; item.classList.toggle('complete', complete);
      const label = document.createElement('span'); label.textContent = `${complete ? '✓ ' : ''}${goal.label}`;
      const value = document.createElement('strong'); value.textContent = `${goal.value.toLocaleString('ko-KR')} / ${goal.target.toLocaleString('ko-KR')}`;
      const bar = document.createElement('progress'); bar.max = goal.target; bar.value = Math.min(goal.value, goal.target); bar.setAttribute('aria-label', goal.label);
      item.append(label, value, bar); container.append(item);
    });
  }
  function render() { renderBoard(); renderTray(); renderStats(); renderChallenge(); defaultHint(); }
  function selectSlot(slot, keyboard = false) {
    if (lock || state.over || !state.tray[slot] || anyDialog()) return false;
    selected = slot; keyboardMode = keyboard; hovered = null;
    renderBoard(); renderTray(); defaultHint();
    const available = E.placements(state.board, state.tray[slot]);
    if (!available.length) setHint(state.cutsLeft ? '공간이 부족해요. ‘블록 자르기’로 모양을 바꿔보세요.' : '지금은 놓을 공간이 없어요. 다른 블록으로 줄을 비워보세요.', true);
    if (keyboard) {
      const [r, c] = available[0] || [0, 0]; cursor = { row: r, col: c };
      board.focus({ preventScroll: true }); showPreview(r, c);
    }
    announce(`${slot + 1}번 블록 선택. ${available.length ? '보드에 배치하세요.' : '현재 놓을 공간이 없습니다.'}`);
    return true;
  }
  function startCut() {
    if (lock || state.over || anyDialog() || !E.canCut(state)) return;
    cleanDrag(); clearPreview();
    if (cutPicking) { cutPicking = false; render(); return; }
    if (selected !== null && E.cutOptions(state.tray[selected]).length > 0) { openCut(selected); return; }
    selected = null; cutPicking = true; keyboardMode = false; render();
    announce(`자를 블록을 선택하세요. 남은 컷 ${state.cutsLeft}회입니다.`);
  }
  function openCut(slot) {
    const piece = state.tray[slot], shape = E.getShape(piece);
    if (lock || state.over || anyDialog() || !E.canCut(state) || !shape) return;
    const options = E.cutOptions(piece);
    if (!options.length) { setHint('이 블록에는 두 조각으로 나눌 연결선이 없어요.', true, true); return; }
    cleanDrag(); cutPicking = false; selected = slot; hovered = null; keyboardMode = false;
    cutEdit = { slot, axis: null, at: null };
    render();
    const grid = $('cut-grid'); grid.replaceChildren(); grid.className = `color-${piece.color}`;
    grid.style.setProperty('--cols', shape.cols); grid.style.setProperty('--rows', shape.rows);
    shape.cells.forEach(([r, c]) => {
      const cell = document.createElement('span'); cell.className = 'cut-tile piece-cell';
      cell.dataset.row = r; cell.dataset.col = c;
      cell.style.gridRow = r + 1; cell.style.gridColumn = c + 1;
      cell.setAttribute('aria-hidden', 'true'); grid.append(cell);
    });
    options.forEach(({ axis, at, pieces }) => {
      const seam = document.createElement('button'); seam.type = 'button';
      seam.className = `cut-seam seam-${axis}`; seam.id = `cut-seam-${axis}-${at}`;
      seam.style.setProperty('--at', at); seam.setAttribute('aria-pressed', 'false');
      const unit = axis === 'vertical' ? '열' : '행';
      const sizes = pieces.map(part => E.getShape(part).cells.length);
      const label = `${at}${unit}과 ${at + 1}${unit} 사이 연결선: ${sizes[0]}칸과 ${sizes[1]}칸으로 나누기`;
      seam.setAttribute('aria-label', label); seam.title = label;
      const spark = document.createElement('span'); spark.className = 'laser-spark'; spark.setAttribute('aria-hidden', 'true'); seam.append(spark);
      seam.addEventListener('click', () => previewCut(axis, at)); grid.append(seam);
    });
    $('cut-preview').innerHTML = '<p>블록 사이의 점선을 선택하세요.</p>';
    $('cut-piece-count').textContent = '미리보기';
    $('cut-cost').textContent = `남은 컷 ${state.cutsLeft}회 · 확정할 때만 1회 사용해요.`;
    $('cut-cost').classList.remove('warning');
    $('confirm-cut').disabled = true; $('cut-dialog').showModal();
  }
  function previewCut(axis, at) {
    if (!cutEdit || pendingCut) return;
    const pieces = E.splitPiece(state.tray[cutEdit.slot], axis, at);
    if (!pieces) return;
    cutEdit.axis = axis; cutEdit.at = at;
    $('cut-grid').classList.toggle('cut-vertical', axis === 'vertical');
    $('cut-grid').classList.toggle('cut-horizontal', axis === 'horizontal');
    $('cut-grid').querySelectorAll('button').forEach(button => {
      const active = button.id === `cut-seam-${axis}-${at}`;
      button.classList.toggle('cut-target', active); button.setAttribute('aria-pressed', String(active));
    });
    $('cut-grid').querySelectorAll('.cut-tile').forEach(tile => {
      const first = Number(axis === 'vertical' ? tile.dataset.col : tile.dataset.row) < at;
      tile.classList.toggle('cut-side-a', first); tile.classList.toggle('cut-side-b', !first);
    });
    const preview = $('cut-preview'); preview.replaceChildren();
    pieces.forEach((piece, index) => {
      const part = document.createElement('div'); part.className = 'cut-result-piece';
      const side = axis === 'vertical' ? ['왼쪽', '오른쪽'][index] : ['위', '아래'][index];
      const label = document.createElement('span'); label.textContent = `${side} · ${E.getShape(piece).cells.length}칸`;
      part.append(pieceElement(piece, 17), label); preview.append(part);
    });
    const total = pieces.reduce((sum, piece) => sum + E.getShape(piece).cells.length, 0);
    $('cut-piece-count').textContent = `${pieces.map(piece => E.getShape(piece).cells.length + '칸').join(' + ')} · 총 ${total}칸`;
    const endsGame = E.cut(state, cutEdit.slot, axis, at)?.state.over;
    $('cut-cost').classList.toggle('warning', !!endsGame);
    $('cut-cost').textContent = endsGame ? '이 위치로 자르면 가능한 수가 없어 게임이 끝나요.' : `남은 컷 ${state.cutsLeft}회 · 확정할 때만 1회 사용해요.`;
    $('confirm-cut').disabled = false;
    announce(`${pieces.map(piece => E.getShape(piece).cells.length + '칸').join(', ')} 블록으로 나뉩니다. 확정하면 컷 한 번을 사용합니다.`);
  }
  function confirmCut() {
    if (!cutEdit || cutEdit.axis === null || pendingCut) return;
    const result = E.cut(state, cutEdit.slot, cutEdit.axis, cutEdit.at);
    if (!result) return;
    pendingCut = result; lock = true;
    $('cut-dialog').classList.add('laser-firing');
    $('confirm-cut').disabled = true;
    $('cut-grid').querySelectorAll('button').forEach(button => { button.disabled = true; });
    playTone('cut');
    if (reduceMotion) finishCut();
    else cutAnimationTimer = setTimeout(finishCut, 540);
  }
  function finishCut() {
    if (!pendingCut) return;
    const result = pendingCut; pendingCut = null;
    clearTimeout(cutAnimationTimer);
    $('cut-dialog').classList.remove('laser-firing');
    state = result.state; selected = null; hovered = null; cutPicking = false;
    cutEdit = null; lock = false;
    $('cut-dialog').close(); render(); save();
    tray.classList.remove('cut-complete'); void tray.offsetWidth; tray.classList.add('cut-complete');
    if (!state.over) setHint('두 조각으로 나눴어요! 각 조각을 따로 놓아보세요.', false, true);
    announce(`${result.pieces.length}조각으로 잘랐습니다. 남은 컷 ${state.cutsLeft}회.`);
    tray.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    if (state.over) { clearTimeout(endTimer); endTimer = setTimeout(showGameOver, 330); }
  }
  function clearPreview() {
    renderBoard(); hovered = null; board.removeAttribute('aria-activedescendant');
  }
  function showPreview(row, col) {
    if (selected === null || !state.tray[selected]) return;
    if (hovered && hovered.row === row && hovered.col === col) return;
    renderBoard(); hovered = { row, col };
    const piece = state.tray[selected], shape = E.getShape(piece);
    const valid = E.canPlace(state.board, piece, row, col);
    shape.cells.forEach(([r, c]) => {
      if (r + row < 0 || r + row >= 8 || c + col < 0 || c + col >= 8) return;
      const cell = cellAt(r + row, c + col);
      if (!state.board[r + row][c + col]) cell.classList.add(`color-${piece.color}`);
      cell.classList.add(valid ? 'preview' : 'invalid'); cell.setAttribute('aria-selected', 'true');
    });
    if (valid) E.preview(state.board, piece, row, col).cells.forEach(([r, c]) => cellAt(r, c).classList.add('will-clear'));
    if (keyboardMode && row >= 0 && row < 8 && col >= 0 && col < 8) {
      cellAt(row, col).classList.add('keyboard-target'); board.setAttribute('aria-activedescendant', `cell-${row}-${col}`);
    }
  }
  function celebrate(result) {
    const effects = $('effects'); effects.replaceChildren();
    if (reduceMotion) return;
    const bounds = effects.getBoundingClientRect();
    [['rows', true], ['cols', false]].forEach(([axis, horizontal]) => {
      result.cleared[axis].forEach(index => {
        const first = cellAt(horizontal ? index : 0, horizontal ? 0 : index).getBoundingClientRect();
        const last = cellAt(horizontal ? index : E.SIZE - 1, horizontal ? E.SIZE - 1 : index).getBoundingClientRect();
        const beam = document.createElement('span'); beam.className = 'clear-sweep';
        Object.assign(beam.style, horizontal
          ? { left: `${first.left - bounds.left}px`, top: `${first.top - bounds.top + first.height / 2}px`, width: `${last.right - first.left}px`, height: '2px' }
          : { left: `${first.left - bounds.left + first.width / 2}px`, top: `${first.top - bounds.top}px`, width: '2px', height: `${last.bottom - first.top}px` });
        beam.addEventListener('animationend', () => beam.remove(), { once: true }); effects.append(beam);
      });
    });
    result.cleared.cells.forEach(([r, c], i) => {
      const rect = cellAt(r, c).getBoundingClientRect(), el = document.createElement('span');
      el.className = `effect-cell color-${result.oldBoard[r][c] || result.color}`;
      Object.assign(el.style, { left: `${rect.left - bounds.left}px`, top: `${rect.top - bounds.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, animationDelay: `${i * .009}s` });
      el.addEventListener('animationend', () => el.remove(), { once: true }); effects.append(el);
    });
    const label = document.createElement('div'); label.className = 'celebration';
    const main = document.createElement('div'), small = document.createElement('small');
    main.textContent = result.allClear ? 'ALL CLEAR!' : result.cleared.count > 1 ? `${result.cleared.count} LINES!` : state.combo > 1 ? `COMBO ×${state.combo}` : 'NICE!';
    small.textContent = `+${result.gained.toLocaleString('ko-KR')}`; label.append(main, small); effects.append(label);
    label.addEventListener('animationend', () => label.remove(), { once: true });
  }
  function commit(row, col) {
    if (selected === null || lock || state.over || anyDialog()) return false;
    const result = E.place(state, selected, row, col);
    if (!result) {
      setHint('이곳에는 놓을 수 없어요. 빈 공간을 찾아보세요.', true, true);
      board.classList.remove('shake'); void board.offsetWidth; board.classList.add('shake');
      announce('여기에는 놓을 수 없습니다. 다른 위치를 선택하세요.'); return false;
    }
    result.oldBoard = state.board;
    state = result.state;
    if (!state.challenge) best = Math.max(best, state.score);
    selected = null; hovered = null;
    save(); render(); board.removeAttribute('aria-activedescendant');
    result.placed.forEach(([r, c]) => { if (state.board[r][c]) cellAt(r, c).classList.add('just-placed'); });
    const gain = $('score-gain'); clearTimeout(gainTimer); gain.textContent = `+${result.gained.toLocaleString('ko-KR')}`;
    gain.classList.remove('pop'); void gain.offsetWidth; gain.classList.add('pop');
    gainTimer = setTimeout(() => gain.classList.remove('pop'), 1150);
    if (result.cleared.count) {
      lock = true; celebrate(result); playTone('clear');
      setHint(result.allClear ? '완벽해요! 보드를 전부 비워서 +300점' : `${result.cleared.count}줄 클리어! 콤보 ×${state.combo}`, false, true);
      clearTimeout(unlockTimer); unlockTimer = setTimeout(() => { lock = false; }, reduceMotion ? 0 : 420);
    } else playTone('place');
    const challenge = E.challengeStatus(state);
    announce(`${result.gained}점 획득. 현재 ${state.score}점.${result.cleared.count ? ` ${result.cleared.count}줄 제거, 콤보 ${state.combo}.` : ''}${challenge ? ` 남은 배치 ${challenge.movesLeft}회. ${challenge.status === 'won' ? '챌린지 성공!' : challenge.status === 'failed' ? '챌린지 종료.' : ''}` : state.over ? ' 게임 종료.' : ''}`);
    if (state.over) { clearTimeout(endTimer); endTimer = setTimeout(showGameOver, result.cleared.count ? 850 : 330); }
    return true;
  }
  function geometry() {
    const rect = board.getBoundingClientRect(), first = cellAt(0, 0).getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(board).gap) || 0;
    return { rect, unit: first.width, step: first.width + gap, gap };
  }
  function pointerCell(event) {
    const { rect, step } = geometry();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return null;
    return { row: Math.min(7, Math.floor((event.clientY - rect.top) / step)), col: Math.min(7, Math.floor((event.clientX - rect.left) / step)) };
  }
  function updateDrag(event) {
    const piece = state.tray[selected]; if (!piece || !drag) return;
    const shape = E.getShape(piece), { rect, unit, step, gap } = geometry();
    if (!ghost.firstChild) ghost.append(pieceElement(piece, unit));
    const width = shape.cols * step - gap, height = shape.rows * step - gap;
    const left = event.clientX - width / 2, top = event.clientY - height / 2 - (drag.touch ? 66 : 12);
    ghost.style.transform = `translate(${left}px, ${top}px)`; ghost.classList.add('visible');
    drag.candidate = { row: Math.round((top - rect.top) / step), col: Math.round((left - rect.left) / step) };
    showPreview(drag.candidate.row, drag.candidate.col);
  }
  function cleanDrag() {
    if (drag && tray.hasPointerCapture?.(drag.id)) tray.releasePointerCapture(drag.id);
    drag = null; ghost.classList.remove('visible'); ghost.replaceChildren();
    tray.querySelector('.dragging')?.classList.remove('dragging');
  }
  tray.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || drag || anyDialog()) return;
    const button = event.target.closest('[data-slot]');
    if (!button || button.disabled) return;
    const slot = Number(button.dataset.slot);
    if (cutPicking) { event.preventDefault(); openCut(slot); return; }
    if (!selectSlot(slot)) return;
    event.preventDefault();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, touch: event.pointerType === 'touch', candidate: null };
    tray.setPointerCapture(event.pointerId);
  });
  window.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    event.preventDefault(); drag.moved = true; keyboardMode = false;
    tray.querySelector(`[data-slot="${selected}"]`)?.classList.add('dragging'); updateDrag(event);
  }, { passive: false });
  window.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const wasMoved = drag.moved, candidate = drag.candidate;
    cleanDrag(); if (wasMoved) ignoreClickUntil = performance.now() + 180;
    if (wasMoved && candidate) {
      const success = commit(candidate.row, candidate.col);
      if (!success) clearPreview();
    }
  });
  function cancelDrag() { cleanDrag(); clearPreview(); }
  window.addEventListener('pointercancel', cancelDrag);
  window.addEventListener('blur', cancelDrag);
  window.addEventListener('resize', cancelDrag);
  tray.addEventListener('click', event => {
    if (event.detail !== 0) return;
    const button = event.target.closest('[data-slot]');
    if (button && !button.disabled) {
      if (cutPicking) openCut(Number(button.dataset.slot));
      else selectSlot(Number(button.dataset.slot), true);
    }
  });
  board.addEventListener('pointermove', event => {
    if (drag || selected === null || state.over || event.pointerType === 'touch') return;
    keyboardMode = false; const target = pointerCell(event);
    if (target) showPreview(target.row, target.col);
  });
  board.addEventListener('pointerleave', () => { if (!drag && !keyboardMode) clearPreview(); });
  board.addEventListener('click', event => {
    if (performance.now() < ignoreClickUntil || drag || lock || anyDialog()) return;
    if (selected === null) { setHint('아래 블록을 먼저 선택해 주세요.', false, true); return; }
    keyboardMode = false; const target = pointerCell(event);
    if (target) commit(target.row, target.col);
  });
  document.addEventListener('keydown', event => {
    if (anyDialog() || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!modeScreen.hidden) {
      if (event.key === 'Escape') { event.preventDefault(); returnToTitle(); }
      else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const choices = [$('choose-classic'), $('choose-challenge')], current = choices.indexOf(document.activeElement);
        const next = current < 0 ? (event.key === 'ArrowDown' ? 0 : 1) : 1 - current;
        choices[next].focus({ preventScroll: true });
      }
      return;
    }
    if (gameScreen.hidden) return;
    if (event.key === 'Escape') {
      cleanDrag(); selected = null; hovered = null; keyboardMode = false; cutPicking = false; render(); board.removeAttribute('aria-activedescendant'); return;
    }
    if (event.key === 'Tab' && selected !== null) {
      cleanDrag(); selected = null; hovered = null; keyboardMode = false; renderBoard(); renderTray(); defaultHint(); return;
    }
    if (lock || state.over || drag) return;
    if (event.key.toLowerCase() === 'c') { event.preventDefault(); startCut(); return; }
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      if (cutPicking) openCut(Number(event.key) - 1); else selectSlot(Number(event.key) - 1, true);
      return;
    }
    if (selected === null) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault(); keyboardMode = true;
      const shape = E.getShape(state.tray[selected]);
      if (event.key === 'ArrowUp') cursor.row--;
      if (event.key === 'ArrowDown') cursor.row++;
      if (event.key === 'ArrowLeft') cursor.col--;
      if (event.key === 'ArrowRight') cursor.col++;
      cursor.row = Math.max(0, Math.min(8 - shape.rows, cursor.row)); cursor.col = Math.max(0, Math.min(8 - shape.cols, cursor.col));
      board.focus({ preventScroll: true }); showPreview(cursor.row, cursor.col);
      announce(`${cursor.row + 1}행 ${cursor.col + 1}열, ${E.canPlace(state.board, state.tray[selected], cursor.row, cursor.col) ? '배치 가능' : '배치 불가'}`);
    } else if ((event.key === 'Enter' || event.key === ' ') && document.activeElement === board) {
      event.preventDefault(); commit(cursor.row, cursor.col);
    }
  });
  function showGameOver() {
    if (gameScreen.hidden || !state.over) return;
    if (state.challenge) { if (!anyDialog()) showChallengeResult(); return; }
    $('final-score').textContent = state.score.toLocaleString('ko-KR'); $('final-lines').textContent = state.lines;
    $('final-combo').textContent = `${state.maxCombo}×`;
    $('record-message').textContent = state.score > initialBest ? '새로운 최고 기록이에요!' : `최고 기록 ${best.toLocaleString('ko-KR')}`;
    if (!anyDialog()) { $('gameover-dialog').showModal(); playTone('over'); }
  }
  function activate(next) {
    clearTimeout(endTimer); clearTimeout(unlockTimer); clearTimeout(hintTimer); clearTimeout(gainTimer);
    clearTimeout(cutAnimationTimer); pendingCut = null; cutEdit = null;
    cleanDrag(); document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    state = next; initialBest = best; selected = null; hovered = null; keyboardMode = false; lock = false; cutPicking = false;
    $('effects').replaceChildren(); $('score-gain').textContent = ''; $('score-gain').classList.remove('pop');
    board.removeAttribute('aria-activedescendant'); save(); render(); board.focus({ preventScroll: true });
    const challenge = E.challengeStatus(state);
    announce(challenge ? `${challenge.stage.title}. ${challenge.stage.subtitle} 남은 배치 ${challenge.movesLeft}회.` : '클래식 모드입니다. 블록을 선택하세요.');
    if (state.over) endTimer = setTimeout(showGameOver, 150);
  }
  function restart() {
    activate(state.challenge ? E.newChallenge(state.challenge.id) : E.newGame());
  }
  function switchMode(challenge) {
    if (lock || anyDialog() || challenge === !!state.challenge) return;
    save();
    activate(challenge ? challengeState || E.newChallenge(E.CHALLENGES[unlockedStage()].id) : classicState);
  }
  function showStages() {
    if (lock || anyDialog()) return;
    cancelDrag(); selected = null; cutPicking = false; render();
    const currentIndex = E.CHALLENGES.findIndex(stage => stage.id === state.challenge?.id);
    stagePage = Math.floor(Math.max(0, currentIndex < 0 ? unlockedStage() : currentIndex) / E.CHAPTER_SIZE);
    renderStages(); $('stages-dialog').showModal();
  }
  function renderStages() {
    const list = $('stage-list'); list.replaceChildren();
    const chapter = E.CHAPTERS[stagePage], start = stagePage * E.CHAPTER_SIZE;
    const stages = E.CHALLENGES.slice(start, start + E.CHAPTER_SIZE), unlocked = unlockedStage();
    $('stages-completed').textContent = `${Object.keys(progress).length} / ${E.CHALLENGES.length} 클리어`;
    $('stars-collected').textContent = `★ ${Object.values(progress).reduce((sum, record) => sum + record.stars, 0)} / ${E.CHALLENGES.length * 3}`;
    const chooser = $('chapter-select'); chooser.replaceChildren();
    E.CHAPTERS.forEach((item, index) => {
      const option = document.createElement('option'); option.value = index;
      option.textContent = `${String(item.id).padStart(2, '0')}. ${item.title} · ${item.start}–${item.end}`;
      chooser.append(option);
    });
    chooser.value = stagePage;
    $('chapter-prev').disabled = stagePage === 0;
    $('chapter-next').disabled = stagePage === E.CHAPTERS.length - 1;
    $('chapter-title').textContent = chapter.title;
    $('chapter-difficulty').textContent = chapter.difficulty;
    $('chapter-description').textContent = chapter.description;
    $('chapter-progress').textContent = `${stages.filter(stage => progress[stage.id]).length} / ${stages.length} 클리어 · ★ ${stages.reduce((sum, stage) => sum + (progress[stage.id]?.stars || 0), 0)} / ${stages.length * 3}`;
    $('chapter-position').textContent = `${stagePage + 1} / ${E.CHAPTERS.length} 챕터`;
    stages.forEach((stage, localIndex) => {
      const index = start + localIndex;
      const record = progress[stage.id], current = state.challenge?.id === stage.id;
      const button = document.createElement('button'); button.className = 'stage-card';
      button.id = `stage-card-${index}`;
      button.disabled = index > unlocked; button.classList.toggle('current', current);
      if (current) button.setAttribute('aria-current', 'step');
      const top = document.createElement('span'); top.className = 'stage-card-top';
      const number = document.createElement('span'); number.textContent = `STAGE ${String(index + 1).padStart(3, '0')}`;
      const stars = document.createElement('span'); stars.className = 'stage-stars'; stars.textContent = '★'.repeat(record?.stars || 0) + '☆'.repeat(3 - (record?.stars || 0)); stars.setAttribute('aria-label', `별 ${record?.stars || 0}개`);
      top.append(number, stars);
      const title = document.createElement('strong'); title.textContent = stage.title;
      const goal = document.createElement('span'); goal.className = 'stage-card-goal'; goal.textContent = stage.goals.map(item => `${item.label} ${item.target.toLocaleString('ko-KR')}`).join(' · ');
      const detail = document.createElement('span'); detail.className = 'stage-card-detail'; detail.textContent = `${stage.moves}회 배치 · 컷 ${stage.cuts}회`;
      const action = document.createElement('span'); action.className = 'stage-card-action';
      action.textContent = button.disabled ? '이전 스테이지를 클리어하세요' : current && !state.over ? '이어하기 →' : record ? '다시 도전 →' : '도전하기 →';
      button.append(top, title, goal, detail, action);
      button.addEventListener('click', () => {
        if (index > unlockedStage()) return;
        save(); activate(current && !state.over ? state : E.newChallenge(stage.id));
      });
      list.append(button);
    });
    list.scrollTop = 0;
  }
  function changeChapter(page) {
    stagePage = Math.max(0, Math.min(E.CHAPTERS.length - 1, page));
    renderStages(); announce(`${E.CHAPTERS[stagePage].title}. ${$('chapter-progress').textContent}`);
  }
  function jumpToStage(index) {
    changeChapter(Math.floor(index / E.CHAPTER_SIZE));
    const button = $(`stage-card-${index}`);
    button?.focus({ preventScroll: true }); button?.scrollIntoView({ block: 'nearest' });
  }
  function showChallengeResult() {
    const result = E.challengeStatus(state);
    if (!result || result.status === 'playing') return;
    const won = result.status === 'won', index = E.CHALLENGES.indexOf(result.stage), last = index === E.CHALLENGES.length - 1;
    const chapterEnd = (index + 1) % E.CHAPTER_SIZE === 0;
    $('challenge-result-dialog').classList.toggle('success', won);
    $('challenge-result-eyebrow').textContent = won ? last ? 'ALL STAGES CLEAR' : chapterEnd ? 'CHAPTER CLEAR' : 'STAGE CLEAR' : 'TRY AGAIN';
    $('challenge-result-title').textContent = won ? last ? '200번째 빛을 완성했어요!' : chapterEnd ? '챕터 클리어!' : '스테이지 클리어!' : '한 번 더 도전해 볼까요?';
    $('result-stars').textContent = won ? '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars) : '↻';
    $('result-stars').setAttribute('aria-label', won ? `별 ${result.stars}개 획득` : '다시 도전');
    $('challenge-result-message').textContent = won ? last ? `${E.CHALLENGES.length}개의 도전을 모두 완성했어요. 모든 스테이지에서 별 3개에 도전해 보세요.` : chapterEnd ? `${E.CHAPTERS[result.stage.chapter - 1].title} 완료! 다음 챕터가 열렸어요.` : `${result.stage.title} 성공! 다음 스테이지가 열렸어요.` : result.reason === 'moves' ? '배치 횟수를 모두 사용했어요. 같은 보드와 블록으로 다시 도전할 수 있어요.' : '남은 컷으로도 놓을 수 있는 조각이 없어요. 배치 순서를 바꿔보세요.';
    renderGoals($('result-goals'), result.goals);
    $('result-moves').textContent = `${state.moves} / ${result.stage.moves}회`;
    $('result-score').textContent = state.score.toLocaleString('ko-KR');
    $('star-guide').textContent = won ? `★★★ ${result.stage.par}회 이내 · ★★ ${Math.min(result.stage.moves, result.stage.par + 2)}회 이내 · 컷은 배치 횟수에서 제외` : result.stage.hint;
    $('challenge-next').textContent = won ? last ? '전체 스테이지 보기' : chapterEnd ? '다음 챕터로 →' : '다음 스테이지 →' : '다시 도전';
    $('challenge-retry').hidden = !won;
    $('challenge-result-dialog').showModal(); playTone(won ? 'clear' : 'over');
    announce(won ? `${result.stage.title} 클리어. 별 ${result.stars}개 획득.` : $('challenge-result-message').textContent);
  }
  function showScreen(screen) {
    [titleScreen, modeScreen, gameScreen].forEach(item => { item.hidden = item !== screen; item.inert = item !== screen; });
    window.scrollTo(0, 0);
  }
  function renderModeSelection() {
    const stars = Object.values(progress).reduce((sum, record) => sum + record.stars, 0);
    $('classic-choice-record').textContent = `${best.toLocaleString('ko-KR')}점`;
    $('classic-choice-status').textContent = !classicState.over && classicState.moves > 0 ? `진행 중 · ${classicState.score.toLocaleString('ko-KR')}점` : `레이저 컷 ${E.CUTS_PER_GAME}회`;
    $('classic-choice-action').textContent = classicState.over ? '결과 보기' : classicState.moves > 0 ? '계속하기' : '시작';
    $('choice-stage-total').textContent = `${E.CHALLENGES.length}개 스테이지`;
    $('challenge-choice-record').textContent = `${Object.keys(progress).length} / ${E.CHALLENGES.length}`;
    $('challenge-choice-status').textContent = `★ ${stars} / ${E.CHALLENGES.length * 3} · ${E.CHAPTERS.length}개 챕터`;
    $('challenge-choice-action').textContent = challengeState?.over ? '결과 보기' : challengeState?.moves > 0 ? '이어하기' : '도전';
  }
  function showModeSelection() {
    if (anyDialog()) return;
    clearTimeout(endTimer); cancelDrag(); save();
    selected = null; hovered = null; keyboardMode = false; cutPicking = false;
    renderModeSelection(); showScreen(modeScreen);
    $('mode-select-heading').focus({ preventScroll: true });
    announce('클래식 또는 챌린지 모드를 선택하세요. 진행 중인 플레이는 각각 저장되어 있어요.');
  }
  function enterGame(challenge) {
    if (modeScreen.hidden || anyDialog()) return;
    save();
    const next = challenge ? challengeState || E.newChallenge(E.CHALLENGES[unlockedStage()].id) : classicState;
    showScreen(gameScreen); activate(next);
  }
  function returnToTitle() {
    if (anyDialog()) return;
    clearTimeout(endTimer); showScreen(titleScreen);
    $('start-game-button').focus({ preventScroll: true });
    announce('네온핏 타이틀 화면입니다. 게임 시작을 누르면 플레이 모드를 선택할 수 있어요.');
  }
  const showHelp = () => { cancelDrag(); $('rules-dialog').showModal(); };
  $('start-game-button').addEventListener('click', showModeSelection);
  $('mode-home-button').addEventListener('click', showModeSelection);
  $('mode-title-button').addEventListener('click', returnToTitle);
  $('choose-classic').addEventListener('click', () => enterGame(false));
  $('choose-challenge').addEventListener('click', () => enterGame(true));
  $('mode-help-button').addEventListener('click', showHelp);
  $('title-help-button').addEventListener('click', showHelp);
  $('help-button').addEventListener('click', showHelp);
  $('sound-button').addEventListener('click', () => { sound = !sound; write(SOUND_KEY, String(sound)); updateSound(); if (sound) playTone('place'); });
  $('new-game-button').addEventListener('click', () => {
    if (lock || anyDialog()) return;
    cancelDrag();
    const cutLimit = state.challenge ? E.challengeStatus(state).stage.cuts : E.CUTS_PER_GAME;
    if (state.over || (state.moves === 0 && state.cutsLeft === cutLimit)) restart();
    else {
      $('restart-title').textContent = state.challenge ? '같은 퍼즐에 다시 도전할까요?' : '새롭게 시작할까요?';
      $('restart-description').textContent = state.challenge ? '현재 도전은 초기화되고, 획득한 별과 클리어 기록은 그대로 남아요.' : '현재 플레이는 초기화되고, 최고 기록은 그대로 남아요.';
      $('confirm-restart').textContent = state.challenge ? '다시 도전' : '새 게임 시작';
      $('restart-dialog').showModal();
    }
  });
  $('classic-mode').addEventListener('click', () => switchMode(false));
  $('challenge-mode').addEventListener('click', () => switchMode(true));
  $('stage-select-button').addEventListener('click', showStages);
  $('chapter-prev').addEventListener('click', () => changeChapter(stagePage - 1));
  $('chapter-next').addEventListener('click', () => changeChapter(stagePage + 1));
  $('chapter-select').addEventListener('change', event => changeChapter(Number(event.target.value)));
  $('go-current-stage').addEventListener('click', () => jumpToStage(Math.max(0, E.CHALLENGES.findIndex(stage => stage.id === state.challenge?.id))));
  $('go-next-stage').addEventListener('click', () => jumpToStage(unlockedStage()));
  $('challenge-retry').addEventListener('click', restart);
  $('challenge-stages').addEventListener('click', () => { $('challenge-result-dialog').close(); showStages(); });
  $('challenge-next').addEventListener('click', () => {
    const result = E.challengeStatus(state), index = E.CHALLENGES.indexOf(result.stage);
    if (result.status !== 'won') restart();
    else if (index < E.CHALLENGES.length - 1) activate(E.newChallenge(E.CHALLENGES[index + 1].id));
    else { $('challenge-result-dialog').close(); showStages(); }
  });
  $('confirm-restart').addEventListener('click', restart); $('play-again').addEventListener('click', restart);
  $('cut-button').addEventListener('click', startCut); $('confirm-cut').addEventListener('click', confirmCut);
  $('cut-dialog').addEventListener('close', () => {
    if (pendingCut) finishCut();
    else if (cutEdit) { cutEdit = null; selected = null; hovered = null; render(); }
  });
  document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) dialog.close();
  }));
  // A help dialog can cover the delayed result; show it once help is dismissed.
  $('rules-dialog').addEventListener('close', () => { if (state.over && !anyDialog()) showGameOver(); });
  $('challenge-total').textContent = `${E.CHALLENGES.length} STAGES`;
  save(); render(); updateSound();
})();
