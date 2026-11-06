const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'artifacts', 'play-console');
fs.mkdirSync(out, {recursive:true});
const image = name => 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'dist', 'assets', name)).toString('base64');
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>네온핏 스토어 그래픽</title><style>
*{box-sizing:border-box}html,body{margin:0;width:1024px;height:500px;overflow:hidden;background:#070d20;font-family:'Malgun Gothic',sans-serif;color:#fff}
main{position:relative;width:1024px;height:500px;background:radial-gradient(ellipse at 78% 47%,#40215c88,transparent 50%),radial-gradient(ellipse at 22% 20%,#12436b77,transparent 58%),#070d20}
main:before{content:'';position:absolute;inset:0;background-image:linear-gradient(#627eb308 1px,transparent 1px),linear-gradient(90deg,#627eb308 1px,transparent 1px);background-size:40px 40px}
.brand{position:absolute;left:42px;top:62px;width:562px;height:282px;object-fit:contain;filter:drop-shadow(0 0 22px #32caff28)}
.icon{position:absolute;right:54px;top:87px;width:292px;height:292px;border-radius:54px;box-shadow:0 12px 80px #351b6d66}
.kicker{position:absolute;left:76px;top:47px;color:#82d8f0;font-size:17px;letter-spacing:6px;font-weight:700}
h1{position:absolute;left:76px;top:332px;margin:0;font-size:31px;letter-spacing:-1.3px;font-weight:700}
p{position:absolute;left:78px;top:384px;margin:0;color:#b3c7e6;font-size:19px;letter-spacing:.2px}
.line{position:absolute;left:76px;bottom:53px;width:80px;height:3px;background:linear-gradient(90deg,#3bd8ff,#f25aff);box-shadow:0 0 14px #a147f8}
</style></head><body><main><div class="kicker">CUT · FIT · CLEAR</div><img class="brand" src="${image('neonfit-logo.png')}" alt="네온핏"><img class="icon" src="${image('app-icon-512.png')}" alt="네온핏 아이콘"><h1>한 번의 컷, 새로운 한 수.</h1><p>블록을 자르고, 빈틈을 채우세요.</p><div class="line"></div></main></body></html>`;
const canvasHtml = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>네온핏 스토어 그래픽</title><style>html,body{margin:0;background:#070d20}canvas{display:block;width:1024px;height:500px}</style></head><body><canvas id="feature-graphic" width="1024" height="500" aria-label="네온핏 스토어 그래픽"></canvas><a id="export-png" download="neonfit-feature-graphic.png">PNG 다운로드</a><script>
const canvas=document.getElementById('feature-graphic'),ctx=canvas.getContext('2d');
ctx.fillStyle='#070d20';ctx.fillRect(0,0,1024,500);
const glow=ctx.createRadialGradient(770,230,0,770,230,470);glow.addColorStop(0,'#35204d');glow.addColorStop(1,'#070d20');ctx.fillStyle=glow;ctx.fillRect(0,0,1024,500);
ctx.strokeStyle='#24314c';ctx.globalAlpha=.18;for(let x=0;x<1024;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,500);ctx.stroke()}for(let y=0;y<500;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1024,y);ctx.stroke()}ctx.globalAlpha=1;
ctx.fillStyle='#82d8f0';ctx.font='700 17px sans-serif';ctx.fillText('C U T  ·  F I T  ·  C L E A R',76,62);
ctx.fillStyle='#ffffff';ctx.font='700 31px "Malgun Gothic", sans-serif';ctx.fillText('한 번의 컷, 새로운 한 수.',76,369);
ctx.fillStyle='#b3c7e6';ctx.font='19px "Malgun Gothic", sans-serif';ctx.fillText('블록을 자르고, 빈틈을 채우세요.',78,412);
const line=ctx.createLinearGradient(76,0,156,0);line.addColorStop(0,'#3bd8ff');line.addColorStop(1,'#f25aff');ctx.fillStyle=line;ctx.fillRect(76,445,80,3);
const logo=new Image(),icon=new Image();let ready=0;function finish(){if(++ready===2){ctx.drawImage(logo,42,62,562,282);ctx.save();ctx.beginPath();ctx.roundRect(678,87,292,292,54);ctx.clip();ctx.drawImage(icon,678,87,292,292);ctx.restore();canvas.setAttribute('data-ready','true');document.getElementById('export-png').href=canvas.toDataURL('image/png')}}logo.onload=finish;icon.onload=finish;logo.src=${JSON.stringify(image('neonfit-logo.png'))};icon.src=${JSON.stringify(image('app-icon-512.png'))};
</script></body></html>`;
fs.writeFileSync(path.join(out,'feature.html'),canvasHtml);
console.log(path.join(out,'feature.html'));
