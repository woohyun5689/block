(() => {
  'use strict';
  const root = document.documentElement, callbacks = new Set(), pagers = new Set();
  let frame = 0;
  const put = (element, name, value) => { if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value); };
  const safeArea = document.createElement('div'); safeArea.className = 'viewport-safe-area'; safeArea.ariaHidden = 'true'; document.body.append(safeArea);
  function fit() {
    frame = 0;
    const viewport = window.visualViewport, safe = getComputedStyle(safeArea);
    const left = parseFloat(safe.paddingLeft) || 0, right = parseFloat(safe.paddingRight) || 0;
    const top = parseFloat(safe.paddingTop) || 0, bottom = parseFloat(safe.paddingBottom) || 0;
    const width = Math.max(1, (viewport?.width || innerWidth) - left - right), height = Math.max(1, (viewport?.height || innerHeight) - top - bottom);
    put(root, '--viewport-width', `${width}px`); put(root, '--viewport-height', `${height}px`);
    put(root, '--viewport-x', `${(viewport?.offsetLeft || 0) + left + width / 2}px`); put(root, '--viewport-y', `${(viewport?.offsetTop || 0) + top + height / 2}px`);
    callbacks.forEach(callback => callback({ width, height }));
    pagers.forEach(pager => pager.fit());
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(fit); }
  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  function navigation(nav, change, translate = key => window.NeonI18n?.t(key) || key) {
    const previous = document.createElement('button'), next = document.createElement('button'), status = document.createElement('span');
    previous.type = next.type = 'button'; previous.textContent = '←'; next.textContent = '→';
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    nav.classList.add('page-nav'); nav.replaceChildren(previous, status, next);
    previous.addEventListener('click', () => change(-1)); next.addEventListener('click', () => change(1));
    return (index, count) => {
      previous.disabled = index === 0; next.disabled = index >= count - 1;
      previous.setAttribute('aria-label', translate('이전 페이지')); next.setAttribute('aria-label', translate('다음 페이지'));
      text(status, `${index + 1} / ${count}`);
    };
  }
  // Interactive rows retain their DOM nodes, handlers and native control sizes.
  function rowPager(body, nav, getItems) {
    let index = 0, pages = [], clones = [], signature = '';
    const update = navigation(nav, step => { index = Math.max(0, Math.min(pages.length - 1, index + step)); show(); });
    function show() {
      const visible = new Set(pages[index]);
      [...getItems(), ...clones].forEach(item => item.toggleAttribute('data-page-hidden', !visible.has(item)));
      update(index, pages.length || 1);
    }
    const api = { fit() {
      if (!body.getClientRects().length || body.closest('dialog:not([open])')) return;
      const items = getItems().filter(item => !item.hidden && getComputedStyle(item).display !== 'contents');
      const next = [root.lang, body.clientWidth, body.clientHeight, ...items.map(item => item.innerHTML)].join('|');
      if (next === signature) return; signature = next;
      clones.forEach(item => item.remove()); clones = [];
      items.forEach(item => item.removeAttribute('data-page-hidden'));
      nav.classList.add('measure-hidden');
      const gap = parseFloat(getComputedStyle(body).gap) || 0;
      const heights = items.map(item => item.getBoundingClientRect().height);
      const hide = heights.reduce((a, b) => a + b, 0) + gap * (items.length - 1) <= body.clientHeight + .5;
      if (nav.hidden !== hide) nav.hidden = hide;
      nav.classList.remove('measure-hidden');
      const available = body.clientHeight; pages = []; let page = [], used = 0;
      const entries = [];
      items.forEach((item, at) => {
        if (heights[at] <= available + .5 || item.matches('button, label') || !item.textContent.trim()) { entries.push({item, height:heights[at]}); return; }
        // Long result messages and stat groups keep their normal typography.
        // The originals stay connected for game/i18n updates; only the visible
        // fragments are copied when one row is taller than a content page.
        const content = item.textContent, ends = wordEnds(content); let start = 0;
        item.setAttribute('data-page-hidden', '');
        while (start < content.length) {
          const candidates = ends.filter(end => end > start); let lo = 0, hi = candidates.length - 1, best = -1, copy;
          const measure = end => {
            copy?.remove(); copy = fragment(item, start, end); copy.removeAttribute('data-page-hidden'); copy.dataset.pageClone = ''; body.append(copy);
            return copy.getBoundingClientRect().height <= available + .5 && copy.scrollWidth <= body.clientWidth + 1;
          };
          while (lo <= hi) { const mid = (lo + hi) >> 1; if (measure(candidates[mid])) { best = mid; lo = mid + 1; } else hi = mid - 1; }
          const end = best >= 0 ? candidates[best] : Math.min(content.length, start + 1); measure(end);
          clones.push(copy); entries.push({item:copy, height:copy.getBoundingClientRect().height}); start = end;
        }
      });
      entries.forEach(({item, height}) => {
        if (page.length && used + gap + height > available + .5) { pages.push(page); page = []; used = 0; }
        page.push(item); used += (page.length > 1 ? gap : 0) + height;
      });
      if (page.length) pages.push(page);
      index = Math.min(index, Math.max(0, pages.length - 1)); show();
    }, go(at) { index = at; schedule(); } };
    pagers.add(api); schedule(); return api;
  }
  function wordEnds(content) {
    if (typeof Intl.Segmenter === 'function') return [...new Intl.Segmenter(root.lang || 'en', {granularity:'word'}).segment(content)].map(item => item.index + item.segment.length);
    let offset = 0; return Array.from(content, character => (offset += character.length));
  }
  function fragment(node, start, end) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), nodes = []; let total = 0, current;
    while ((current = walker.nextNode())) { nodes.push({node: current, start: total, end: total + current.length}); total += current.length; }
    const first = nodes.find(item => item.end > start), last = nodes.find(item => item.end >= end);
    const copy = node.cloneNode(false); copy.removeAttribute('id');
    if (!first || !last) return copy;
    const range = document.createRange(); range.setStart(first.node, start - first.start); range.setEnd(last.node, end - last.start);
    copy.append(range.cloneContents()); copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id')); return copy;
  }
  // Long prose is paginated at natural boundaries at its actual font size.
  // DOM ranges retain links and emphasis, including a paragraph split over pages.
  function textPager(body, nav, getItems, translate) {
    let pages = [], index = 0, signature = '';
    const update = navigation(nav, step => { index = Math.max(0, Math.min(pages.length - 1, index + step)); show(); }, translate);
    function show() { body.replaceChildren(...(pages[index] ? [pages[index].element] : [])); update(index, pages.length || 1); }
    const api = { fit() {
      if (!body.clientHeight || !body.clientWidth || body.closest('dialog:not([open])')) return;
      const items = getItems(), next = [root.lang, body.clientWidth, body.clientHeight, ...items.map(item => item.heading + item.node.innerHTML)].join('|');
      if (next === signature) return; signature = next;
      const anchor = pages[index]; pages = [];
      items.forEach((item, itemIndex) => {
        const content = item.node.textContent; if (!content.trim()) return;
        const segments = wordEnds(content);
        let start = 0;
        while (start < content.length) {
          const page = document.createElement('section'); page.className = 'reading-page';
          const heading = document.createElement('h3'); heading.textContent = item.heading; page.append(heading); body.replaceChildren(page);
          const ends = segments.filter(end => end > start);
          let lo = 0, hi = ends.length - 1, best = -1;
          const tryEnd = end => {
            const part = fragment(item.node, start, end); if (page.children.length > 1) page.lastChild.remove(); page.append(part);
            return page.getBoundingClientRect().height <= body.clientHeight + .5 && page.scrollWidth <= body.clientWidth + 1;
          };
          while (lo <= hi) { const mid = (lo + hi) >> 1; if (tryEnd(ends[mid])) { best = mid; lo = mid + 1; } else hi = mid - 1; }
          const end = best >= 0 ? ends[best] : Math.min(content.length, start + 1);
          tryEnd(end); pages.push({element: page, itemIndex, start, end}); start = end;
        }
      });
      if (anchor) { const at = pages.findIndex(page => page.itemIndex === anchor.itemIndex && page.start <= anchor.start && page.end > anchor.start); index = at < 0 ? 0 : at; }
      index = Math.min(index, Math.max(0, pages.length - 1)); show();
    }, destroy() { pagers.delete(api); }, reset() { index = 0; signature = ''; schedule(); } };
    pagers.add(api); schedule(); return api;
  }
  window.NeonViewport = {schedule, fit, rowPager, textPager, beforeFit: callback => callbacks.add(callback)};
  // Headers and actions have reserved rows; only the content area is paginated.
  document.querySelectorAll('dialog').forEach(dialog => {
    const heading = dialog.querySelector('h2'), top = dialog.querySelector('.dialog-top, .options-heading') || document.createElement('div');
    top.classList.add('dialog-header');
    const close = top.querySelector('.close-dialog'); if (heading) top.insertBefore(heading, close);
    const body = document.createElement('div'), footer = document.createElement('div'); body.className = 'dialog-body'; footer.className = 'dialog-footer';
    Array.from(dialog.children).forEach(child => { if (child !== top) (child.matches('button, .dialog-actions') ? footer : body).append(child); });
    dialog.append(top, body, footer);
    if (dialog.id === 'rules-dialog') {
      const source = document.createElement('div'); source.hidden = true; source.className = 'reading-source';
      source.append(...Array.from(body.children)); dialog.append(source);
      const nav = document.createElement('nav'); footer.before(nav);
      const lead = source.querySelectorAll('.dialog-lead')[1];
      textPager(body, nav, () => [
        {heading: window.NeonI18n.t('플레이 방법'), node: lead},
        ...Array.from(source.querySelectorAll('.rules-list li')).map(li => ({heading: li.querySelector('strong').textContent, node: li.querySelector('p')})),
        ...Array.from(source.querySelectorAll('.score-rules p')).map(node => ({heading: source.querySelector('summary').textContent, node}))
      ]);
    } else if (['options-dialog','challenge-result-dialog','restart-dialog','gameover-dialog','goals-dialog'].includes(dialog.id)) {
      const nav = document.createElement('nav'); footer.before(nav);
      if (dialog.id === 'options-dialog') body.querySelector('.options-list').style.display = 'contents';
      rowPager(body, nav, () => Array.from(dialog.id === 'options-dialog' ? body.querySelectorAll('.option-row') : body.children).filter(item => !item.matches('.dialog-symbol,[data-page-clone]')));
    }
  });
  const observer = new ResizeObserver(schedule);
  document.querySelectorAll('#title-screen, #mode-select-screen, #game-screen, .board-space, dialog, .dialog-body').forEach(element => observer.observe(element));
  new MutationObserver(records => {
    // Drag ghosts, tile previews, particles and status announcements cannot
    // change the available viewport. Observing them caused fitting work on
    // every touch move and on every particle removal.
    if (records.some(record => {
      const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      return !element?.closest('#board, #effects, #drag-ghost, #announcer, #score-gain, #game-hint');
    })) schedule();
  }).observe(root, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['hidden','open','lang']});
  window.addEventListener('resize', schedule); window.visualViewport?.addEventListener('resize', schedule); window.visualViewport?.addEventListener('scroll', schedule);
  document.addEventListener('load', schedule, true); document.addEventListener('toggle', schedule, true);
  document.addEventListener('wheel', event => { if (!event.ctrlKey) event.preventDefault(); }, {passive:false});
  document.fonts?.ready.then(schedule); schedule();
})();
