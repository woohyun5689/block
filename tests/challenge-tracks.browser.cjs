// Run against the local game server with Playwright installed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const E = require('../dist/engine.js');
const solutions = require('./fixtures/challenge-solutions.json');
const easySolutions = require('./fixtures/easy-solutions.json');
const originalKey = 'block-blaster.challenge.v1', easyKey = 'block-blaster.challenge.easy.v1';
const oldRecords = 'block-blaster.progress.v1', easyRecords = 'block-blaster.progress.easy.v1';
const url = process.env.QA_BASE_URL || 'http://127.0.0.1:4173/?lang=ko';
const stored = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);

async function choose(page, level) {
  await page.locator('#start-game-button').click();
  await page.locator('#choose-challenge').click();
  await page.locator('#play-' + level).click();
}
async function switchDifficulty(page, level) {
  await page.locator('#stage-select-button').click();
  await page.locator('#change-difficulty').click();
  await page.locator('#play-' + level).click();
}
async function resumeGradedPuzzle(browser, level) {
  const isEasy = level === 'easy', stages = E.CHALLENGE_TRACKS[level].stages, stage = stages[isEasy ? 64 : 103];
  const saveKey = isEasy ? easyKey : originalKey, recordKey = isEasy ? easyRecords : oldRecords;
  const actions = (isEasy ? easySolutions : solutions)[stage.id];
  const records = Object.fromEntries(stages.slice(0, stage.number - 1).map(s => [s.id, { stars: 2, moves: s.par + 1, score: 1000 }]));
  const retired = E.newChallenge(stage.id);
  retired.challenge.revision = 2; retired.board = E.emptyBoard(); retired.moves = 1;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await page.goto(url);
  await page.evaluate(([saveKey, recordKey, saved, cleared]) => {
    localStorage.setItem(saveKey, JSON.stringify(saved));
    localStorage.setItem(recordKey, JSON.stringify(cleared));
  }, [saveKey, recordKey, retired, records]);
  await page.reload(); await choose(page, level);
  const fresh = await stored(page, saveKey);
  assert.equal(fresh.challenge.id, stage.id);
  assert.equal(fresh.challenge.revision, stage.revision); assert.equal(fresh.moves, 0);
  assert.deepEqual(await stored(page, recordKey), records);
  assert.equal(await page.locator('#challenge-goals .mission-goal').count(), isEasy ? 2 : 3);
  assert.match(await page.locator('#objective-text').innerText(), isEasy ? /콤보 5배 만들기 · / : /7배 콤보/);
  if (!isEasy) {
    await page.setViewportSize({ width: 240, height: 320 });
    await page.locator('#goals-button').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('#board').getBoundingClientRect().width >= 60);
    await page.setViewportSize({ width: 390, height: 844 });
  }
  const [, slot, row, col] = actions[0];
  await page.locator(`.tray-slot[data-slot="${slot}"]`).click();
  await page.locator(`#cell-${row}-${col}`).click();
  const played = await stored(page, saveKey);
  assert.equal(played.moves, 1);
  await page.reload(); await choose(page, level);
  assert.deepEqual(await stored(page, saveKey), played);
  if (!isEasy) {
    let moves = played.moves;
    for (const [action, slot, a, b] of actions.slice(1)) {
      await page.locator('#board').press(String(slot + 1));
      if (action === 'cut') {
        await page.locator('#cut-button').click();
        await page.locator('#cut-dialog').waitFor({ state: 'visible' });
        await page.locator('#cut-seam-' + a + '-' + b).click();
        await page.locator('#confirm-cut').click();
        await page.locator('#cut-dialog').waitFor({ state: 'hidden' });
      } else {
        await page.locator('#cell-' + a + '-' + b).click();
        assert.equal((await stored(page, saveKey)).moves, ++moves, stage.id + ' placement ' + moves);
      }
    }
    await page.locator('#challenge-result-dialog').waitFor({ state: 'visible' });
    assert.equal((await stored(page, saveKey)).cutsLeft, 0);
    assert.equal((await stored(page, recordKey))[stage.id].stars, 3);
  }
  await page.close();
}
async function finishTrack(browser, level) {
  const isEasy = level === 'easy', other = isEasy ? 'original' : 'easy';
  const stages = E.CHALLENGE_TRACKS[level].stages, final = stages.at(-1);
  const actions = (isEasy ? easySolutions : solutions)[final.id];
  const records = Object.fromEntries(stages.slice(0, -1).map(s => [s.id, { stars: 3, moves: s.par, score: 1000 }]));
  let before = E.newChallenge(final.id);
  for (const [action, ...args] of actions.slice(0, -1)) before = E[action](before, ...args).state;
  const [last, slot, row, col] = actions.at(-1);
  assert.equal(last, 'place');
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await page.addInitScript(({ saveKey, recordKey, before, records }) => {
    localStorage.setItem(saveKey, JSON.stringify(before));
    localStorage.setItem(recordKey, JSON.stringify(records));
  }, { saveKey: isEasy ? easyKey : originalKey, recordKey: isEasy ? easyRecords : oldRecords, before, records });
  await page.goto(url);
  await choose(page, level);
  await page.locator('#stage-select-button').click();
  await page.locator('#stage-card-199[aria-current="step"]').waitFor({ state: 'visible' });
  assert.ok((await page.locator('#stage-card-199 .stage-card-detail').innerText()).includes('★★★ ' + final.par + '수'));
  await page.locator('#stages-dialog .close-dialog').click();
  await page.locator(`.tray-slot[data-slot="${slot}"]`).click();
  await page.locator(`#cell-${row}-${col}`).click();
  await page.locator('#challenge-result-dialog').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#challenge-result-title').innerText(), (isEasy ? '쉬움' : '오리지널') + ' 완주!');
  await page.getByRole('button', { name: '난이도 선택', exact: true }).click();
  assert.match(await page.locator(`#${level}-choice-progress`).innerText(), /200 \/ 200/);
  assert.match(await page.locator(`#${other}-choice-progress`).innerText(), /001 · 0 \/ 200/);
  await page.locator('#play-' + other).click();
  assert.equal((await stored(page, isEasy ? originalKey : easyKey)).challenge.id, E.CHALLENGE_TRACKS[other].stages[0].id);
  await page.close();
}
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const originals = E.CHALLENGE_TRACKS.original.stages;
    const records = Object.fromEntries(originals.slice(0, 7).map(stage => [stage.id, { stars: 3, moves: stage.par, score: 1500 }]));
    let original = E.newChallenge(originals[7].id);
    const [action, ...args] = solutions[original.challenge.id][0];
    original = E[action](original, ...args).state;
    original.adRoundId = 'before-easy-update';
    const retired = E.newChallenge('easy-001');
    retired.challenge.revision = 1; retired.cutsLeft = 2;
    retired.board = E.emptyBoard(); retired.board[3] = [1, 1, 1, 0, 0, 1, 1, 1];
    await page.goto(url);
    await page.evaluate(([oldKey, progressKey, previous, cleared, easySave, retired]) => {
      localStorage.setItem(oldKey, JSON.stringify(previous)); localStorage.setItem(progressKey, JSON.stringify(cleared));
      localStorage.setItem(easySave, JSON.stringify(retired));
    }, [originalKey, oldRecords, original, records, easyKey, retired]);
    await page.reload(); await choose(page, 'easy');
    assert.equal(await page.locator('#objective-text').innerText(), '5회 안에 줄 2개 지우기');
    assert.equal(await page.locator('#stage-title').innerText(), '첫 갈림길 001');
    assert.equal((await stored(page, easyKey)).challenge.revision, 2);
    assert.ok(await page.locator('#challenge-update-note').isVisible());
    await page.locator('#stage-select-button').click();
    assert.equal(await page.locator('#stage-card-1').isDisabled(), true);
    await page.locator('#stages-dialog .close-dialog').click();
    for (const [index, [, slot, row, col]] of easySolutions['easy-001'].entries()) {
      await page.locator('.tray-slot[data-slot="' + slot + '"]').click();
      await page.locator('#cell-' + row + '-' + col).click();
      if (index === 1) assert.equal(await page.locator('#objective-text').innerText(), '3회 안에 한 줄 더 지우기');
    }
    await page.locator('#challenge-result-dialog').waitFor({ state: 'visible' });
    assert.equal((await stored(page, easyRecords))['easy-001'].stars, 3);
    await page.locator('#challenge-next').click();
    assert.equal((await stored(page, easyKey)).challenge.id, 'easy-002');
    const easy = await stored(page, easyKey);
    await switchDifficulty(page, 'original');
    assert.deepEqual(await stored(page, originalKey), original);
    assert.deepEqual(await stored(page, oldRecords), records);
    assert.match(await page.locator('#objective-text').innerText(), /보드의 블록 모두 지우기/);
    await page.locator('#stage-select-button').click();
    assert.match(await page.locator('#stages-completed').innerText(), /7 \/ 200/);
    assert.equal(await page.locator('#stage-card-7').isDisabled(), false);
    await page.locator('#stages-dialog .close-dialog').click();
    await page.reload(); await choose(page, 'easy');
    assert.deepEqual(await stored(page, easyKey), easy);
    await page.locator('#stage-select-button').click();
    assert.match(await page.locator('#stages-completed').innerText(), /1 \/ 200/);
    assert.equal(await page.locator('#stage-card-1').isDisabled(), false);
    await page.locator('#chapter-select').selectOption('9');
    await page.locator('#stages-next').click();
    assert.ok(await page.locator('.stage-card').first().isDisabled());
    assert.deepEqual(errors, []);
    await resumeGradedPuzzle(browser, 'easy');
    await resumeGradedPuzzle(browser, 'original');
    await finishTrack(browser, 'easy');
    await finishTrack(browser, 'original');
    console.log('Verified unlocks and save migration, two- and three-goal stages, a two-cut Original clear, and both finales.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
