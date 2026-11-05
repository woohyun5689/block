// Run against `node server.cjs` with PORT=4178 and Playwright available.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const E = require('../dist/engine.js');
const base = process.env.QA_URL || 'http://127.0.0.1:4178/';
const output = path.resolve('artifacts/no-scroll');
const languages = ['ko', 'en', 'ja', 'zh-Hans'];
const sizes = [[320,480], [320,568], [360,640], [390,844], [477,596], [600,400], [844,390], [1280,720], [1920,1080], [240,320]];
const fixture = E.newGame();
fixture.tray = [{shape:'v5',color:1},{shape:'h5',color:2},{shape:'bigSquare',color:3}];
const progress = Object.fromEntries(E.CHALLENGES.slice(0,178).map(stage => [stage.id,{stars:3,moves:1,score:100}]));
const report = [], errors = [];
async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
}
async function audit(page, scope, name) {
  await settle(page);
  const data = await page.locator(scope).evaluate(element => {
    const visible = e => e.getClientRects().length && !e.closest('[hidden]') && getComputedStyle(e).visibility !== 'hidden';
    const box = element.getBoundingClientRect(), viewport = window.visualViewport;
    const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
    const controls = Array.from(element.querySelectorAll('button, select, summary, iframe, [role="grid"]')).filter(visible);
    const outside = controls.filter(control => {
      const r = control.getBoundingClientRect();
      return r.left < -.6 || r.top < -.6 || r.right > width + .6 || r.bottom > height + .6;
    }).map(e => e.id || e.className || e.tagName);
    const scrollable = [element, ...element.querySelectorAll('*')].filter(visible).filter(e => {
      const css = getComputedStyle(e);
      return (/auto|scroll/.test(css.overflowY) && e.scrollHeight > e.clientHeight + 1) || (/auto|scroll/.test(css.overflowX) && e.scrollWidth > e.clientWidth + 1);
    }).map(e => e.id || e.className || e.tagName);
    window.scrollTo(100, 100); element.scrollTop = 100; element.scrollLeft = 100;
    return {outside,scrollable,box:box.toJSON(),width,height,scroll:[scrollX,scrollY,element.scrollLeft,element.scrollTop],scale:element.style.getPropertyValue('--surface-scale')};
  });
  assert.deepEqual(data.outside, [], name + ': controls outside viewport');
  assert.ok(data.box.width > 0 && data.box.height > 0, name + ': surface must remain open');
  assert.deepEqual(data.scrollable, [], name + ': scroll container');
  assert.deepEqual(data.scroll, [0,0,0,0], name + ': programmatic/focus scrolling');
  assert.ok(data.box.left >= -.6 && data.box.top >= -.6 && data.box.right <= data.width + .6 && data.box.bottom <= data.height + .6, name + ': surface outside viewport ' + JSON.stringify(data));
  await page.mouse.move(data.width / 2, data.height / 2);
  await page.mouse.wheel(100, 600); await page.keyboard.press('PageDown'); await page.keyboard.press('End');
  assert.deepEqual(await page.locator(scope).evaluate(e => [scrollX,scrollY,e.scrollLeft,e.scrollTop]),[0,0,0,0],name + ': input scrolling');
  report.push({name,scale:data.scale});
}
(async () => {
  await fs.mkdir(output,{recursive:true});
  const browser = await chromium.launch({headless:true});
  try {
    for (const language of languages) for (const [width,height] of sizes) {
      const context = await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      context.setDefaultTimeout(6000);
      await context.addInitScript(({fixture,progress}) => {
        localStorage.setItem('block-blaster.game.v1',JSON.stringify(fixture));
        localStorage.setItem('block-blaster.progress.v1',JSON.stringify(progress));
      },{fixture,progress});
      const page = await context.newPage(); page.on('pageerror',error => errors.push(error.message));
      const prefix = `${language}-${width}x${height}`;
      const check = (scope,name) => audit(page,scope,prefix+'-'+name);
      await page.goto(base+'?lang='+language);
      await page.locator('.title-logo.logo-ready').waitFor();
      await check('#title-screen','title');
      await page.locator('#title-help-button').tap();
      for (let i=0;i<6;i++) {
        await check('#rules-dialog','help-'+i);
        if (i<5) await page.locator('#rules-dialog .page-nav button').last().tap();
      }
      assert.equal(await page.locator('#rules-dialog .page-nav button').last().isDisabled(),true);
      await page.locator('#rules-dialog .close-dialog').first().tap();
      await page.locator('#start-game-button').tap(); await check('#mode-select-screen','modes');
      await page.locator('#choose-classic').tap(); await check('#game-screen','classic');
      await page.locator('#cut-button').tap(); await page.locator('[data-slot="0"]').tap();
      await check('#cut-dialog','v5-before');
      await page.locator('#cut-seam-horizontal-3').tap(); await check('#cut-dialog','v5-after');
      if (language==='ja' && width===477) await page.screenshot({path:path.join(output,'ja-cut-fixed.png')});
      await page.locator('#confirm-cut').tap(); await check('#game-screen','cut-fragments');
      assert.equal(await page.locator('#cuts-left').innerText(),'2');
      const afterCut = await page.evaluate(() => localStorage.getItem('block-blaster.game.v1'));
      await page.locator('#cut-button').tap(); await page.locator('[data-slot="2"]').tap();
      await page.locator('#cut-seam-vertical-2').tap(); await check('#cut-dialog','h5-after');
      await page.locator('#cut-dialog .close-dialog').first().tap();
      assert.equal(await page.evaluate(() => localStorage.getItem('block-blaster.game.v1')),afterCut,'Cancel preserves the game');
      await page.locator('#options-button').tap(); await check('#options-dialog','options');
      await page.locator('#options-language').selectOption(language==='en'?'ja':'en');
      await check('#options-dialog','language-change');
      await page.locator('#options-language').selectOption(language);
      await page.locator('#privacy-policy-button').tap(); await check('#privacy-policy-dialog','policy-dialog');
      const policy = page.frames().find(frame => frame!==page.mainFrame());
      await policy.locator('.policy-reader').waitFor();
      for (const code of ['ko','en']) {
        await policy.locator(`.policy-languages button[lang="${code}"]`).click();
        const count = Number((await policy.locator('.page-nav span').innerText()).split('/')[1]);
        for (let p=0;p<count;p++) {
          await policy.evaluate(() => window.NeonViewport.fit());
          const fit=await policy.locator('.policy-reader').evaluate(element=>{
            const r=element.getBoundingClientRect();window.scrollTo(0,999);
            return {top:r.top,bottom:r.bottom,height:innerHeight,scroll:scrollY,text:element.innerText};
          });
          assert.ok(fit.top>=0&&fit.bottom<=fit.height+.5,prefix+' policy '+code+' '+p);
          assert.equal(fit.scroll,0);
          if(p<count-1) await policy.locator('.page-nav button').last().click();
        }
      }
      await page.locator('#privacy-policy-dialog .close-dialog').tap();
      await page.locator('#mode-home-button').tap(); await page.locator('#choose-challenge').tap();
      await check('#game-screen','challenge');
      await page.locator('#stage-select-button').tap();
      await check('#stages-dialog','stages');
      assert.equal(await page.locator('.stage-card').count(),4);
      await page.locator('#chapter-select').selectOption('0');
      for(let i=0;i<4;i++) {await page.locator('#stages-next').tap();await check('#stages-dialog','stage-page-'+(i+2));}
      assert.equal(await page.locator('#stages-next').isDisabled(),true);
      await page.locator('#go-current-stage').tap();
      assert.equal(await page.locator('.stage-card.current').count(),1);
      if(language==='ja'&&width===477) await page.screenshot({path:path.join(output,'ja-stages-fixed.png')});
      await page.locator('#stages-dialog .close-dialog').tap();
      await page.locator('#options-button').tap();
      // Current challenge may be pristine: use a legal placement first to show confirmation.
      await page.locator('#options-resume').tap();
      const legal=await page.evaluate(()=>{
        const game=JSON.parse(localStorage.getItem('block-blaster.challenge.v1'));
        for(let i=0;i<game.tray.length;i++){const placements=BlockEngine.placements(game.board,game.tray[i]);if(placements.length)return {slot:i,at:placements[0]};}
      });
      await page.locator(`[data-slot="${legal.slot}"]`).tap();await page.locator(`#cell-${legal.at[0]}-${legal.at[1]}`).tap();
      await page.locator('#options-button').tap();await page.locator('#new-game-button').tap();await check('#restart-dialog','restart');
      await context.close(); console.log('PASS',prefix);
    }
    assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(output,'browser-results.json'),JSON.stringify({checks:report.length,report,errors},null,2));
    console.log('PASS',report.length,'screen checks across',languages.length*sizes.length,'language/viewport combinations.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
