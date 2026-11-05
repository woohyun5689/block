(() => {
  'use strict';
  const root = document.documentElement;
  const beforeFit = new Set(), pagers = new Set();
  let frame = 0, language = root.lang;
  const put = (element, name, value) => {
    if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
  };
  const safeArea = document.createElement('div');
  safeArea.className = 'viewport-safe-area'; safeArea.ariaHidden = 'true';
  document.body.append(safeArea);
  function fit() {
    frame = 0;
    const viewport = window.visualViewport;
    const safe = getComputedStyle(safeArea);
    const left = parseFloat(safe.paddingLeft) || 0, right = parseFloat(safe.paddingRight) || 0;
    const top = parseFloat(safe.paddingTop) || 0, bottom = parseFloat(safe.paddingBottom) || 0;
    const width = Math.max(1, (viewport?.width || innerWidth) - left - right);
    const height = Math.max(1, (viewport?.height || innerHeight) - top - bottom);
    put(root, '--viewport-width', `${width}px`);
    put(root, '--viewport-height', `${height}px`);
    put(root, '--viewport-x', `${(viewport?.offsetLeft || 0) + left + width / 2}px`);
    put(root, '--viewport-y', `${(viewport?.offsetTop || 0) + top + height / 2}px`);
    if (language !== root.lang) {
      language = root.lang;
      pagers.forEach(pager => pager.refresh());
    }
    beforeFit.forEach(callback => callback({ width, height }));
    document.querySelectorAll('[data-fit-surface], #title-screen, #mode-select-screen, #game-screen, dialog[open]').forEach(surface => {
      if (!surface.offsetWidth || !surface.offsetHeight) return;
      const gutter = surface.matches('dialog, .policy-reader') ? 8 : 2;
      // Measure the untransformed box. Scaling also preserves pointer hit testing
      // and keeps every control reachable on short, rotated or zoomed viewports.
      const scale = Math.max(.001, Math.min(1, (width - gutter * 2) / (surface.offsetWidth + 1), (height - gutter * 2) / (surface.offsetHeight + 1)));
      put(surface, '--surface-scale', String(Math.floor(scale * 10000) / 10000));
    });
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(fit);
  }
  function pager(pages, navigation, translate = key => window.NeonI18n?.t(key) || key) {
    let index = 0;
    const previous = document.createElement('button'), next = document.createElement('button'), status = document.createElement('span');
    previous.type = next.type = 'button'; previous.textContent = '←'; next.textContent = '→';
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    navigation.classList.add('page-nav'); navigation.append(previous, status, next);
    function refresh() {
      pages.forEach((page, at) => { if (page.hidden !== (at !== index)) page.hidden = at !== index; });
      previous.disabled = index === 0; next.disabled = index === pages.length - 1;
      previous.setAttribute('aria-label', translate('이전 페이지')); next.setAttribute('aria-label', translate('다음 페이지'));
      const text = `${index + 1} / ${pages.length}`;
      if (status.textContent !== text) status.textContent = text;
      schedule();
    }
    previous.addEventListener('click', () => { index = Math.max(0, index - 1); refresh(); });
    next.addEventListener('click', () => { index = Math.min(pages.length - 1, index + 1); refresh(); });
    const api = { refresh, destroy: () => pagers.delete(api), go: at => { index = Math.max(0, Math.min(pages.length - 1, at)); refresh(); } };
    pagers.add(api); refresh(); return api;
  }
  window.NeonViewport = { schedule, fit, pager, beforeFit: callback => beforeFit.add(callback) };

  // Keep all existing help text, one subject per page, at a readable size.
  const rules = document.getElementById('rules-dialog');
  if (rules) {
    const intro = rules.querySelectorAll('.dialog-lead')[1];
    const list = rules.querySelector('.rules-list'), scoring = rules.querySelector('.score-rules');
    const pages = [intro];
    Array.from(list.children).forEach((item, index) => {
      const page = document.createElement('ol'); page.className = 'rules-list'; page.start = index + 1;
      page.append(item); pages.push(page);
    });
    scoring.open = true; pages.push(scoring);
    const body = document.createElement('div'); body.className = 'rules-pages';
    intro.before(body); pages.forEach(page => body.append(page)); list.remove();
    const navigation = document.createElement('nav'); body.after(navigation);
    pager(pages, navigation);
  }
  const observer = new ResizeObserver(schedule);
  document.querySelectorAll('[data-fit-surface], #title-screen, #mode-select-screen, #game-screen, dialog').forEach(element => observer.observe(element));
  new MutationObserver(schedule).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'open', 'lang'] });
  window.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
  document.addEventListener('load', schedule, true);
  document.addEventListener('toggle', schedule, true);
  // Scroll gestures never move a game surface; browser zoom remains available.
  document.addEventListener('wheel', event => { if (!event.ctrlKey) event.preventDefault(); }, { passive: false });
  document.fonts?.ready.then(schedule);
  schedule();
})();
