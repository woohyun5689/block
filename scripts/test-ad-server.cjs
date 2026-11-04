// Local integration fixture only. Not included in dist or the Android APK.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../dist/engine.js');
const root = path.resolve(__dirname, '../dist');
const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml'};
function fixture(scenario) {
  let state = E.newGame(() => 0.1);
  state.cutsLeft = 0; state.moves = 1; state.score = 10;
  state.tray = [{shape: 'h2', color: 1}, {shape: 'h3', color: 2}, {shape: 'square', color: 3}];
  state.adRoundId = 'fixture_round';
  if (scenario === 'banner') state.cutsLeft = E.CUTS_PER_GAME;
  const challenge = E.newChallenge(E.CHALLENGES[E.CHALLENGES.length - 1].id);
  const unlockedProgress = Object.fromEntries(E.CHALLENGES.map(stage => [stage.id, {stars: 3, moves: stage.par, score: 0}]));
  if (['rescue', 'interstitial', 'recovery', 'failure'].includes(scenario)) {
    state.board = Array.from({length: 8}, (_, r) => Array.from({length: 8}, (_, c) => (r + c) % 2 ? 0 : 1));
    state.tray = [{shape: scenario === 'interstitial' ? 'bigSquare' : 'h2', color: 1}, null, null];
    state.over = true;
  }
  return `<script>
  (() => {
    const scenario = ${JSON.stringify(scenario)}, seeded = 'seed:' + location.search;
    if (!sessionStorage.getItem(seeded) || sessionStorage.getItem('active-fixture') !== location.search) {
      localStorage.setItem('block-blaster.game.v1', ${JSON.stringify(JSON.stringify(state))});
      localStorage.setItem('block-blaster.mode.v1', 'classic');
      if (scenario === 'banner-challenge') {
        localStorage.setItem('block-blaster.challenge.v1', ${JSON.stringify(JSON.stringify(challenge))});
        localStorage.setItem('block-blaster.progress.v1', ${JSON.stringify(JSON.stringify(unlockedProgress))});
      }
      localStorage.setItem('neon-fit.ad-policy.v1', JSON.stringify({rounds: 5, sinceAd: 2, lastFullscreen: 0}));
      localStorage.removeItem('fixture.pending');
      if (scenario === 'recovery') localStorage.setItem('fixture.pending', JSON.stringify({roundId: 'fixture_round', token: 'recovered_receipt'}));
      sessionStorage.setItem(seeded, '1');
      sessionStorage.setItem('active-fixture', location.search);
    }
    if (scenario === 'web') return;
    let showing = false;
    const send = message => window.NeonAdsBridge.onmessage?.({data: JSON.stringify(message)});
    const status = () => send({type: 'status', rewardedReady: !showing && scenario !== 'failure', interstitialReady: !showing, privacyRequired: false,
      pendingReward: JSON.parse(localStorage.getItem('fixture.pending'))});
    window.NeonAdsBridge = {postMessage(raw) {
      const message = JSON.parse(raw);
      if (['ready','refresh'].includes(message.action)) { status(); return; }
      if (message.action === 'ackReward') { localStorage.removeItem('fixture.pending'); return; }
      if (!['rewarded','interstitial'].includes(message.action)) return;
      showing = true;
      send({type: 'shown', id: message.id, format: message.action}); status();
      const dialog = document.createElement('dialog');
      dialog.id = 'fixture-ad'; dialog.style.textAlign = 'center';
      const title = document.createElement('h2'); title.textContent = message.action === 'rewarded' ? '보상형 광고 테스트' : '전면 광고 테스트';
      const description = document.createElement('p'); description.textContent = '로컬 SDK 콜백 검증 화면';
      const close = document.createElement('button'); close.className = 'primary-button'; close.textContent = message.action === 'rewarded' ? '보상 지급 후 닫기' : '광고 닫기';
      const cancel = document.createElement('button'); cancel.className = 'secondary-button'; cancel.textContent = '보상 없이 닫기';
      const finish = earned => {
        if (earned && message.action === 'rewarded') {
          const receipt = {roundId: message.roundId, token: 'fixture_receipt'};
          localStorage.setItem('fixture.pending', JSON.stringify(receipt));
          send({type: 'reward', receipt}); send({type: 'reward', receipt});
        }
        dialog.close(); dialog.remove(); showing = false;
        send({type: 'result', id: message.id, status: earned ? 'rewarded' : 'dismissed'}); status();
      };
      close.onclick = () => finish(message.action === 'rewarded'); cancel.onclick = () => finish(false);
      dialog.addEventListener('cancel', event => {event.preventDefault(); finish(false);});
      dialog.append(title, description, close);
      if (message.action === 'rewarded') dialog.append(cancel);
      document.body.append(dialog); dialog.showModal();
    }};
  })();
  </script>`;
}
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1:4174');
  if (url.pathname === '/phone') {
    const width = Math.max(320, Math.min(480, Number(url.searchParams.get('width')) || 393));
    const height = Math.max(600, Math.min(900, Number(url.searchParams.get('height')) || 780));
    const scenario = ['banner', 'reward', 'banner-challenge'].includes(url.searchParams.get('case')) ? url.searchParams.get('case') : 'banner';
    const lang = ['ko', 'en', 'ja', 'zh-Hans'].includes(url.searchParams.get('lang')) ? url.searchParams.get('lang') : 'ko';
    const query = new URLSearchParams({case: scenario, lang});
    response.writeHead(200, {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store'});
    response.end(`<!doctype html><html lang="ko" translate="no"><meta charset="utf-8"><title>네온핏 배너 레이아웃 검증</title>
      <style>body{margin:0;padding:16px;background:#dce3ec;font:14px sans-serif;color:#233044;display:grid;justify-content:center;gap:10px}p{margin:0;text-align:center}.phone{width:${width}px;height:${height}px;display:flex;flex-direction:column;background:#080d21;box-shadow:0 4px 24px #18243755}iframe{border:0;display:block;width:100%;flex:1;min-height:0}.banner{box-sizing:border-box;height:62px;flex-shrink:0;padding-top:12px;background:#080d21}.ad{height:50px;display:grid;place-items:center;background:#e7edf4;border-top:1px solid #afbac8;color:#526077;font-size:12px}</style>
      <p>${width} × ${height} · 네이티브 배너 공간 모의 검증</p><section class="phone"><iframe id="game" src="/?${query}"></iframe><div class="banner"><div class="ad">테스트 배너 영역 · 실제 광고 아님</div></div></section></html>`);
    return;
  }
  const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
  try {
    let body = fs.readFileSync(file);
    if (path.basename(file) === 'index.html') body = Buffer.from(body.toString().replace('<script src="i18n.js"', fixture(url.searchParams.get('case') || 'web') + '<script src="i18n.js"'));
    response.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
    response.end(body);
  } catch { response.writeHead(404); response.end(); }
});
server.listen(4174, '127.0.0.1', () => console.log('Ad integration fixture: http://127.0.0.1:4174'));
