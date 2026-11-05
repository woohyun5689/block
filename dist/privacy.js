(() => {
  'use strict';
  const items = {ko:[],en:[]}; let heading;
  document.body.querySelectorAll('h1,h2,p').forEach(node => {
    if (node.matches('h1,h2')) { heading = node.textContent; return; }
    items[node.closest('[lang="en"]') ? 'en' : 'ko'].push({heading,node});
  });
  const reader = document.createElement('main'); reader.className = 'policy-reader';
  const selector = document.createElement('nav'); selector.className = 'policy-languages'; selector.setAttribute('aria-label','Language');
  const content = document.createElement('div'); content.className = 'policy-content';
  const navigation = document.createElement('nav'), source = document.createElement('div'); source.hidden = true;
  Object.values(items).flat().forEach(item => source.append(item.node));
  document.body.append(reader,source); reader.append(selector,content,navigation);
  Array.from(document.body.children).forEach(node => { if (node !== reader && node !== source && !node.matches('script,.viewport-safe-area')) node.remove(); });
  let language = 'ko';
  try { language = (parent.document.documentElement.lang || navigator.language).startsWith('ko') ? 'ko' : 'en'; } catch { /* Direct navigation. */ }
  const pager = NeonViewport.textPager(content,navigation,()=>items[language],key=>language==='en' ? key==='이전 페이지'?'Previous page':'Next page' : key);
  function show(code) {
    language = code; document.documentElement.lang = code;
    selector.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed',String(button.lang===code)));
    pager.reset();
  }
  for (const [code,name] of [['ko','한국어'],['en','English']]) {
    const button = document.createElement('button'); button.type='button'; button.textContent=name; button.lang=code;
    button.addEventListener('click',()=>show(code)); selector.append(button);
  }
  source.querySelectorAll('a').forEach(link=>{link.target='_blank';link.rel='noopener noreferrer';});
  show(language);
})();
