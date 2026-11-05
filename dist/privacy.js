(() => {
  'use strict';
  // Preserve the policy verbatim; present each paragraph on a separate page.
  const sections = { ko: [], en: [] };
  let heading;
  document.body.querySelectorAll('h1, h2, p').forEach(element => {
    if (element.matches('h1, h2')) { heading = element; return; }
    const page = document.createElement('section');
    const title = document.createElement('h2'); title.textContent = heading.textContent;
    page.append(title, element.cloneNode(true));
    sections[element.closest('[lang="en"]') ? 'en' : 'ko'].push(page);
  });
  const reader = document.createElement('main'); reader.className = 'policy-reader'; reader.dataset.fitSurface = '';
  const selector = document.createElement('nav'); selector.className = 'policy-languages'; selector.setAttribute('aria-label', 'Language');
  for (const [code, name] of [['ko', '한국어'], ['en', 'English']]) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = name; button.lang = code;
    button.addEventListener('click', () => show(code)); selector.append(button);
  }
  const content = document.createElement('div'), navigation = document.createElement('nav');
  reader.append(selector, content, navigation);
  document.body.append(reader);
  Array.from(document.body.children).forEach(element => { if (element !== reader && !element.matches('script, .viewport-safe-area')) element.remove(); });
  let activePager;
  function show(code) {
    document.documentElement.lang = code;
    content.replaceChildren(...sections[code]); navigation.replaceChildren();
    selector.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.lang === code)));
    activePager?.destroy();
    activePager = window.NeonViewport.pager(sections[code], navigation, key => code === 'en' ? key === '이전 페이지' ? 'Previous page' : 'Next page' : key);
    reader.querySelectorAll('a').forEach(link => { link.target = '_blank'; link.rel = 'noopener noreferrer'; });
    window.NeonViewport.schedule();
  }
  let initial = 'ko';
  try { initial = (parent.document.documentElement.lang || navigator.language).startsWith('ko') ? 'ko' : 'en'; } catch { /* Direct policy navigation. */ }
  show(initial);
})();
