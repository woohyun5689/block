const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright'),E=require('../dist/engine.js');
const sizes=process.env.QA_TINY?[[240,320]]:[[320,480],[360,640],[477,596],[390,844],[600,400],[844,390],[1280,720],[240,320]];
const report=[],errors=[];
async function settle(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function audit(p,scope,name){
 await settle(p);
 const data=await p.locator(scope).evaluate(e=>{
  const visible=x=>x.getClientRects().length&&!x.closest('[hidden],[data-page-hidden]')&&getComputedStyle(x).visibility!=='hidden';
  const controls=[...e.querySelectorAll('button,select')].filter(visible),r=e.getBoundingClientRect(),m=new DOMMatrixReadOnly(getComputedStyle(e).transform);
  const off=controls.filter(x=>{const b=x.getBoundingClientRect();return b.left<-.5||b.top<-.5||b.right>innerWidth+.5||b.bottom>innerHeight+.5}).map(x=>x.id||x.className);
  const tiny=controls.filter(x=>!x.matches('.cut-seam')&&(x.getBoundingClientRect().height<43.5||parseFloat(getComputedStyle(x).fontSize)<13.5)).map(x=>({id:x.id||x.className,h:x.getBoundingClientRect().height,font:getComputedStyle(x).fontSize}));
  const over=[...e.querySelectorAll('.dialog-body,#stage-list,.reading-page,.cut-workspace,.cut-editor,.cut-results,.game-section,.game-card,.tray-bank')].filter(visible).filter(x=>x.scrollHeight>x.clientHeight+1||x.scrollWidth>x.clientWidth+1).map(x=>({id:x.id||x.className,client:[x.clientWidth,x.clientHeight],scroll:[x.scrollWidth,x.scrollHeight]}));
  window.scrollTo(99,999);e.scrollTop=999;
  return {box:r.toJSON(),off,tiny,over,scale:[m.a,m.d],scroll:[scrollX,scrollY,e.scrollTop]};
 });
 assert.ok(data.box.width>0,name+' is hidden');assert.deepEqual(data.scale,[1,1],name+' must not scale');assert.deepEqual(data.off,[],name+' controls off-screen');assert.deepEqual(data.tiny,[],name+' small controls');assert.deepEqual(data.over,[],name+' content overflows');assert.deepEqual(data.scroll,[0,0,0],name+' scrolling');report.push(name);
}
async function reveal(p,selector,dialog='#options-dialog'){
 for(let pass=0;pass<2;pass++){
  for(let i=0;i<20;i++){
   if(await p.locator(selector).isVisible())return;
   const next=p.locator(dialog+' > .page-nav button').last();if(!await next.isVisible()||await next.isDisabled())break;await next.click();
  }
  const prev=p.locator(dialog+' > .page-nav button').first();for(let i=0;i<20&&await prev.isVisible()&&!await prev.isDisabled();i++)await prev.click();
 }
 throw new Error('Unreachable '+selector);
}
(async()=>{const b=await chromium.launch();try{
 await fs.mkdir('artifacts/responsive',{recursive:true});
 for(const lang of ['ko','en','ja','zh-Hans'])for(const [width,height]of sizes){
  const c=await b.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});c.setDefaultTimeout(6000);
  const game=E.newGame();game.tray=[{shape:'v5',color:1},{shape:'h5',color:2},{shape:'bigSquare',color:3}];
  await c.addInitScript(s=>localStorage.setItem('block-blaster.game.v1',JSON.stringify(s)),game);
  const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));const name=lang+'-'+width+'x'+height,check=(s,n)=>audit(p,s,name+'-'+n);
  await p.goto('http://127.0.0.1:4178/?lang='+lang);await p.locator('.title-logo.logo-ready').waitFor();await check('#title-screen','title');
  await p.locator('#title-help-button').tap();await check('#rules-dialog','help');
  let pages=Number((await p.locator('#rules-dialog > .page-nav span').innerText()).split('/')[1]);assert.ok(pages<70,'Prose must paginate into sensible pages');
  for(let i=1;i<pages;i++){await p.locator('#rules-dialog > .page-nav button').last().tap();await check('#rules-dialog','help-'+i);}
  await p.locator('#rules-dialog .close-dialog').first().tap();await p.locator('#start-game-button').tap();await check('#mode-select-screen','modes');
  await p.locator('#choose-classic').tap();await check('#game-screen','game');
  await p.locator('#cut-button').tap();await p.locator('[data-slot="0"]').tap();await check('#cut-dialog','cut-open');
  await p.locator('#cut-seam-horizontal-3').tap();await check('#cut-dialog','cut-preview');
  if(lang==='ja'&&width===477)await p.screenshot({path:'artifacts/responsive/ja-cut-477.png'});
  if(lang==='ja'&&width===320)await p.screenshot({path:'artifacts/responsive/ja-cut-320.png'});
  await p.locator('#confirm-cut').tap();await check('#game-screen','fragments');
  await p.locator('#cut-button').tap();await p.locator('[data-slot="2"]').tap();await check('#cut-dialog','horizontal-open');await p.locator('#cut-seam-vertical-2').tap();await check('#cut-dialog','horizontal-preview');await p.locator('#cut-dialog .close-dialog').first().tap();
  await p.locator('#options-button').tap();await check('#options-dialog','options');await p.locator('#options-language').selectOption(lang==='en'?'ja':'en');await check('#options-dialog','language-switch');await p.locator('#options-language').selectOption(lang);
  await reveal(p,'#privacy-policy-button');await p.locator('#privacy-policy-button').tap();await check('#privacy-policy-dialog','privacy');
  const f=p.frames()[1];await f.locator('.policy-reader').waitFor();
  for(const code of ['ko','en']){await f.locator('.policy-languages button[lang="'+code+'"]').click();await f.evaluate(()=>NeonViewport.fit());let n=Number((await f.locator('.page-nav span').innerText()).split('/')[1]);assert.ok(n<100,'Policy pages');for(let j=0;j<n;j++){const d=await f.locator('.policy-content').evaluate(e=>({h:e.clientHeight,s:e.scrollHeight,w:e.clientWidth,x:e.scrollWidth,font:getComputedStyle(e.querySelector('p')).fontSize,m:new DOMMatrixReadOnly(getComputedStyle(document.querySelector('main')).transform).a}));assert.equal(d.m,1);assert.equal(d.font,'14px');assert.ok(d.s<=d.h+1&&d.x<=d.w+1,name+' policy '+JSON.stringify(d));if(j<n-1)await f.locator('.page-nav button').last().click();}}
  await p.locator('#privacy-policy-dialog .close-dialog').tap();await reveal(p,'#mode-home-button');await p.locator('#mode-home-button').tap();await p.locator('#choose-challenge').tap();await check('#difficulty-dialog','difficulty');await p.locator('#play-original').tap();await check('#game-screen','challenge');
  if(await p.locator('#pieces-toggle').isVisible()){await p.locator('#pieces-toggle').tap();await check('#game-screen','challenge-pieces');await p.locator('#pieces-toggle').tap();}
  if(await p.locator('#goals-button').isVisible()){await p.locator('#goals-button').tap();await check('#goals-dialog','goals');await p.locator('#goals-dialog .close-dialog').first().tap();}
  await p.locator('#stage-select-button').tap();await check('#stages-dialog','stages');
  if(lang==='ja'&&width===477)await p.screenshot({path:'artifacts/responsive/ja-stages-477.png'});
  for(let i=0;i<3&&!await p.locator('#stages-next').isDisabled();i++){await p.locator('#stages-next').tap();await check('#stages-dialog','stage-page-'+i);}
  await c.close();console.log('PASS',name);
 }
 assert.deepEqual(errors,[]);await fs.writeFile('artifacts/responsive/browser-results.json',JSON.stringify({checks:report.length,report,errors},null,2));console.log('PASS',report.length,'responsive checks; unscaled text and controls.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
