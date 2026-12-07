(() => {
  'use strict';
  const E = window.BlockEngine;
  const A = window.NeonAds, P = window.NeonAdPolicy;
  document.body.classList.toggle('native-ads', A.supported);
  const I = window.NeonI18n, t = I.t, formatNumber = I.number;
  const $ = id => document.getElementById(id);
  const board = $('board'), tray = $('tray'), ghost = $('drag-ghost');
  const titleScreen = $('title-screen'), modeScreen = $('mode-select-screen'), gameScreen = $('game-screen');
  const boardWrap = board.parentElement, boardSpace = boardWrap.parentElement;
  gameScreen.querySelector('.site-header').prepend(gameScreen.querySelector('.scoreboard'));
  let trayPage = 0; const TRAY_PAGE_SIZE = 3;
  const compactPieces = () => matchMedia('(max-width:599px) and (max-height:420px)').matches;
  const V = window.NeonViewport;
  const SAVE_KEY = 'block-blaster.game.v1', BEST_KEY = 'block-blaster.best.v1', SOUND_KEY = 'block-blaster.sound.v1';
  const MODE_KEY = 'block-blaster.mode.v1';
  const DIFFICULTY_KEY = 'block-blaster.difficulty.v1';
  const challengeKeys = { original: 'block-blaster.challenge.v1', easy: 'block-blaster.challenge.easy.v1' };
  const recordKeys = { original: 'block-blaster.progress.v1', easy: 'block-blaster.progress.easy.v1' };
  const difficultyNames = { easy: '쉬움', original: '오리지널' };
  const colorNames = ['', '보라', '시안', '핑크', '라벤더', '파랑', '민트'];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let storageAvailable = true;
  const read = key => { try { return localStorage.getItem(key); } catch { storageAvailable = false; return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch { storageAvailable = false; } };
  const readJSON = key => { try { return JSON.parse(read(key)); } catch { return null; } };
  const AD_POLICY_KEY = 'neon-fit.ad-policy.v1';
  let adPolicy = P.restore(readJSON(AD_POLICY_KEY)), adBusy = false;
  // This button also makes a recoverable game-over an explicit, optional choice.
  const resultReward = document.createElement('button');
  resultReward.id = 'result-reward-cut'; resultReward.className = 'reward-cut-button'; resultReward.hidden = true;
  $('play-again').before(resultReward);
  const resultAdNote = document.createElement('p');
  resultAdNote.className = 'ad-note'; resultAdNote.id = 'result-ad-note'; resultAdNote.hidden = true;
  $('gameover-dialog').querySelector('.dialog-body').append(resultAdNote);
  function readRecords(level) {
    const saved = readJSON(recordKeys[level]), records = {};
    for (const stage of E.CHALLENGE_TRACKS[level].stages) {
      const record = saved?.[stage.id];
      if (record && Number.isInteger(record.stars) && record.stars >= 1 && record.stars <= 3 &&
        Number.isSafeInteger(record.moves) && record.moves > 0 &&
        Number.isSafeInteger(record.score) && record.score >= 0) records[stage.id] = record;
    }
    return records;
  }
  const progress = { ...readRecords('original'), ...readRecords('easy') };
  function unlockedStage(level = difficulty) {
    return E.unlockedChallenge(progress, level);
  }
  let STAGES_PER_PAGE = 4;
  let stagePage = 0, stageCardPage = 0;
  let best = Math.max(0, Number(read(BEST_KEY)) || 0);
  if (!Number.isSafeInteger(best)) best = 0;
  let sound = read(SOUND_KEY) === 'true', state, selected = null, cursor = { row: 0, col: 0 };
  let keyboardMode = false, drag = null, hovered = null, lock = false, ignoreClickUntil = 0;
  let cutPicking = false, cutEdit = null, pendingCut = null, cutAnimationTimer;
  let audioContext, hintTimer, endTimer, gainTimer, unlockTimer, initialBest = best;
  let classicState = E.restore(readJSON(SAVE_KEY));
  if (!classicState || classicState.challenge) classicState = E.newGame();
  const challengeStates = {};
  const updatedStageIds = new Set();
  for (const [level, key] of Object.entries(challengeKeys)) {
    const saved = readJSON(key), restored = E.restore(saved);
    if (!restored?.challenge) continue;
    const index = E.CHALLENGE_TRACKS[level].stages.findIndex(stage => stage.id === restored.challenge.id);
    if (index < 0 || index > unlockedStage(level)) continue;
    challengeStates[level] = restored;
    if (saved.challenge.revision !== restored.challenge.revision) updatedStageIds.add(restored.challenge.id);
  }
  const lastDifficulty = read(DIFFICULTY_KEY);
  const hasOriginalProgress = challengeStates.original || E.CHALLENGE_TRACKS.original.stages.some(stage => progress[stage.id]);
  let difficulty = Object.hasOwn(challengeKeys, lastDifficulty) ? lastDifficulty : (hasOriginalProgress ? 'original' : 'easy');
  function currentTrack() { return E.CHALLENGE_TRACKS[difficulty]; }
  function resumeChallenge(level) {
    return challengeStates[level] || E.newChallenge(E.CHALLENGE_TRACKS[level].stages[unlockedStage(level)].id);
  }
  best = Math.max(best, classicState.score);
  state = read(MODE_KEY) === 'challenge' ? resumeChallenge(difficulty) : classicState;
  const cells = [], previewCells = new Set(), boardValues = [];
  let boardLanguage = '', dragFrame = 0, dragPoint = null;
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
  function scheduleBoardFit() { V.schedule(); }
  function fitGameBoard() {
    if (!gameScreen.hidden && !drag) {
      const size = Math.max(1, Math.floor(Math.min(boardSpace.clientWidth, boardSpace.clientHeight))) + 'px';
      if (gameScreen.style.getPropertyValue('--fit-board-size') !== size) gameScreen.style.setProperty('--fit-board-size', size);
    }
    if ($('cut-dialog').open) {
      const grid = $('cut-grid'), editor = grid.parentElement, style = getComputedStyle(editor);
      const rows = Number(grid.style.getPropertyValue('--rows')), cols = Number(grid.style.getPropertyValue('--cols'));
      const gap = 12, width = editor.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24;
      const height = editor.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 16;
      const unit = Math.max(6, Math.floor(Math.min(40, (width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows)));
      grid.style.setProperty('--cut-unit', unit + 'px'); grid.style.setProperty('--cut-gap', gap + 'px');
    }
    const list = $('stage-list');
    if ($('stages-dialog').open && list.clientHeight) {
      const columns = list.clientWidth < 270 ? 1 : 2;
      const rows = Math.max(1, Math.min(2, Math.floor((list.clientHeight + 8) / (innerHeight <= 450 ? 104 : 168))));
      list.style.setProperty('--stage-columns', columns); list.style.setProperty('--stage-rows', rows);
      const count = columns * rows;
      if (count !== STAGES_PER_PAGE) {
        const current = Array.from(list.children).findIndex(card => card.classList.contains('current'));
        const anchor = stageCardPage * STAGES_PER_PAGE + Math.max(0, current);
        STAGES_PER_PAGE = count; stageCardPage = Math.floor(anchor / count); renderStages();
      }
    }
  }
  V.beforeFit(fitGameBoard);
  function save() {
    ensureRoundId(state);
    if (state.challenge) {
      const result = E.challengeStatus(state);
      difficulty = result.stage.difficulty;
      challengeStates[difficulty] = state;
      if (result.status === 'won') {
        const records = readRecords(difficulty);
        const old = records[result.stage.id] || progress[result.stage.id];
        progress[result.stage.id] = { stars: Math.max(old?.stars || 0, result.stars),
          moves: Math.min(old?.moves ?? Infinity, state.moves), score: Math.max(old?.score || 0, state.score) };
        records[result.stage.id] = progress[result.stage.id];
        write(recordKeys[difficulty], JSON.stringify(records));
      }
      write(challengeKeys[difficulty], JSON.stringify(state));
      write(DIFFICULTY_KEY, difficulty);
    } else {
      classicState = state; write(SAVE_KEY, JSON.stringify(state)); write(BEST_KEY, String(best));
    }
    write(MODE_KEY, state.challenge ? 'challenge' : 'classic');
    $('save-warning').hidden = storageAvailable;
    $('save-warning').textContent = storageAvailable ? '' : t('저장소를 사용할 수 없어 새로고침하면 기록이 사라질 수 있어요.');
  }
  function ensureRoundId(game) {
    if (!game.adRoundId) game.adRoundId = window.crypto?.randomUUID?.() || `round_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  }
  function setAdBusy(value) {
    adBusy = value;
    [titleScreen, modeScreen, gameScreen].forEach(screen => { screen.inert = value || screen.hidden; });
    document.querySelectorAll('dialog').forEach(dialog => { dialog.inert = value; });
  }
  function renderAds() {
    const eligible = A.supported && E.canRewardCut(state);
    const button = $('reward-cut-button'), note = $('reward-cut-note');
    button.hidden = !eligible || state.over;
    gameScreen.classList.toggle('ad-offer-visible', !button.hidden);
    note.hidden = button.hidden;
    resultReward.hidden = !eligible || !state.over;
    resultAdNote.hidden = resultReward.hidden;
    const label = adBusy ? t('광고 여는 중…') : t('광고 보고 자르기 +1회');
    button.querySelector('span:last-child').textContent = label;
    resultReward.textContent = label;
    button.disabled = resultReward.disabled = adBusy || !A.status.rewardedReady;
    const message = A.status.rewardedReady ? t('한 판에 한 번 사용할 수 있어요.') : t('지금은 광고를 사용할 수 없어요. 잠시 후 다시 확인해 주세요.');
    note.textContent = resultAdNote.textContent = message;
    $('ad-privacy-button').hidden = !A.supported || !A.status.privacyRequired;
    scheduleBoardFit();
  }
  function receiveAdReward(receipt) {
    if (!receipt || typeof receipt.roundId !== 'string' || typeof receipt.token !== 'string') return;
    const current = !state.challenge && state.adRoundId === receipt.roundId;
    const original = current ? state : classicState;
    if (original.adRoundId !== receipt.roundId) {
      // The old round was deliberately replaced; never credit a different game.
      A.acknowledge(receipt.token); return;
    }
    const next = E.rewardCut(original);
    if (next) {
      classicState = next;
      if (current) {
        state = next; save();
        $('gameover-dialog').close(); selected = null; hovered = null; cutPicking = false;
        render(); setHint(t('자르기 1회를 받았어요!'), false, true);
        announce(t('자르기 1회를 받았어요!'));
      } else write(SAVE_KEY, JSON.stringify(next));
    }
    const saved = readJSON(SAVE_KEY);
    // Do not discard the native receipt until the updated round is saved.
    if (saved?.adRoundId === receipt.roundId && saved.rewardedCutUsed) A.acknowledge(receipt.token);
  }
  async function watchForCut() {
    if (adBusy || lock || !A.supported || !A.status.rewardedReady || !E.canRewardCut(state)) return;
    cancelDrag(); save();
    setAdBusy(true); renderAds();
    try {
      const result = await A.reward(state.adRoundId);
      if (result.status === 'unavailable') announce(t('광고를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'));
      else if (result.status === 'dismissed') announce(t('보상을 받으려면 광고 시청을 완료해 주세요.'));
    } finally { setAdBusy(false); renderAds(); }
  }
  A.on('status', renderAds);
  A.on('reward', receiveAdReward);
  function saveAdPolicy(next) {
    adPolicy = next;
    write(AD_POLICY_KEY, JSON.stringify(next));
  }
  function updateSound() {
    const b = $('sound-button');
    b.setAttribute('aria-pressed', String(sound));
    b.setAttribute('aria-label', sound ? t('효과음 끄기') : t('효과음 켜기')); b.title = b.getAttribute('aria-label');
    b.querySelector('use').setAttribute('href', sound ? '#i-volume' : '#i-muted');
    $('sound-state').textContent = sound ? t('켜짐') : t('꺼짐');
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
    clearPreview();
    const language = document.documentElement.lang;
    cells.forEach((cell, i) => {
      const r = Math.floor(i / E.SIZE), c = i % E.SIZE, value = state.board[r][c];
      const classes = value ? `cell filled color-${value}` : 'cell';
      if (cell.className !== classes) cell.className = classes;
      if (boardValues[i] !== value || boardLanguage !== language) {
        cell.setAttribute('aria-label', t('{row}행 {col}열, {cell}', { row: r + 1, col: c + 1, cell: value ? t('{color} 블록', { color: t(colorNames[value]) }) : t('빈칸') }));
        boardValues[i] = value;
      }
      if (cell.getAttribute('aria-selected') !== 'false') cell.setAttribute('aria-selected', 'false');
    });
    boardLanguage = language;
    $('board-welcome').classList.toggle('hidden', !!state.challenge || state.moves > 0 || selected !== null);
  }
  function renderTray() {
    $('pieces-toggle').textContent = t(gameScreen.dataset.showPieces === 'true' ? '게임판' : '블록 선택');
    const activeSlot = document.activeElement?.dataset?.slot;
    tray.replaceChildren();
    tray.classList.toggle('expanded', state.tray.length > 3);
    tray.classList.toggle('cut-picking', cutPicking);
    const slots = state.tray.map((piece, i) => ({piece, i})).filter(item => item.piece || state.tray.length <= 3);
    const count = Math.max(1, Math.ceil(slots.length / TRAY_PAGE_SIZE)); trayPage = Math.min(trayPage, count - 1);
    $('tray-prev').hidden = $('tray-next').hidden = count === 1;
    $('tray-prev').disabled = trayPage === 0; $('tray-next').disabled = trayPage === count - 1;
    slots.slice(trayPage * TRAY_PAGE_SIZE, (trayPage + 1) * TRAY_PAGE_SIZE).forEach(({piece, i}) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'tray-slot'; button.dataset.slot = i;
      if (!piece) { button.disabled = true; button.classList.add('used'); button.setAttribute('aria-label', t('{slot}번 블록 사용 완료', { slot: i + 1 })); }
      else {
        const shape = E.getShape(piece), fits = E.placements(state.board, piece).length > 0;
        button.setAttribute('aria-label', t('{slot}번 {color} 블록, {rows}행 {cols}열 모양 {cells}칸{warning}', { slot: i + 1, color: t(colorNames[piece.color]), rows: shape.rows, cols: shape.cols, cells: shape.cells.length, warning: fits ? '' : t(', 현재 공간 부족') }));
        button.setAttribute('aria-pressed', String(selected === i));
        button.classList.toggle('selected', selected === i); button.classList.toggle('unavailable', !fits);
        button.classList.toggle('cut-ready', cutPicking && E.cutOptions(piece).length > 0);
        button.classList.toggle('fragment-slot', piece.shape === 'custom');
        button.disabled = state.over;
        const number = document.createElement('span'); number.className = 'slot-number'; number.textContent = i + 1; number.setAttribute('aria-hidden', 'true');
        button.append(number, pieceElement(piece));
        if (!fits) {
          const label = document.createElement('span'); label.className = 'tray-unavailable-label';
          label.textContent = t('공간 부족'); label.setAttribute('aria-hidden', 'true');
          button.append(label);
        }
      }
      tray.append(button);
    });
    if (activeSlot !== undefined) tray.querySelector(`[data-slot="${activeSlot}"]:not(:disabled)`)?.focus({ preventScroll: true });
    const left = state.tray.filter(Boolean).length;
    $('tray-count').textContent = count > 1 ? t('{count}개 남음', {count:left}) + ' · ' + (trayPage + 1) + ' / ' + count : t('{count}개 남음', {count:left});
  }
  function nextCutHint() {
    return t('다음 자르기까지 {points}점', { points: formatNumber(E.pointsToNextCut(state.cutProgress)) });
  }
  function renderStats() {
    $('score').textContent = formatNumber(state.score);
    $('best-score').textContent = formatNumber(state.challenge ? progress[state.challenge.id]?.score || 0 : best);
    $('best-label').textContent = state.challenge ? t('클리어 최고점') : t('최고 기록');
    $('combo-value').textContent = `×${state.combo}`;
    $('combo-badge').classList.toggle('active', state.combo > 0);
    $('combo-badge').setAttribute('aria-label', t('현재 콤보 {count}', { count: state.combo }));
    const cutButton = $('cut-button');
    const noCuts = state.challenge && E.challengeStatus(state).stage.cuts === 0;
    $('cuts-left').textContent = state.cutsLeft;
    $('cuts-total').textContent = state.challenge ? ` / ${E.challengeStatus(state).stage.cuts}` : t('회');
    $('cut-button-label').textContent = noCuts ? t('컷 없이 도전') : cutPicking ? t('선택 취소') : t('블록 자르기');
    cutButton.disabled = !E.canCut(state) || state.over;
    cutButton.classList.toggle('picking', cutPicking);
    cutButton.classList.toggle('rescue', !state.over && !E.hasMoves(state.board, state.tray));
    cutButton.setAttribute('aria-pressed', String(cutPicking));
    cutButton.setAttribute('aria-label', noCuts ? t('컷 없이 도전하는 스테이지') : t('{action}, {count}회 남음', { action: cutPicking ? t('자를 블록 선택 취소') : t('블록 자르기'), count: state.cutsLeft }));
    if (state.challenge) {
      cutButton.title = noCuts ? t('이 스테이지는 자르기 없이 도전해요.') : t('블록 자르기 (C)');
    } else {
      cutButton.title = t('블록 자르기 (C)') + ' · ' + nextCutHint();
    }
  }
  function setHint(message, warning = false, temporary = false) {
    clearTimeout(hintTimer);
    $('game-hint').textContent = message;
    $('game-hint').hidden = !message;
    $('game-hint').classList.toggle('warning', warning);
    if (temporary) hintTimer = setTimeout(defaultHint, 2400);
  }
  function defaultHint() {
    const challenge = E.challengeStatus(state);
    if (state.over && challenge) return setHint(challenge.status === 'won' ? t('챌린지 성공! 다음 스테이지에 도전해 보세요.') : challenge.reason === 'moves' ? t('배치 횟수를 모두 사용했어요. 다시 도전해 보세요.') : t('더 놓을 수 있는 블록이 없어요. 다시 도전해 보세요.'), challenge.status !== 'won');
    if (state.over) return setHint(t('놓을 공간이 없어요. 새 게임으로 다시 도전하세요.'), true);
    if (cutPicking) return setHint(t('아래에서 자를 블록을 고르세요 · Esc로 취소'));
    if (!E.hasMoves(state.board, state.tray)) return setHint(t('아직 끝이 아니에요! 블록을 잘라 공간에 맞춰보세요.'), true);
    setHint(!state.challenge && $('reward-cut-button').hidden ? nextCutHint() : '');
  }
  function goalAction(goal, compact = false) {
    const count = formatNumber(goal.target);
    switch (goal.metric) {
      case 'lines': return compact ? t('누적 {count}줄', { count }) : goal.target === 1 ? t('한 줄 지우기') : t('줄 {count}개 지우기', { count });
      case 'maxBurst': return compact ? t('동시 {count}줄', { count }) : t('한 번에 {count}줄 지우기', { count });
      case 'maxCombo': return compact ? t('{count}배 콤보', { count }) : t('콤보 {count}배 만들기', { count });
      case 'score': return compact ? t('{count}점', { count }) : t('총 {count}점 얻기', { count });
      case 'allClears': return compact ? t('전체 비우기') : t('보드의 블록 모두 지우기');
    }
  }
  function objectiveText(result) {
    if (result.status === 'won') return t('모든 목표를 달성했어요.');
    const goals = result.goals.filter(goal => goal.value < goal.target).map(goal => {
      if (goal.metric === 'lines' && goal.value > 0) {
        const left = goal.target - goal.value;
        return left === 1 ? t('한 줄 더 지우기') : t('줄 {count}개 더 지우기', { count: left });
      }
      return goalAction(goal, result.goals.length >= 3);
    }).join(' · ');
    return result.status === 'failed' ? t('남은 목표 · {goals}', { goals }) : t('{moves}회 안에 {goals}', { moves: result.movesLeft, goals });
  }
  function renderChallenge() {
    const result = E.challengeStatus(state), active = !!result;
    document.body.classList.toggle('challenge-mode', active);
    $('challenge-panel').hidden = !active;
    $('new-game-button').setAttribute('aria-label', active ? t('다시 도전') : t('새 게임'));
    $('new-game-button').title = active ? t('다시 도전') : t('새 게임');
    $('restart-option-label').textContent = active ? t('다시 도전') : t('새 게임');
    if (!result) return;
    const { stage, goals, movesLeft } = result;
    $('stage-number').textContent = `${t(difficultyNames[stage.difficulty])} · STAGE ${String(stage.number).padStart(3, '0')} / ${currentTrack().stages.length}`;
    $('stage-title').textContent = t(stage.title);
    $('moves-left').textContent = movesLeft; $('moves-total').textContent = t('/ {count}회', { count: stage.moves });
    $('moves-counter').classList.toggle('low', movesLeft <= 2 && result.status !== 'won');
    $('objective-text').textContent = objectiveText(result);
    $('challenge-update-note').hidden = state.moves > 0 || !updatedStageIds.has(stage.id);
    renderGoals($('challenge-goals'), goals);
  }
  function renderGoals(container, goals) {
    container.replaceChildren();
    goals.forEach(goal => {
      const item = document.createElement('div'); item.className = 'mission-goal';
      const complete = goal.value >= goal.target; item.classList.toggle('complete', complete);
      const label = document.createElement('span'); label.textContent = `${complete ? '✓ ' : ''}${t(goal.label)}`;
      const value = document.createElement('strong'); value.textContent = `${formatNumber(goal.value)} / ${formatNumber(goal.target)}`;
      const bar = document.createElement('progress'); bar.max = goal.target; bar.value = Math.min(goal.value, goal.target); bar.setAttribute('aria-label', t(goal.label));
      item.append(label, value, bar); container.append(item);
    });
  }
  function render() { renderBoard(); renderTray(); renderStats(); renderChallenge(); renderAds(); defaultHint(); }
  function selectSlot(slot, keyboard = false) {
    if (lock || state.over || !state.tray[slot] || anyDialog()) return false;
    gameScreen.dataset.showPieces = 'false';
    if (keyboard) trayPage = Math.floor(state.tray.map((piece, i) => ({piece,i})).filter(item => item.piece || state.tray.length <= 3).findIndex(item => item.i === slot) / TRAY_PAGE_SIZE);
    selected = slot; keyboardMode = keyboard; hovered = null;
    renderBoard(); renderTray(); defaultHint();
    const available = E.placements(state.board, state.tray[slot]);
    if (!available.length) setHint(state.cutsLeft ? t('공간이 부족해요. ‘블록 자르기’로 모양을 바꿔보세요.') : t('지금은 놓을 공간이 없어요. 다른 블록으로 줄을 비워보세요.'), true);
    if (keyboard) {
      const [r, c] = available[0] || [0, 0]; cursor = { row: r, col: c };
      board.focus({ preventScroll: true }); showPreview(r, c);
    }
    announce(t('{slot}번 블록 선택. {message}', { slot: slot + 1, message: available.length ? t('보드에 배치하세요.') : t('현재 놓을 공간이 없습니다.') }));
    return true;
  }
  function startCut() {
    if (lock || state.over || anyDialog() || !E.canCut(state)) return;
    cleanDrag(); clearPreview();
    if (cutPicking) { cutPicking = false; render(); return; }
    if (selected !== null && E.cutOptions(state.tray[selected]).length > 0) { openCut(selected); return; }
    selected = null; cutPicking = true; keyboardMode = false; render();
    gameScreen.dataset.showPieces = 'true'; $('pieces-toggle').textContent = t('게임판'); scheduleBoardFit();
    announce(t('자를 블록을 선택하세요. 남은 컷 {count}회입니다.', { count: state.cutsLeft }));
  }
  function openCut(slot) {
    const piece = state.tray[slot], shape = E.getShape(piece);
    if (lock || state.over || anyDialog() || !E.canCut(state) || !shape) return;
    const options = E.cutOptions(piece);
    if (!options.length) { setHint(t('이 블록에는 두 조각으로 나눌 연결선이 없어요.'), true, true); return; }
    cleanDrag(); cutPicking = false; selected = slot; hovered = null; keyboardMode = false;
    $('cut-dialog').dataset.shapeLayout = shape.cols > shape.rows ? 'wide' : 'tall';
    delete $('cut-dialog').dataset.preview;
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
      const unit = axis === 'vertical' ? t('열') : t('행');
      const sizes = pieces.map(part => E.getShape(part).cells.length);
      const label = t('{at}{unit}과 {next}{unit} 사이 연결선: {first}칸과 {second}칸으로 나누기', { at, next: at + 1, unit, first: sizes[0], second: sizes[1] });
      seam.setAttribute('aria-label', label); seam.title = label;
      const spark = document.createElement('span'); spark.className = 'laser-spark'; spark.setAttribute('aria-hidden', 'true'); seam.append(spark);
      seam.addEventListener('click', () => previewCut(axis, at)); grid.append(seam);
    });
    const prompt = document.createElement('p'); prompt.textContent = t('블록 사이의 점선을 선택하세요.');
    $('cut-preview').replaceChildren(prompt);
    $('cut-piece-count').textContent = t('미리보기');
    $('cut-cost').textContent = t('남은 컷 {count}회 · 확정할 때만 1회 사용해요.', { count: state.cutsLeft });
    $('cut-cost').classList.remove('warning');
    $('confirm-cut').disabled = true; $('cut-dialog').showModal();
  }
  function previewCut(axis, at) {
    if (!cutEdit || pendingCut) return;
    const pieces = E.splitPiece(state.tray[cutEdit.slot], axis, at);
    if (!pieces) return;
    $('cut-dialog').dataset.preview = 'true';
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
      const side = axis === 'vertical' ? [t('왼쪽'), t('오른쪽')][index] : [t('위'), t('아래')][index];
      const label = document.createElement('span'); label.textContent = `${side} · ${t('{count}칸', { count: E.getShape(piece).cells.length })}`;
      part.append(pieceElement(piece, 17), label); preview.append(part);
    });
    const total = pieces.reduce((sum, piece) => sum + E.getShape(piece).cells.length, 0);
    $('cut-piece-count').textContent = t('{parts} · 총 {total}칸', { parts: pieces.map(piece => t('{count}칸', { count: E.getShape(piece).cells.length })).join(' + '), total });
    const endsGame = E.cut(state, cutEdit.slot, axis, at)?.state.over;
    $('cut-cost').classList.toggle('warning', !!endsGame);
    $('cut-cost').textContent = endsGame ? t('이 위치로 자르면 가능한 수가 없어 게임이 끝나요.') : t('남은 컷 {count}회 · 확정할 때만 1회 사용해요.', { count: state.cutsLeft });
    $('confirm-cut').disabled = false;
    announce(t('{parts} 블록으로 나뉩니다. 확정하면 컷 한 번을 사용합니다.', { parts: pieces.map(piece => t('{count}칸', { count: E.getShape(piece).cells.length })).join(', ') }));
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
    if (!state.over) setHint(t('두 조각으로 나눴어요! 각 조각을 따로 놓아보세요.'), false, true);
    announce(t('{pieces}조각으로 잘랐습니다. 남은 컷 {count}회.', { pieces: result.pieces.length, count: state.cutsLeft }));
    tray.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    if (state.over) { clearTimeout(endTimer); endTimer = setTimeout(showGameOver, 330); }
  }
  function clearPreview() {
    // A pointer move only touches the previous preview, not all 64 tiles and
    // their translated accessibility labels.
    previewCells.forEach(cell => {
      const value = state.board[Number(cell.dataset.row)][Number(cell.dataset.col)];
      cell.className = value ? `cell filled color-${value}` : 'cell';
      if (cell.getAttribute('aria-selected') !== 'false') cell.setAttribute('aria-selected', 'false');
    });
    previewCells.clear(); hovered = null; board.removeAttribute('aria-activedescendant');
  }
  function showPreview(row, col) {
    if (selected === null || !state.tray[selected]) return;
    if (hovered && hovered.row === row && hovered.col === col) return;
    clearPreview(); hovered = { row, col };
    const piece = state.tray[selected], shape = E.getShape(piece);
    const valid = E.canPlace(state.board, piece, row, col);
    shape.cells.forEach(([r, c]) => {
      if (r + row < 0 || r + row >= 8 || c + col < 0 || c + col >= 8) return;
      const cell = cellAt(r + row, c + col);
      previewCells.add(cell);
      if (!state.board[r + row][c + col]) cell.classList.add(`color-${piece.color}`);
      cell.classList.add(valid ? 'preview' : 'invalid'); cell.setAttribute('aria-selected', 'true');
    });
    if (valid) E.preview(state.board, piece, row, col).cells.forEach(([r, c]) => {
      const cell = cellAt(r, c); previewCells.add(cell); cell.classList.add('will-clear');
    });
    if (keyboardMode && row >= 0 && row < 8 && col >= 0 && col < 8) {
      const cell = cellAt(row, col); previewCells.add(cell);
      cell.classList.add('keyboard-target'); board.setAttribute('aria-activedescendant', `cell-${row}-${col}`);
    }
  }
  function celebrate(result) {
    const effects = $('effects'); effects.replaceChildren();
    if (reduceMotion) return;
    const bounds = effects.getBoundingClientRect();
    const scaleX = bounds.width / effects.clientWidth, scaleY = bounds.height / effects.clientHeight;
    // Read geometry together before inserting animated elements. Interleaving
    // each tile's layout read with a DOM write forced repeated layouts on phones.
    const rects = new Map();
    const rectAt = (r, c) => {
      const index = r * E.SIZE + c;
      if (!rects.has(index)) rects.set(index, cellAt(r, c).getBoundingClientRect());
      return rects.get(index);
    };
    result.cleared.cells.forEach(([r, c]) => rectAt(r, c));
    const fragment = document.createDocumentFragment();
    [['rows', true], ['cols', false]].forEach(([axis, horizontal]) => {
      result.cleared[axis].forEach(index => {
        const first = rectAt(horizontal ? index : 0, horizontal ? 0 : index);
        const last = rectAt(horizontal ? index : E.SIZE - 1, horizontal ? E.SIZE - 1 : index);
        const beam = document.createElement('span'); beam.className = 'clear-sweep';
        Object.assign(beam.style, horizontal
          ? { left: `${(first.left - bounds.left) / scaleX}px`, top: `${(first.top - bounds.top + first.height / 2) / scaleY}px`, width: `${(last.right - first.left) / scaleX}px`, height: '2px' }
          : { left: `${(first.left - bounds.left + first.width / 2) / scaleX}px`, top: `${(first.top - bounds.top) / scaleY}px`, width: '2px', height: `${(last.bottom - first.top) / scaleY}px` });
        beam.addEventListener('animationend', () => beam.remove(), { once: true }); fragment.append(beam);
      });
    });
    result.cleared.cells.forEach(([r, c], i) => {
      const rect = rectAt(r, c), el = document.createElement('span');
      el.className = `effect-cell color-${result.oldBoard[r][c] || result.color}`;
      Object.assign(el.style, { left: `${(rect.left - bounds.left) / scaleX}px`, top: `${(rect.top - bounds.top) / scaleY}px`, width: `${rect.width / scaleX}px`, height: `${rect.height / scaleY}px`, animationDelay: `${i * .009}s` });
      el.addEventListener('animationend', () => el.remove(), { once: true }); fragment.append(el);
    });
    const label = document.createElement('div'); label.className = 'celebration';
    const main = document.createElement('div'), small = document.createElement('small');
    main.textContent = result.allClear ? 'ALL CLEAR!' : result.cleared.count > 1 ? `${result.cleared.count} LINES!` : state.combo > 1 ? `COMBO ×${state.combo}` : 'NICE!';
    small.textContent = `+${formatNumber(result.gained)}`; label.append(main, small); fragment.append(label);
    label.addEventListener('animationend', () => label.remove(), { once: true });
    effects.append(fragment);
  }
  function commit(row, col) {
    if (selected === null || lock || state.over || anyDialog()) return false;
    const result = E.place(state, selected, row, col);
    if (!result) {
      setHint(t('이곳에는 놓을 수 없어요. 빈 공간을 찾아보세요.'), true, true);
      board.classList.remove('shake'); void board.offsetWidth; board.classList.add('shake');
      announce(t('여기에는 놓을 수 없습니다. 다른 위치를 선택하세요.')); return false;
    }
    result.oldBoard = state.board;
    state = result.state;
    if (!state.challenge) best = Math.max(best, state.score);
    selected = null; hovered = null;
    save(); render(); board.removeAttribute('aria-activedescendant');
    result.placed.forEach(([r, c]) => { if (state.board[r][c]) cellAt(r, c).classList.add('just-placed'); });
    const gain = $('score-gain'); clearTimeout(gainTimer); gain.textContent = `+${formatNumber(result.gained)}`;
    gain.classList.remove('pop'); void gain.offsetWidth; gain.classList.add('pop');
    gainTimer = setTimeout(() => gain.classList.remove('pop'), 1150);
    if (result.cleared.count) {
      lock = !reduceMotion; celebrate(result); playTone('clear');
      setHint(result.allClear ? t('완벽해요! 보드를 전부 비워서 +300점') : t('{lines}줄 클리어! 콤보 ×{combo}', { lines: result.cleared.count, combo: state.combo }), false, true);
      clearTimeout(unlockTimer);
      if (lock) unlockTimer = setTimeout(() => { lock = false; }, 420);
    } else playTone('place');
    const cutRewardMessage = result.cutsEarned ? t('자르기 +{count}회', { count: result.cutsEarned }) + ' · ' + nextCutHint() : '';
    if (cutRewardMessage) setHint(cutRewardMessage, false, true);
    const challenge = E.challengeStatus(state);
    announce([
      t('{gained}점 획득. 현재 {score}점.', { gained: formatNumber(result.gained), score: formatNumber(state.score) }),
      result.cleared.count ? t('{lines}줄 제거, 콤보 {combo}.', { lines: result.cleared.count, combo: state.combo }) : '',
      cutRewardMessage,
      challenge ? t('남은 배치 {count}회.', { count: challenge.movesLeft }) : '',
      challenge ? challenge.status === 'won' ? t('챌린지 성공!') : challenge.status === 'failed' ? t('챌린지 종료.') : '' : state.over ? t('게임 종료.') : ''
    ].filter(Boolean).join(' '));
    if (state.over) { clearTimeout(endTimer); endTimer = setTimeout(showGameOver, result.cleared.count ? 850 : 330); }
    return true;
  }
  function geometry() {
    const rect = board.getBoundingClientRect(), first = cellAt(0, 0).getBoundingClientRect();
    const step = cellAt(0, 1).getBoundingClientRect().left - first.left;
    return { rect, unit: first.width, step, gap: step - first.width };
  }
  function pointerCell(event) {
    const { rect, step } = geometry();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return null;
    return { row: Math.min(7, Math.floor((event.clientY - rect.top) / step)), col: Math.min(7, Math.floor((event.clientX - rect.left) / step)) };
  }
  function updateDrag(event) {
    const piece = state.tray[selected]; if (!piece || !drag) return;
    // Fitting is suspended during the gesture; resize/rotation cancels it.
    // Keep these reads out of the per-frame paint path.
    const shape = drag.shape ||= E.getShape(piece);
    const { rect, unit, step, gap } = drag.geometry ||= geometry();
    if (!ghost.firstChild) {
      const element = pieceElement(piece, unit); element.style.gap = `${gap}px`; ghost.append(element);
    }
    const width = shape.cols * step - gap, height = shape.rows * step - gap;
    const left = event.clientX - width / 2, top = event.clientY - height / 2 - (drag.touch ? 66 : 12);
    ghost.style.transform = `translate3d(${left}px, ${top}px, 0)`; ghost.classList.add('visible');
    drag.candidate = { row: Math.round((top - rect.top) / step), col: Math.round((left - rect.left) / step) };
    showPreview(drag.candidate.row, drag.candidate.col);
  }
  function flushDrag() {
    dragFrame = 0;
    const point = dragPoint; dragPoint = null;
    if (point && drag) updateDrag(point);
  }
  function cleanDrag() {
    cancelAnimationFrame(dragFrame); dragFrame = 0; dragPoint = null;
    const pointer = drag?.id; drag = null;
    if (pointer !== undefined && tray.hasPointerCapture?.(pointer)) tray.releasePointerCapture(pointer);
    ghost.classList.remove('visible'); ghost.replaceChildren();
    tray.querySelector('.dragging')?.classList.remove('dragging');
    scheduleBoardFit();
  }
  tray.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || drag || anyDialog()) return;
    const button = event.target.closest('[data-slot]');
    if (!button || button.disabled) return;
    const slot = Number(button.dataset.slot);
    // Open on the completed click so its pointerup cannot hit a newly shown
    // dialog button at the same screen coordinates.
    if (cutPicking || compactPieces()) return;
    if (!selectSlot(slot)) return;
    event.preventDefault();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, touch: event.pointerType === 'touch', candidate: null, viewportWidth: innerWidth, viewportHeight: innerHeight };
    tray.setPointerCapture(event.pointerId);
  });
  window.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    event.preventDefault(); keyboardMode = false;
    if (!drag.moved) { drag.moved = true; tray.querySelector(`[data-slot="${selected}"]`)?.classList.add('dragging'); }
    dragPoint = { clientX: event.clientX, clientY: event.clientY };
    if (!dragFrame) dragFrame = requestAnimationFrame(flushDrag);
  }, { passive: false });
  window.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.viewportWidth !== innerWidth || drag.viewportHeight !== innerHeight) { cancelDrag(); return; }
    // The finger may lift before the pending frame. Always use the release
    // coordinates, including a quick flick across the final cell boundary.
    if (drag.moved) updateDrag(event);
    const wasMoved = drag.moved, candidate = drag.candidate;
    cleanDrag(); if (wasMoved) ignoreClickUntil = performance.now() + 180;
    if (wasMoved && candidate) {
      const success = commit(candidate.row, candidate.col);
      if (!success) clearPreview();
    }
  });
  function cancelDrag() {
    // Releasing after a resize/lost capture can still dispatch a click on the
    // board. It must not turn a cancelled gesture into a tap placement.
    if (drag) ignoreClickUntil = performance.now() + 180;
    cleanDrag(); clearPreview();
  }
  window.addEventListener('pointercancel', cancelDrag);
  tray.addEventListener('lostpointercapture', event => { if (drag && event.pointerId === drag.id) cancelDrag(); });
  window.addEventListener('blur', cancelDrag);
  window.addEventListener('resize', cancelDrag);
  window.visualViewport?.addEventListener('resize', cancelDrag);
  window.visualViewport?.addEventListener('scroll', cancelDrag);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelDrag(); });
  tray.addEventListener('click', event => {
    if (anyDialog() || (event.detail !== 0 && !cutPicking && !compactPieces())) return;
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
    if (selected === null) { setHint(t('아래 블록을 먼저 선택해 주세요.'), false, true); return; }
    keyboardMode = false; const target = pointerCell(event);
    if (target) commit(target.row, target.col);
  });
  document.addEventListener('keydown', event => {
    if (adBusy) { event.preventDefault(); return; }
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
      announce(t('{row}행 {col}열, {cell}', { row: cursor.row + 1, col: cursor.col + 1, cell: E.canPlace(state.board, state.tray[selected], cursor.row, cursor.col) ? t('배치 가능') : t('배치 불가') }));
    } else if ((event.key === 'Enter' || event.key === ' ') && document.activeElement === board) {
      event.preventDefault(); commit(cursor.row, cursor.col);
    }
  });
  function showPendingResult() {
    if (!state.over || state.adEndHandled) return false;
    showGameOver();
    return true;
  }
  async function showGameOver() {
    if (adBusy || gameScreen.hidden || !state.over || anyDialog()) return;
    const ended = state;
    if (!state.adEndHandled) {
      state.adEndHandled = true; save();
      if (A.supported) {
        const decision = P.finishRound(adPolicy, ended.challenge ? 'challenge' : 'classic');
        saveAdPolicy(decision.state);
        if (decision.eligible && A.status.interstitialReady) {
          setAdBusy(true);
          try {
            await A.interstitial(ended.adRoundId, ended.challenge ? () => saveAdPolicy(P.restore()) : undefined);
          } finally { setAdBusy(false); }
        }
      }
    }
    if (state !== ended || gameScreen.hidden || !state.over || anyDialog()) return;
    if (state.challenge) { if (!anyDialog()) showChallengeResult(); return; }
    $('final-score').textContent = formatNumber(state.score); $('final-lines').textContent = state.lines;
    $('final-combo').textContent = `${state.maxCombo}×`;
    $('record-message').textContent = state.score > initialBest ? t('새로운 최고 기록이에요!') : t('최고 기록 {score}', { score: formatNumber(best) });
    if (!anyDialog()) { renderAds(); $('gameover-dialog').showModal(); playTone('over'); }
  }
  function activate(next) {
    if (adBusy) return;
    clearTimeout(endTimer); clearTimeout(unlockTimer); clearTimeout(hintTimer); clearTimeout(gainTimer);
    clearTimeout(cutAnimationTimer); pendingCut = null; cutEdit = null;
    cleanDrag(); document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    state = next; initialBest = best; selected = null; hovered = null; keyboardMode = false; lock = false; cutPicking = false;
    gameScreen.dataset.showPieces = 'false'; trayPage = 0;
    $('effects').replaceChildren(); $('score-gain').textContent = ''; $('score-gain').classList.remove('pop');
    board.removeAttribute('aria-activedescendant'); save(); render(); fitGameBoard(); board.focus({ preventScroll: true });
    const challenge = E.challengeStatus(state);
    announce(challenge ? `${t(challenge.stage.title)}. ${objectiveText(challenge)}` : t('클래식 모드입니다. 블록을 선택하세요.'));
    if (state.over) endTimer = setTimeout(showGameOver, 150);
  }
  function restart() {
    activate(state.challenge ? E.newChallenge(state.challenge.id) : E.newGame());
  }
  function showStages() {
    if (anyDialog() || showPendingResult() || lock) return;
    cancelDrag(); selected = null; cutPicking = false; render();
    const currentIndex = currentTrack().stages.findIndex(stage => stage.id === state.challenge?.id);
    stagePage = Math.floor(Math.max(0, currentIndex < 0 ? unlockedStage() : currentIndex) / E.CHAPTER_SIZE);
    stageCardPage = Math.floor(Math.max(0, currentIndex < 0 ? unlockedStage() : currentIndex) % E.CHAPTER_SIZE / STAGES_PER_PAGE);
    renderStages(); $('stages-dialog').showModal();
  }
  function renderStages() {
    const list = $('stage-list'); list.replaceChildren();
    const track = currentTrack(), chapter = track.chapters[stagePage], start = stagePage * E.CHAPTER_SIZE;
    const stages = track.stages.slice(start, start + E.CHAPTER_SIZE), unlocked = unlockedStage();
    const levelName = t(difficultyNames[difficulty]);
    $('change-difficulty').textContent = levelName + ' ▾';
    $('change-difficulty').setAttribute('aria-label', t('난이도 변경') + ' · ' + levelName);
    $('change-difficulty').title = t('난이도 변경');
    const records = track.stages.map(stage => progress[stage.id]).filter(Boolean);
    $('stages-completed').textContent = t('{count} / {total} 클리어', { count: records.length, total: track.stages.length });
    $('stars-collected').textContent = `★ ${records.reduce((sum, record) => sum + record.stars, 0)} / ${track.stages.length * 3}`;
    const chooser = $('chapter-select'); chooser.replaceChildren();
    track.chapters.forEach((item, index) => {
      const option = document.createElement('option'); option.value = index;
      option.textContent = `${String(item.id).padStart(2, '0')}. ${t(item.title)} · ${item.start}–${item.end}`;
      chooser.append(option);
    });
    chooser.value = stagePage;
    $('chapter-prev').disabled = stagePage === 0;
    $('chapter-next').disabled = stagePage === track.chapters.length - 1;
    $('chapter-title').textContent = t(chapter.title);
    $('chapter-difficulty').textContent = t(chapter.difficulty);
    $('chapter-description').textContent = t(chapter.description);
    $('chapter-progress').textContent = `${t('{count} / {total} 클리어', { count: stages.filter(stage => progress[stage.id]).length, total: stages.length })} · ★ ${stages.reduce((sum, stage) => sum + (progress[stage.id]?.stars || 0), 0)} / ${stages.length * 3}`;
    $('chapter-position').textContent = t('{count} / {total} 챕터', { count: stagePage + 1, total: track.chapters.length });
    const pageStart = stageCardPage * STAGES_PER_PAGE;
    const pageCount = Math.ceil(stages.length / STAGES_PER_PAGE);
    $('stages-prev').disabled = stageCardPage === 0;
    $('stages-next').disabled = stageCardPage === pageCount - 1;
    $('stages-page').textContent = (stageCardPage + 1) + ' / ' + pageCount;
    stages.slice(pageStart, pageStart + STAGES_PER_PAGE).forEach((stage, localIndex) => {
      const index = start + pageStart + localIndex;
      const record = progress[stage.id], current = state.challenge?.id === stage.id;
      const button = document.createElement('button'); button.className = 'stage-card';
      button.id = `stage-card-${index}`;
      button.disabled = index > unlocked; button.classList.toggle('current', current);
      if (current) button.setAttribute('aria-current', 'step');
      const top = document.createElement('span'); top.className = 'stage-card-top';
      const number = document.createElement('span'); number.textContent = `STAGE ${String(index + 1).padStart(3, '0')}`;
      const stars = document.createElement('span'); stars.className = 'stage-stars'; stars.textContent = '★'.repeat(record?.stars || 0) + '☆'.repeat(3 - (record?.stars || 0)); stars.setAttribute('aria-label', t('별 {count}개', { count: record?.stars || 0 }));
      top.append(number, stars);
      const title = document.createElement('strong'); title.textContent = t(stage.title);
      const goal = document.createElement('span'); goal.className = 'stage-card-goal'; goal.textContent = stage.goals.map(g => goalAction(g, stage.goals.length >= 3)).join(' · ');
      const detail = document.createElement('span'); detail.className = 'stage-card-detail';
      detail.textContent = t('제한 {moves}수 · 컷 {cuts} · ★★★ {par}수', { moves: stage.moves, cuts: stage.cuts, par: stage.par });
      const action = document.createElement('span'); action.className = 'stage-card-action';
      action.textContent = button.disabled ? t('이전 스테이지를 클리어하세요') : current && !state.over ? t('이어하기 →') : record ? t('다시 도전 →') : t('도전하기 →');
      button.append(top, title, goal, detail, action);
      button.addEventListener('click', () => {
        if (index > unlockedStage()) return;
        save(); activate(current && !state.over ? state : E.newChallenge(stage.id));
      });
      list.append(button);
    });
    scheduleBoardFit();
  }
  function changeChapter(page) {
    stagePage = Math.max(0, Math.min(currentTrack().chapters.length - 1, page)); stageCardPage = 0;
    renderStages(); announce(`${t(currentTrack().chapters[stagePage].title)}. ${$('chapter-progress').textContent}`);
  }
  function jumpToStage(index) {
    stagePage = Math.floor(index / E.CHAPTER_SIZE);
    stageCardPage = Math.floor(index % E.CHAPTER_SIZE / STAGES_PER_PAGE);
    renderStages();
    const button = $(`stage-card-${index}`);
    button?.focus({ preventScroll: true });
  }
  function showChallengeResult() {
    const result = E.challengeStatus(state);
    if (!result || result.status === 'playing') return;
    const track = currentTrack(), won = result.status === 'won', index = result.stage.number - 1, last = index === track.stages.length - 1;
    const chapterEnd = (index + 1) % E.CHAPTER_SIZE === 0;
    $('challenge-result-dialog').classList.toggle('success', won);
    $('challenge-result-eyebrow').textContent = won ? last ? `STAGE ${result.stage.number} / ${track.stages.length}` : chapterEnd ? 'CHAPTER CLEAR' : 'STAGE CLEAR' : 'TRY AGAIN';
    $('challenge-result-title').textContent = won ? last ? t('{difficulty} 완주!', { difficulty: t(difficultyNames[difficulty]) }) : chapterEnd ? t('챕터 클리어!') : t('스테이지 클리어!') : t('한 번 더 도전해 볼까요?');
    $('result-stars').textContent = won ? '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars) : '↻';
    $('result-stars').setAttribute('aria-label', won ? t('별 {count}개 획득', { count: result.stars }) : t('다시 도전'));
    $('challenge-result-message').textContent = won ? last ? t('{difficulty} 스테이지 {count}개를 모두 클리어했어요.', { difficulty: t(difficultyNames[difficulty]), count: track.stages.length }) : chapterEnd ? t('{title} 완료! 다음 챕터가 열렸어요.', { title: t(track.chapters[result.stage.chapter - 1].title) }) : t('{title} 성공! 다음 스테이지가 열렸어요.', { title: t(result.stage.title) }) : result.reason === 'moves' ? t('배치 횟수를 모두 사용했어요. 같은 보드와 블록으로 다시 도전할 수 있어요.') : t('남은 컷으로도 놓을 수 있는 조각이 없어요. 배치 순서를 바꿔보세요.');
    renderGoals($('result-goals'), result.goals);
    $('result-moves').textContent = t('{used} / {total}회', { used: state.moves, total: result.stage.moves });
    $('result-score').textContent = formatNumber(state.score);
    $('star-guide').textContent = won ? t('★★★ {three}회 이내 · ★★ {two}회 이내 · 컷은 배치 횟수에서 제외', { three: result.stage.par, two: result.stage.par + 1 }) : t(result.stage.hint);
    const actionLabel = (id, full, short) => {
      const button = $(id), longLabel = document.createElement('span'), shortLabel = document.createElement('span');
      longLabel.className = 'full-action-label'; shortLabel.className = 'compact-action-label';
      longLabel.textContent = full; shortLabel.textContent = short; button.setAttribute('aria-label', full); button.replaceChildren(longLabel, shortLabel);
    };
    actionLabel('challenge-next', won ? last ? t('난이도 선택') : chapterEnd ? t('다음 챕터로 →') : t('다음 스테이지 →') : t('다시 도전'), t(won ? last ? '난이도' : '다음' : '재도전'));
    actionLabel('challenge-retry', t('다시 도전'), t('재도전'));
    actionLabel('challenge-stages', t('스테이지 선택'), t('목록'));
    $('challenge-retry').hidden = !won;
    $('challenge-result-dialog').showModal(); playTone(won ? 'clear' : 'over');
    announce(won ? t('{title} 클리어. 별 {count}개 획득.', { title: t(result.stage.title), count: result.stars }) : $('challenge-result-message').textContent);
  }
  function showScreen(screen) {
    [titleScreen, modeScreen, gameScreen].forEach(item => { item.hidden = item !== screen; item.inert = item !== screen; });
    scheduleBoardFit();
  }
  function renderModeSelection() {
    const stars = Object.values(progress).reduce((sum, record) => sum + record.stars, 0);
    $('classic-choice-record').textContent = t('{score}점', { score: formatNumber(best) });
    $('classic-choice-status').textContent = !classicState.over && classicState.moves > 0 ? t('진행 중 · {score}점', { score: formatNumber(classicState.score) }) : t('기본 컷 {count}회', { count: E.CUTS_PER_GAME });
    $('classic-choice-action').textContent = classicState.over ? t('결과 보기') : classicState.moves > 0 ? t('계속하기') : t('시작');
    $('challenge-choice-record').textContent = `${Object.keys(progress).length} / ${E.CHALLENGES.length}`;
    $('challenge-choice-status').textContent = `★ ${stars} / ${formatNumber(E.CHALLENGES.length * 3)}`;
  }
  function showModeSelection() {
    if (anyDialog()) return;
    clearTimeout(endTimer); cancelDrag(); save();
    selected = null; hovered = null; keyboardMode = false; cutPicking = false;
    renderModeSelection(); showScreen(modeScreen);
    $('mode-select-heading').focus({ preventScroll: true });
    announce(t('클래식 또는 챌린지 모드를 선택하세요. 진행 중인 플레이는 각각 저장되어 있어요.'));
  }
  function enterGame(next) {
    save();
    showScreen(gameScreen); activate(next);
  }
  function showDifficulties() {
    for (const level of Object.keys(difficultyNames)) {
      const stages = E.CHALLENGE_TRACKS[level].stages;
      const result = E.challengeStatus(resumeChallenge(level));
      const cleared = stages.filter(stage => progress[stage.id]).length;
      $(level + '-choice-progress').textContent = t('스테이지 {number} · {count} / {total} 클리어', {
        number: String(result.stage.number).padStart(3, '0'), count: cleared, total: stages.length
      });
      $(level + '-choice-goal').textContent = objectiveText(result);
    }
    $('difficulty-dialog').showModal();
    $('play-' + difficulty).focus({ preventScroll: true });
  }
  function returnToTitle() {
    if (anyDialog()) return;
    clearTimeout(endTimer); showScreen(titleScreen);
    $('start-game-button').focus({ preventScroll: true });
    announce(t('네온핏 타이틀 화면입니다. 게임 시작을 누르면 플레이 모드를 선택할 수 있어요.'));
  }
  const showHelp = () => { cancelDrag(); $('rules-dialog').showModal(); };
  $('options-button').addEventListener('click', () => {
    if (adBusy || gameScreen.hidden || anyDialog() || showPendingResult()) return;
    cancelDrag(); $('options-dialog').showModal();
  });
  $('start-game-button').addEventListener('click', showModeSelection);
  $('mode-home-button').addEventListener('click', () => { $('options-dialog').close(); showModeSelection(); });
  $('choose-classic').addEventListener('click', () => enterGame(classicState));
  $('choose-challenge').addEventListener('click', showDifficulties);
  for (const level of Object.keys(difficultyNames)) {
    $('play-' + level).addEventListener('click', () => {
      $('difficulty-dialog').close(); enterGame(resumeChallenge(level));
    });
  }
  $('change-difficulty').addEventListener('click', () => { $('stages-dialog').close(); showDifficulties(); });
  $('title-help-button').addEventListener('click', showHelp);
  $('help-button').addEventListener('click', showHelp);
  $('privacy-policy-button').addEventListener('click', () => $('privacy-policy-dialog').showModal());
  $('sound-button').addEventListener('click', () => { sound = !sound; write(SOUND_KEY, String(sound)); updateSound(); if (sound) playTone('place'); });
  $('new-game-button').addEventListener('click', () => {
    if (lock || document.querySelector('dialog[open]:not(#options-dialog)')) return;
    cancelDrag();
    const cutLimit = state.challenge ? E.challengeStatus(state).stage.cuts : E.CUTS_PER_GAME;
    if (state.over || (state.moves === 0 && state.cutsLeft === cutLimit)) restart();
    else {
      $('restart-title').textContent = state.challenge ? t('같은 퍼즐에 다시 도전할까요?') : t('새롭게 시작할까요?');
      $('restart-description').textContent = state.challenge ? t('현재 도전은 초기화되고, 획득한 별과 클리어 기록은 그대로 남아요.') : t('새 보드에서 자르기 3회로 시작해요. 첫 보상은 1,000점이고 최고 기록은 보관돼요.');
      $('confirm-restart').textContent = state.challenge ? t('다시 도전') : t('새 게임 시작');
      $('restart-dialog').showModal();
    }
  });
  $('goals-button').addEventListener('click', () => {
    const result = E.challengeStatus(state); if (!result || anyDialog() || showPendingResult()) return;
    renderGoals($('goals-detail'), result.goals); $('goals-tip').textContent = t(result.stage.hint); $('goals-dialog').showModal();
  });
  $('pieces-toggle').addEventListener('click', () => {
    gameScreen.dataset.showPieces = String(gameScreen.dataset.showPieces !== 'true');
    $('pieces-toggle').textContent = t(gameScreen.dataset.showPieces === 'true' ? '게임판' : '블록 선택'); scheduleBoardFit();
  });
  $('tray-prev').addEventListener('click', () => { if (!lock && !drag) { trayPage = Math.max(0, trayPage - 1); renderTray(); } });
  $('tray-next').addEventListener('click', () => { if (!lock && !drag) { trayPage++; renderTray(); } });
  $('stage-select-button').addEventListener('click', showStages);
  $('stages-prev').addEventListener('click', () => { stageCardPage = Math.max(0, stageCardPage - 1); renderStages(); });
  $('stages-next').addEventListener('click', () => { stageCardPage = Math.min(Math.ceil(E.CHAPTER_SIZE / STAGES_PER_PAGE) - 1, stageCardPage + 1); renderStages(); });
  $('chapter-prev').addEventListener('click', () => changeChapter(stagePage - 1));
  $('chapter-next').addEventListener('click', () => changeChapter(stagePage + 1));
  $('chapter-select').addEventListener('change', event => changeChapter(Number(event.target.value)));
  $('go-current-stage').addEventListener('click', () => jumpToStage(Math.max(0, currentTrack().stages.findIndex(stage => stage.id === state.challenge?.id))));
  $('go-next-stage').addEventListener('click', () => jumpToStage(unlockedStage()));
  $('challenge-retry').addEventListener('click', restart);
  $('challenge-stages').addEventListener('click', () => { $('challenge-result-dialog').close(); showStages(); });
  $('challenge-next').addEventListener('click', () => {
    const result = E.challengeStatus(state), index = result.stage.number - 1;
    if (result.status !== 'won') restart();
    else if (index < currentTrack().stages.length - 1) activate(E.newChallenge(currentTrack().stages[index + 1].id));
    else { $('challenge-result-dialog').close(); showDifficulties(); }
  });
  $('confirm-restart').addEventListener('click', restart); $('play-again').addEventListener('click', restart);
  $('cut-button').addEventListener('click', startCut); $('confirm-cut').addEventListener('click', confirmCut);
  $('cut-step-back').addEventListener('click', () => { delete $('cut-dialog').dataset.preview; scheduleBoardFit(); });
  $('reward-cut-button').addEventListener('click', watchForCut);
  resultReward.addEventListener('click', watchForCut);
  $('ad-privacy-button').addEventListener('click', async () => {
    if (adBusy) return;
    setAdBusy(true);
    try { await A.privacy(); } finally { setAdBusy(false); renderAds(); }
  });
  $('cut-dialog').addEventListener('close', () => {
    if (pendingCut) finishCut();
    else if (cutEdit) { cutEdit = null; selected = null; hovered = null; render(); }
  });
  document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(dialog => {
    let backdropPressed = false;
    const onBackdrop = event => {
      const rect = dialog.getBoundingClientRect();
      return event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
    };
    dialog.addEventListener('pointerdown', event => { backdropPressed = onBackdrop(event); });
    dialog.addEventListener('cancel', event => { if (adBusy) event.preventDefault(); });
    dialog.addEventListener('click', event => {
      const dismiss = backdropPressed && onBackdrop(event); backdropPressed = false;
      if (!adBusy && dismiss) dialog.close();
    });
  });
  // Settings/help can cover a delayed result; reveal it after the last dialog closes.
  ['rules-dialog', 'options-dialog', 'privacy-policy-dialog'].forEach(id => $(id).addEventListener('close', () => {
    if (state.over && !anyDialog()) showGameOver();
  }));
  document.querySelectorAll('[data-language-select]').forEach(select => select.addEventListener('change', () => {
    if (!I.setLanguage(select.value)) return;
    // Refresh labels in place; changing language never resets or reloads a game.
    render(); renderModeSelection(); updateSound(); save();
    if ($('stages-dialog').open) renderStages();
    scheduleBoardFit();
    announce(t('언어를 변경했어요.'));
    try {
      const url = new URL(location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', I.language);
        history.replaceState(null, '', url);
      }
    } catch { /* Standalone file viewers may not support history updates. */ }
  }));
  save(); render(); renderModeSelection(); updateSound(); A.start(); V.fit();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) A.refresh(); });
})();
