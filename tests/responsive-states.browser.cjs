const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const E=require('../dist/engine.js');
const solutions=require('./fixtures/challenge-solutions.json');
const base='http://127.0.0.1:4178/';
const output=path.resolve('artifacts/responsive');
const languages=['ko','en','ja','zh-Hans'];
const results=[],errors=[];
const qaSizes=process.env.QA_TINY?[[240,320]]:[[320,480],[844,390],[240,320]];
async function fit(page,selector,name){
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const d=await page.locator(selector).evaluate(e=>{
  const visible=x=>x.getClientRects().length&&!x.closest('[hidden],[data-page-hidden]')&&getComputedStyle(x).visibility!=='hidden';
  const r=e.getBoundingClientRect(),controls=[...e.querySelectorAll('button,select')].filter(visible),m=new DOMMatrixReadOnly(getComputedStyle(e).transform);
  e.scrollTop=999;window.scrollTo(0,999);
  return {r:r.toJSON(),w:innerWidth,h:innerHeight,s:[scrollX,scrollY,e.scrollTop],scale:[m.a,m.d],
   outside:controls.filter(x=>{const b=x.getBoundingClientRect();return b.left<-.5||b.top<-.5||b.right>innerWidth+.5||b.bottom>innerHeight+.5}).map(x=>x.id),
   small:controls.filter(x=>!x.matches('.cut-seam')&&(x.getBoundingClientRect().height<43.5||parseFloat(getComputedStyle(x).fontSize)<13.5)).map(x=>x.id),
   over:[...e.querySelectorAll('.dialog-body,.game-card,.tray-bank,.game-section,.reading-page')].filter(visible).filter(x=>x.scrollHeight>x.clientHeight+1||x.scrollWidth>x.clientWidth+1).map(x=>({id:x.id||x.className,h:x.clientHeight,s:x.scrollHeight,w:x.clientWidth,x:x.scrollWidth}))};
 });
 assert.ok(d.r.width>0&&d.r.top>=0&&d.r.bottom<=d.h+.5&&d.r.left>=0&&d.r.right<=d.w+.5,name+JSON.stringify(d));
 for(const key of ['outside','small','over'])assert.deepEqual(d[key],[],name+' '+key);
 assert.deepEqual(d.scale,[1,1],name+' scaled');assert.deepEqual(d.s,[0,0,0],name+' scrolled');results.push(name);
}
async function reveal(p,selector){
 await p.locator('#options-dialog').waitFor({state:'visible',timeout:5000}).catch(async e=>{await p.screenshot({path:'artifacts/responsive/interaction-failure.png'});console.log(await p.evaluate(()=>({dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.id),hidden:document.querySelector('#game-screen').hidden})));throw e;});
 for(let n=0;n<20;n++){if(await p.locator(selector).isVisible())return;await p.locator('#options-dialog > .page-nav button').last().tap();}
 throw new Error('Unreachable '+selector);
}
async function pages(p,selector,name){
 const nav=p.locator(selector+' > .page-nav');
 await fit(p,selector,name);
 if(await nav.isVisible()){const n=Number((await nav.locator('span').innerText()).split('/')[1]);for(let i=1;i<n;i++){await nav.locator('button').last().tap();await fit(p,selector,name+'-page'+i);}}
}
function win(index){let s=E.newChallenge(E.CHALLENGES[index].id);for(const [action,...args]of solutions[s.challenge.id])s=E[action](s,...args).state;return s;}
const failed=E.newChallenge(E.CHALLENGES[0].id);failed.moves=E.CHALLENGES[0].moves;failed.over=true;
const over=E.newGame();over.board=Array.from({length:8},(_,r)=>Array.from({length:8},(_,c)=>(r+c)%2));over.tray=[{shape:'h2',color:1}];over.cutsLeft=0;over.over=true;
let fragments=E.restore({...E.newGame(),version:5,score:24000,cutsLeft:27});fragments.tray=Array.from({length:3},()=>({shape:'bigSquare',color:2}));
for(let i=0;i<24;i++){const slot=fragments.tray.findIndex(p=>E.cutOptions(p).length),cut=E.cutOptions(fragments.tray[slot])[0];fragments=E.cut(fragments,slot,cut.axis,cut.at).state;}
const reward=E.newGame();reward.cutsLeft=0;reward.tray=[{shape:'v5',color:1},{shape:'h5',color:2},{shape:'bigSquare',color:3}];
const states=[['won',win(0),0],['chapter-won',win(19),19],['all-won',win(199),199],['failed',failed,0],['over',over,-1],['27-fragments',fragments,-1],['reward',reward,-1]];
(async()=>{const browser=await chromium.launch();try{
 for(const lang of process.env.QA_INTERACTIONS?[]:languages)for(const [width,height]of qaSizes)for(const [name,state,index]of states){
  const c=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});c.setDefaultTimeout(6000);
  await c.addInitScript(({state,index,stages})=>{
   localStorage.setItem(state.challenge?'block-blaster.challenge.v1':'block-blaster.game.v1',JSON.stringify(state));
   localStorage.setItem('block-blaster.progress.v1',JSON.stringify(Object.fromEntries(stages.slice(0,Math.max(index,0)).map(s=>[s.id,{stars:3,moves:1,score:100}]))));
   window.NeonAdsBridge={postMessage(){}};
  },{state,index,stages:E.CHALLENGES});
  const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'?lang='+lang);
  await p.evaluate(()=>NeonAdsBridge.onmessage({data:JSON.stringify({type:'status',rewardedReady:true,interstitialReady:false,privacyRequired:true})}));
  await p.locator('#start-game-button').tap();await p.locator(state.challenge?'#choose-challenge':'#choose-classic').tap();if(state.challenge)await p.locator('#play-original').tap();
  const selector=state.over?(state.challenge?'#challenge-result-dialog':'#gameover-dialog'):'#game-screen';await p.locator(selector).waitFor({state:'visible'});await pages(p,selector,`${lang}-${width}-${name}`);
  if(name==='27-fragments'){
   if(await p.locator('#pieces-toggle').isVisible())await p.locator('#pieces-toggle').tap();
   const slots=[];for(let pg=0;pg<9;pg++){slots.push(...await p.locator('.tray-slot:not(.used)').evaluateAll(es=>es.map(e=>Number(e.dataset.slot))));await fit(p,'#game-screen',`${lang}-${width}-fragment-page${pg}`);if(pg<8)await p.locator('#tray-next').tap();}
   assert.deepEqual(slots,Array.from({length:27},(_,i)=>i));
   await p.locator('[data-slot="26"]').tap();await p.locator('#cell-7-7').tap();
   const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('block-blaster.game.v1')));assert.equal(saved.board[7][7],2);assert.equal(saved.moves,1);
   await fit(p,'#game-screen',`${lang}-${width}-last-fragment-placement`);
  }
  if(name==='reward'){
   assert.equal(await p.locator('#reward-cut-button').isVisible(),true);
   await p.locator('#options-button').tap();await fit(p,'#options-dialog',`${lang}-${width}-native-options`);
   await p.locator('#options-resume').tap();
   // Emulate the WebView height shrinking when the native banner appears.
   await p.setViewportSize({width,height:height-60});await fit(p,'#game-screen',`${lang}-${width}-banner-resize`);
  }
  await c.close();
 }
 console.log('PASS result screens, 27 fragments, native reward/options, banner resizing');
 // Native-size edge tapping, actual touch dragging, rotation and swiping.
 for(const viewport of [{width:320,height:480},{width:844,height:390}]){
  const c=await browser.newContext({viewport,isMobile:true,hasTouch:true,reducedMotion:'reduce'});const s=E.newGame();s.tray=[{shape:'dot',color:1},{shape:'dot',color:2},{shape:'dot',color:3}];
  await c.addInitScript(s=>localStorage.setItem('block-blaster.game.v1',JSON.stringify(s)),s);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'?lang=ja');await p.locator('#start-game-button').tap();await p.locator('#choose-classic').tap();await fit(p,'#game-screen','drag-start');
  await p.locator('[data-slot="0"]').tap();await p.locator('#cell-7-7').tap();
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('block-blaster.game.v1')).board[7][7]),1);
  const coords=await p.evaluate(()=>{const a=document.querySelector('[data-slot="1"]').getBoundingClientRect(),b=document.querySelector('#cell-6-7').getBoundingClientRect();return {from:{x:a.x+a.width/2,y:a.y+a.height/2},to:{x:b.x+b.width/2,y:b.y+b.height/2+66}}});
  let cdp=await c.newCDPSession(p);await p.waitForTimeout(150);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[coords.from]});
  await p.waitForTimeout(50);
  for(let i=1;i<=8;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:coords.from.x+(coords.to.x-coords.from.x)*i/8,y:coords.from.y+(coords.to.y-coords.from.y)*i/8}]});await p.waitForTimeout(30);}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await cdp.detach();
  await p.waitForTimeout(450);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('block-blaster.game.v1')).board[6][7]),2);
  await fit(p,'#game-screen','touch-drag-unscaled');
  const before=await p.evaluate(()=>localStorage.getItem('block-blaster.game.v1'));await p.setViewportSize({width:477,height:596});await p.setViewportSize(viewport);await fit(p,'#game-screen','rotation');assert.equal(await p.evaluate(()=>localStorage.getItem('block-blaster.game.v1')),before);
  // Let Chromium finish its viewport-change tap suppression before the next
  // gesture. The fit and saved-state assertions above run immediately.
  await p.waitForTimeout(500);
  // A swipe in the title never scrolls or moves the game viewport.
  cdp=await c.newCDPSession(p);
  await p.locator('#options-button').tap();await reveal(p,'#mode-home-button');await p.locator('#mode-home-button').tap();await p.keyboard.press('Escape');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:viewport.width/2,y:viewport.height-40}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:viewport.width/2,y:40}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await fit(p,'#title-screen','swipe');await c.close();
 }
 console.log('PASS unscaled edge tapping, actual touch dragging, rotation, swiping');
 // Every stage remains reachable through pages sized to the available area.
 {
  const c=await browser.newContext({viewport:{width:477,height:596},hasTouch:true,isMobile:true});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'?lang=en');await p.locator('#start-game-button').tap();await p.locator('#choose-challenge').tap();await p.locator('#play-original').tap();await p.locator('#stage-select-button').tap();const ids=[];
  for(let chapter=0;chapter<10;chapter++){await p.locator('#chapter-select').selectOption(String(chapter));for(let pg=0;pg<20;pg++){ids.push(...await p.locator('.stage-card').evaluateAll(es=>es.map(e=>e.id)));if(await p.locator('#stages-next').isDisabled())break;await p.locator('#stages-next').tap();}}
  assert.deepEqual(ids,Array.from({length:200},(_,i)=>'stage-card-'+i));await c.close();results.push('all-200-stages');
 }
 // The exported single file retains both the fitting code and offline policy pages.
 {
  const c=await browser.newContext({viewport:{width:320,height:480},hasTouch:true,isMobile:true});const p=await c.newPage(),requests=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>requests.push(r.url()));await p.goto(pathToFileURL(path.resolve('../neon-fit.html')).href+'?lang=ja');await fit(p,'#title-screen','standalone-title');await p.locator('#start-game-button').tap();await p.locator('#choose-classic').tap();await p.locator('#options-button').tap();await reveal(p,'#privacy-policy-button');await p.locator('#privacy-policy-button').tap();await fit(p,'#privacy-policy-dialog','standalone-policy');await p.frames()[1].locator('.policy-reader').waitFor();assert.equal(requests.filter(url=>/^https?:/.test(url)).length,0);await c.close();
 }
 assert.deepEqual(errors,[]);await fs.writeFile(path.join(output,'state-results.json'),JSON.stringify({checks:results.length,results,errors},null,2));console.log('PASS',results.length,'additional state and interaction checks');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
