// Run against the local game server with Playwright installed.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const E = require('../dist/engine.js');
const solutions = require('./fixtures/challenge-solutions.json');
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4178/';
const classicKey = 'block-blaster.game.v1';
const challengeKey = 'block-blaster.challenge.v1';
const dot = { shape: 'dot', color: 1 };

function classic(rewarded = false) {
  const state = E.newGame();
  Object.assign(state, {
    score: 2600, moves: 21, cutsLeft: 0, cutProgress: { earned: 1, points: 1600 },
    board: Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 2)),
    tray: [dot, { shape: 'h2', color: 1 }], rewardedCutUsed: rewarded
  });
  return { state, placement: [0, 0, 0] };
}

function challenge(won) {
  let state = E.newChallenge('first-light');
  if (won) {
    const steps = solutions['first-light'];
    for (const [action, ...args] of steps.slice(0, -1)) state = E[action](state, ...args).state;
    const [action, ...placement] = steps[steps.length - 1];
    assert.equal(action, 'place');
    return { state, placement };
  }
  state.board = E.emptyBoard();
  state.tray = [dot, dot, dot];
  state.moves = E.challengeStatus(state).stage.moves - 1;
  return { state, placement: [0, 0, 0] };
}

function installBridge() {
  Math.random = () => Number(sessionStorage.getItem('qa.roll') || 0);
  const send = message => window.NeonAdsBridge.onmessage({ data: JSON.stringify(message) });
  window.NeonAdsBridge = { postMessage(raw) {
    const m = JSON.parse(raw), availability = sessionStorage.getItem('qa.availability');
    if (m.action === 'ready' || m.action === 'refresh') {
      send({ type: 'status', rewardedReady: true, interstitialReady: availability !== 'not-ready' });
    } else if (m.action === 'interstitial') {
      const requests = JSON.parse(sessionStorage.getItem('qa.requests') || '[]');
      requests.push(m.roundId);
      sessionStorage.setItem('qa.requests', JSON.stringify(requests));
      if (availability === 'failed') {
        send({ type: 'result', id: m.id, status: 'unavailable' });
      } else {
        send({ type: 'shown', id: m.id, format: 'interstitial' });
        send({ type: 'result', id: m.id, status: 'dismissed' });
      }
    }
  }};
}

async function enter(page, isChallenge) {
  await page.locator('#start-game-button').tap();
  await page.locator(isChallenge ? '#choose-challenge' : '#choose-classic').tap();
  if (isChallenge) await page.locator('#play-original').tap();
}

async function openRound(page, fixture, id, roll = 0, availability = 'ready') {
  const state = { ...fixture.state, adRoundId: id };
  const key = state.challenge ? challengeKey : classicKey;
  await page.evaluate(({ key, state, roll, availability }) => {
    localStorage.setItem(key, JSON.stringify(state));
    sessionStorage.setItem('qa.roll', roll);
    sessionStorage.setItem('qa.availability', availability);
  }, { key, state, roll, availability });
  await page.reload();
  await enter(page, !!state.challenge);
}

async function finish(page, fixture, id, { roll, availability, earlyMenu } = {}) {
  await openRound(page, fixture, id, roll, availability);
  const [slot, row, col] = fixture.placement;
  await page.locator('.tray-slot[data-slot="' + slot + '"]').tap();
  await page.locator('#cell-' + row + '-' + col).tap();
  if (earlyMenu) await page.locator(earlyMenu).evaluate(button => button.click());
  await page.locator(fixture.state.challenge ? '#challenge-result-dialog' : '#gameover-dialog').waitFor({ state: 'visible' });
}

const requests = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('qa.requests') || '[]'));
const savedClassic = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), classicKey);

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 440, height: 920 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(installBridge);
    await page.goto(base);
    await finish(page, classic(), 'classic-1', { earlyMenu: '#options-button' });
    assert.deepEqual(await requests(page), ['classic-1']); // A reward could still rescue this board.
    await page.reload(); await enter(page, false);
    await page.locator('#gameover-dialog').waitFor({ state: 'visible' });
    assert.deepEqual(await requests(page), ['classic-1']);
    await page.locator('#play-again').tap();
    const fresh = await savedClassic(page);
    assert.equal(fresh.cutsLeft, 3); assert.deepEqual(fresh.cutProgress, { earned: 0, points: 0 });
    assert.match(await page.locator('#game-hint').innerText(), /1,000/);

    await finish(page, challenge(false), 'challenge-1');
    await finish(page, classic(true), 'classic-2'); // A rewarded ad earlier in the round does not suppress its end.
    await finish(page, challenge(true), 'challenge-2');
    assert.deepEqual(await requests(page), ['classic-1', 'classic-2', 'challenge-2']);
    await finish(page, challenge(true), 'challenge-3', { roll: 0.9 });
    await finish(page, challenge(false), 'challenge-4');
    await finish(page, challenge(false), 'challenge-5', { earlyMenu: '#stage-select-button' });
    assert.deepEqual(await requests(page), ['classic-1', 'classic-2', 'challenge-2', 'challenge-5']);

    await finish(page, challenge(false), 'challenge-6');
    await finish(page, challenge(true), 'challenge-7', { availability: 'not-ready' });
    await finish(page, challenge(false), 'challenge-8', { availability: 'failed' });
    await finish(page, challenge(true), 'challenge-9');
    await finish(page, challenge(false), 'challenge-10');
    assert.deepEqual(await requests(page), ['classic-1', 'classic-2', 'challenge-2', 'challenge-5', 'challenge-8', 'challenge-9']);

    await openRound(page, classic(), 'manual-restart');
    await page.locator('#options-button').tap();
    const restart = page.locator('#new-game-button');
    if (!await restart.isVisible()) await page.locator('#options-dialog > .page-nav button').last().tap();
    await restart.tap(); await page.locator('#confirm-restart').tap();
    assert.deepEqual((await savedClassic(page)).cutProgress, { earned: 0, points: 0 });
    assert.ok(!(await requests(page)).includes('manual-restart'));
    assert.deepEqual(errors, []);
    console.log('Verified round-local cuts, classic ads, 2- and 3-challenge intervals, failures, reloads, and restarts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
