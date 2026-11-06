// Run with the local server on PORT=4178. QA_BASELINE=1 records the original
// bundled files saved in artifacts/mobile-fix/baseline without asserting fixes.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const E = require('../dist/engine.js');
const baseline = process.env.QA_BASELINE === '1';
const out = path.resolve('artifacts/mobile-fix');
const report = { layout: [], performance: null, errors: [] };
const settle = p => p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function box(p) {
  await settle(p);
  return p.locator('.board-wrap').evaluate(e => {
    const { x, y, width, height } = e.getBoundingClientRect();
    return { x, y, width, height };
  });
}
function equalBoard(before, after, name) {
  if (!baseline) for (const key of Object.keys(before)) assert.ok(Math.abs(before[key] - after[key]) <= 1, `${name}: board ${key} ${before[key]} -> ${after[key]}`);
}
async function open(browser, viewport, lang, game, reducedMotion = 'reduce') {
  const c = await browser.newContext({ viewport, hasTouch: true, isMobile: true, reducedMotion, deviceScaleFactor: 3 });
  c.setDefaultTimeout(7000);
  if (baseline) await c.route(/\/(?:game\.js|style\.css|viewport\.js|\?lang=.*)$/, async route => {
    const url = new URL(route.request().url());
    const name = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
    await route.fulfill({ path: path.join(out, 'baseline', name), contentType: name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : 'text/html' });
  });
  await c.addInitScript(game => {
    localStorage.setItem('block-blaster.game.v1', JSON.stringify(game));
    window.NeonAdsBridge = { postMessage() {} };
  }, game);
  const p = await c.newPage();
  p.on('pageerror', e => report.errors.push(e.message));
  await p.goto('http://127.0.0.1:4178/?lang=' + lang);
  await p.locator('#start-game-button').tap();
  await p.locator('#choose-classic').tap();
  await settle(p);
  return { c, p };
}
async function status(p, ready) {
  await p.evaluate(ready => NeonAdsBridge.onmessage({ data: JSON.stringify({ type: 'status', rewardedReady: ready, interstitialReady: false }) }), ready);
  await settle(p);
}
async function layout(browser, viewport, lang) {
  const game = E.newGame();
  game.cutsLeft = 1;
  game.tray = [{ shape: 'h3', color: 2 }, { shape: 'square', color: 3 }, { shape: 'dot', color: 4 }];
  const { c, p } = await open(browser, viewport, lang, game);
  try {
    const name = `${lang}-${viewport.width}x${viewport.height}`;
    const before = await box(p);
    // Feedback and expanded fragments are the two triggers in the recordings.
    await p.locator('#cell-7-7').tap();
    equalBoard(before, await box(p), name + ' hint');
    if (!baseline) {
      const feedback = await p.locator('#game-hint').boundingBox();
      const action = await p.locator('#cut-button').boundingBox();
      assert.ok(feedback.y >= action.y + action.height, name + ' feedback must not cover controls');
    }
    await p.locator('#cut-button').tap();
    if (await p.locator('#pieces-toggle').isVisible() && !await p.locator('#tray').isVisible()) await p.locator('#pieces-toggle').tap();
    await p.locator('[data-slot="0"]').tap();
    await p.locator('#cut-seam-vertical-1').tap();
    await p.locator('#confirm-cut').tap();
    if (await p.locator('#pieces-toggle').isVisible() && await p.locator('#tray').isVisible()) await p.locator('#pieces-toggle').tap();
    const offer = await box(p);
    equalBoard(before, offer, name + ' cut + ad offer');
    assert.equal(await p.locator('#reward-cut-button').isVisible(), true);
    await status(p, true);
    const ready = await box(p);
    equalBoard(before, ready, name + ' ad readiness');
    // Receiving the reward restores the normal cut button in the same space.
    await p.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('block-blaster.game.v1'));
      NeonAdsBridge.onmessage({ data: JSON.stringify({ type: 'reward', receipt: { roundId: state.adRoundId, token: 'test-mobile-reward' } }) });
    });
    const rewarded = await box(p);
    equalBoard(before, rewarded, name + ' reward delivered');
    assert.equal(await p.locator('#cut-button').isVisible(), true);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('block-blaster.game.v1')));
    assert.equal(saved.rewardedCutUsed, true);
    assert.equal(saved.cutsLeft, 1);
    report.layout.push({ name, before, offer, ready, rewarded });
    if (lang === 'ko' && viewport.width === 360) await p.screenshot({ path: path.join(out, `${baseline ? 'before' : 'after'}-${viewport.height}.png`) });
  } finally { await c.close(); }
}
async function performanceCheck(browser) {
  const game = E.newGame();
  game.tray = [{ shape: 'bigSquare', color: 2 }, { shape: 'dot', color: 3 }, { shape: 'dot', color: 4 }];
  const { c, p } = await open(browser, { width: 360, height: 620 }, 'ko', game, 'no-preference');
  try {
    const cdp = await c.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await cdp.send('Performance.enable');
    const slot = await p.locator('[data-slot="0"]').boundingBox();
    await p.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2);
    await p.mouse.down();
    await settle(p);
    const first = await p.locator('#cell-0-0').boundingBox();
    const second = await p.locator('#cell-0-1').boundingBox();
    const step = second.x - first.x;
    // Real pointerdown creates capture; bursts emulate faster input sampling
    // than screen refresh without browser automation IPC changing the rate.
    const at = { x: first.x + (step * 3 - 3) / 2, y: first.y + (step * 3 - 3) / 2 + 12 };
    await p.mouse.move(at.x, at.y);
    await settle(p);
    await p.evaluate(() => {
      window.dragMetrics = { attributes: 0, labels: 0, rectReads: 0, fits: 0, frames: [] };
      const getRect = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function (...args) {
        if (this.id === 'board' || this.classList.contains('cell')) dragMetrics.rectReads++;
        return getRect.apply(this, args);
      };
      NeonViewport.beforeFit(() => dragMetrics.fits++);
      new MutationObserver(records => {
        dragMetrics.attributes += records.length;
        dragMetrics.labels += records.filter(r => r.attributeName === 'aria-label').length;
      }).observe(document.getElementById('board'), { subtree: true, attributes: true });
    });
    const metricsBefore = (await cdp.send('Performance.getMetrics')).metrics;
    await p.evaluate(async ({ at, step }) => {
      let previous = performance.now();
      for (let i = 0; i < 48; i++) {
        await new Promise(requestAnimationFrame);
        const now = performance.now(); dragMetrics.frames.push(now - previous); previous = now;
        for (let n = 0; n < 4; n++) window.dispatchEvent(new PointerEvent('pointermove', {
          pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1, bubbles: true, cancelable: true,
          clientX: at.x + ((i + n) % 6) * step, clientY: at.y + (Math.floor(i / 6) % 6) * step
        }));
      }
      await new Promise(requestAnimationFrame);
    }, { at, step });
    const metricsAfter = (await cdp.send('Performance.getMetrics')).metrics;
    const data = await p.evaluate(() => dragMetrics);
    data.browser = Object.fromEntries(['LayoutCount', 'RecalcStyleCount', 'LayoutDuration', 'RecalcStyleDuration', 'TaskDuration'].map(name => [name, metricsAfter.find(m => m.name === name).value - metricsBefore.find(m => m.name === name).value]));
    data.cpuThrottling = 6;
    report.performance = data;
    if (!baseline) {
      assert.equal(data.labels, 0, 'Dragging must not translate/rewrite all board labels');
      assert.equal(data.rectReads, 0, 'Dragging must reuse board geometry until resize');
      assert.equal(data.fits, 0, 'Ghost/preview updates must not trigger viewport fitting');
    }
    // A final release must win over a pending animation frame and use its own
    // coordinates, not the candidate from the previous frame.
    await p.evaluate(({ at, step }) => {
      const pointer = (type, col) => window.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: type === 'pointerup' ? 0 : 1, clientX: at.x + col * step, clientY: at.y, bubbles: true, cancelable: true }));
      pointer('pointermove', 1); pointer('pointerup', 4);
    }, { at, step });
    await p.mouse.up();
    await settle(p);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('block-blaster.game.v1')));
    if (!baseline) {
      assert.equal(saved.board[0][4], 2, 'The final pointerup position is committed');
      assert.equal(saved.board[0][1], 0, 'A stale frame cannot place a piece');
      assert.equal(saved.moves, 1);
      assert.equal(await p.locator('#drag-ghost').isVisible(), false);
    }
  } finally { await c.close(); }
}
async function interactionCheck(browser) {
  const game = E.newGame();
  game.moves = 1;
  game.board[0] = [5, 5, 5, 5, 5, 5, 5, 0];
  game.board[1][0] = 4;
  game.tray = [{ shape: 'dot', color: 1 }, { shape: 'square', color: 2 }, { shape: 'dot', color: 3 }];
  const { c, p } = await open(browser, { width: 360, height: 620 }, 'ko', game, 'no-preference');
  try {
    const before = await box(p);
    await p.keyboard.press('1');
    assert.equal(await p.locator('.cell.will-clear').count(), 8);
    await p.keyboard.press('ArrowDown');
    assert.equal(await p.locator('.cell.will-clear').count(), 0);
    assert.equal(await p.locator('.cell.filled.color-5').count(), 7);
    assert.equal(await p.locator('.cell[aria-selected="true"]').count(), 1);
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.cell.preview, .cell.invalid, .cell.keyboard-target').count(), 0);
    await p.locator('[data-slot="0"]').tap();
    await p.locator('#cell-0-7').tap();
    assert.equal(await p.locator('.effect-cell').count(), 8);
    assert.equal(await p.locator('.clear-sweep').count(), 1);
    await p.waitForFunction(() => document.getElementById('effects').childElementCount === 0);
    equalBoard(before, await box(p), 'line-clear feedback');
    assert.equal(await p.locator('.cell.filled').count(), 1);
    const saved = await p.evaluate(() => localStorage.getItem('block-blaster.game.v1'));
    assert.equal(JSON.parse(saved).moves, 2);
    const slot = await p.locator('[data-slot="1"]').boundingBox();
    await p.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2);
    await p.mouse.down();
    await p.evaluate(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 150, clientY: 180, isPrimary: true, buttons: 1 }));
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    });
    await p.mouse.up(); await settle(p);
    assert.equal(await p.locator('#drag-ghost').isVisible(), false);
    assert.equal(await p.locator('.cell.preview, .cell.invalid').count(), 0);
    assert.equal(await p.evaluate(() => localStorage.getItem('block-blaster.game.v1')), saved);
    await p.mouse.down(); await p.mouse.move(150, 180); await settle(p);
    assert.equal(await p.locator('#drag-ghost').isVisible(), true);
    await p.setViewportSize({ width: 360, height: 560 });
    await p.mouse.up(); await settle(p);
    assert.equal(await p.locator('#drag-ghost').isVisible(), false);
    assert.equal(await p.evaluate(() => localStorage.getItem('block-blaster.game.v1')), saved);
    const label = await p.locator('#cell-1-0').getAttribute('aria-label');
    await p.locator('#options-button').click();
    await p.locator('#options-language').selectOption('en');
    assert.notEqual(await p.locator('#cell-1-0').getAttribute('aria-label'), label, 'Cached accessibility labels follow the selected language');
    report.interactions = ['preview cleanup', 'line-clear particles and cleanup', 'cancel pending frame', 'resize cancels drag', 'language changes labels'];
  } finally { await c.close(); }
}
(async () => {
  await fs.mkdir(out, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const lang of ['ko', 'en', 'ja', 'zh-Hans']) for (const [width, height] of [[320, 480], [360, 560], [360, 620], [412, 760], [477, 596], [844, 390], [240, 320]]) {
      await layout(browser, { width, height }, lang);
    }
    await performanceCheck(browser);
    if (!baseline) await interactionCheck(browser);
    assert.deepEqual(report.errors, []);
    console.log(JSON.stringify({ layoutCases: report.layout.length, performance: report.performance }, null, 2));
  } finally {
    await fs.writeFile(path.join(out, baseline ? 'baseline-results.json' : 'fixed-results.json'), JSON.stringify(report, null, 2));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
