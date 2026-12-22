// Находит на странице области, которые нельзя показывать на скриншоте.
// Обычный скрипт: загружается вместе с content.js. Саму страницу не меняет.
(() => {
  const M = globalThis.__tcMask;
  const MAX_NODES = 40000;
  const PERSON_IMAGE = /avatar|photo|userpic|passport|scan|selfie|signature|qr-?code|\bqr\b|barcode|фото|аватар|паспорт|скан|подпись|штрих/i;
  const PERSON_TEXT = ['username', 'user-name', 'user_name', 'userName', 'profile-name', 'account-name']
    .map((n) => `[class*="${n}" i],[id*="${n}" i],[data-testid*="${n}" i]`).join(',');
  const DATA_CELL = 'td,dd,li,option,[role="cell"],[role="gridcell"],[role="option"],[role="listitem"]';
  // В строгом режиме видны только подписи и элементы управления
  const INTERFACE = 'button,label,legend,th,dt,nav,h1,h2,h3,h4,h5,h6,[role="button"],[role="tab"],[role="menuitem"],[role="columnheader"],[role="heading"]';
  const NOT_TYPED = ['checkbox', 'radio', 'range', 'color', 'hidden', 'image'];

  const shadowOf = (el) => {
    try {
      return globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el) || el.openOrClosedShadowRoot || el.shadowRoot;
    } catch { return el.shadowRoot; }
  };

  let cache = new Map();
  let cacheKey = '';
  function rangesOf(text, cfg, pairs) {
    const key = `${pairs ? 1 : 0}${text}`;
    if (!cache.has(key)) {
      if (cache.size > 5000) cache.clear();
      cache.set(key, M.ranges(text, cfg, pairs));
    }
    return cache.get(key);
  }

  globalThis.__tcRedact = (cfg, marked) => {
    if ((window.visualViewport?.scale || 1) !== 1) return null;
    const key = JSON.stringify(cfg);
    if (key !== cacheKey) { cache = new Map(); cacheKey = key; }
    const out = [];
    let nodes = 0;

    const visit = (doc, dx, dy, clip) => {
      const view = doc.defaultView;
      const add = (r, pad = 2) => {
        const x1 = Math.max(clip[0], Math.floor(r.left + dx - pad));
        const y1 = Math.max(clip[1], Math.floor(r.top + dy - pad));
        const x2 = Math.min(clip[2], Math.ceil(r.right + dx + pad));
        const y2 = Math.min(clip[3], Math.ceil(r.bottom + dy + pad));
        if (r.width > 0 && r.height > 0 && x2 > x1 && y2 > y1) out.push([x1, y1, x2 - x1, y2 - y1]);
      };
      const cover = (el, pad) => add(el.getBoundingClientRect(), pad);
      const onScreen = (r) => r.right + dx > clip[0] && r.bottom + dy > clip[1] && r.left + dx < clip[2] && r.top + dy < clip[3];

      // Текст собираем по блокам, чтобы увидеть «Иван <b>Петров</b>» целиком
      const blocks = new Map();
      const blockCache = new Map();
      const blockOf = (el) => {
        if (blockCache.has(el)) return blockCache.get(el);
        const up = el.parentElement;
        const block = up && /^(inline$|contents)/.test(view.getComputedStyle(el).display) ? blockOf(up) : el;
        blockCache.set(el, block);
        return block;
      };

      const walk = (root) => {
        const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
          acceptNode: (n) => (n.nodeType === 1 && ['script', 'style', 'noscript', 'template'].includes(n.localName)
            ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
        });
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (++nodes > MAX_NODES) throw new Error('слишком большая страница');
          if (n.nodeType === 3) {
            const parent = n.parentElement;
            if (!parent || !n.data || ['textarea', 'select', 'option'].includes(parent.localName)) continue;
            const block = blockOf(parent);
            if (!blocks.has(block)) blocks.set(block, []);
            blocks.get(block).push(n);
            continue;
          }
          element(n);
          const shadow = shadowOf(n);
          if (shadow) walk(shadow);
        }
      };

      const labelled = (el, attrs, labels) => M.fieldKind({ type: el.type || '', autocomplete: el.getAttribute('autocomplete') || '', attrs, labels }, cfg);

      const hits = (s) => !!s && s.length < 500 && rangesOf(s, cfg, false).length > 0;
      const nameOf = (el) => `${el.getAttribute('class') || ''} ${el.id} ${el.getAttribute('aria-label') || ''} ${el.getAttribute('data-testid') || ''}`;

      function element(el) {
        const tag = el.localName;
        // Аватар бывает фоном блока, svg или кружком с инициалами
        if (!['img', 'input', 'textarea', 'select', 'body', 'html'].includes(tag) && PERSON_IMAGE.test(nameOf(el))) {
          const r = el.getBoundingClientRect();
          const drawn = tag === 'svg' || view.getComputedStyle(el).backgroundImage !== 'none';
          if (drawn ? r.width < 600 : r.width <= 160 && r.height <= 160 && el.textContent.trim().length <= 3) cover(el, 0);
        } else if (el.style?.backgroundImage && (cfg.strict || PERSON_IMAGE.test(el.style.backgroundImage))) cover(el, 0);
        // Текст из атрибута, который показывает CSS: content: attr(data-name)
        for (const a of el.attributes) {
          if (!a.name.startsWith('data-') || !hits(a.value)) continue;
          if (['::before', '::after'].some((p) => view.getComputedStyle(el, p).content.includes(a.value))) { cover(el); break; }
        }
        if (tag === 'input' || tag === 'textarea') {
          if (['button', 'submit', 'reset'].includes(el.type)) { if (M.scan(el.value, cfg).hit) cover(el); }
          // У автозаполнения браузера value может быть ещё пустым, хотя на экране текст уже есть
          else if (!NOT_TYPED.includes(el.type) && (el.value || el.matches(':autofill') || hits(el.placeholder))) cover(el, -1);
        } else if (tag === 'select') {
          const label = [...(el.size > 1 || el.multiple ? el.options : el.selectedOptions)].map((o) => o.label).join('\n');
          if (cfg.strict || M.ranges(label, cfg).length || labelled(el, [el.name, el.id], [...(el.labels || [])].map((l) => l.textContent.slice(0, 100)))) cover(el, -1);
        } else if (el.isContentEditable && !el.parentElement?.isContentEditable) {
          if (el.textContent.trim()) cover(el, -1);
        } else if (['canvas', 'video', 'object', 'embed'].includes(tag)) {
          if (el.getBoundingClientRect().width >= 40) cover(el, 0);
        } else if (tag === 'img') {
          const src = el.currentSrc || el.src || '';
          const hint = `${/^(data|blob):/.test(src) ? '' : src} ${el.alt} ${el.className} ${el.id} ${el.parentElement?.className || ''}`;
          const size = el.getBoundingClientRect().width;
          if ((/^(data|blob):/.test(src) && size >= 40) || PERSON_IMAGE.test(hint) || (cfg.strict && size >= 24)) cover(el, 0);
        } else if (tag === 'iframe' || tag === 'frame') {
          frame(el);
        }
      }

      function frame(el) {
        const r = el.getBoundingClientRect();
        if (!onScreen(r) || !r.width || !r.height) return;
        let inner = null;
        try { inner = el.contentDocument; } catch { /* чужой origin */ }
        // Чужие фреймы (оплата, чаты) и уменьшенные масштабом закрываем целиком
        if (!inner?.documentElement || Math.abs(r.width - el.offsetWidth) > 1) return cover(el, 0);
        const x = r.left + dx + el.clientLeft;
        const y = r.top + dy + el.clientTop;
        visit(inner, x, y, [Math.max(clip[0], x), Math.max(clip[1], y), Math.min(clip[2], x + el.clientWidth), Math.min(clip[3], y + el.clientHeight)]);
      }

      // Значение стоит под заголовком «ФИО» или рядом с подписью «Телефон»
      const headers = new Map();
      function hasPersonalLabel(block) {
        const cell = block.closest('td');
        if (cell) {
          const table = cell.closest('table');
          if (!headers.has(table)) {
            const row = [...(table?.rows || [])].find((r) => r.querySelector('th'));
            headers.set(table, row ? [...row.cells].map((c) => !!labelled(c, [], [c.textContent.slice(0, 60)])) : []);
          }
          if (headers.get(table)[cell.cellIndex]) return true;
        }
        if (block.closest('th')) return false;
        const before = (cell || block).previousElementSibling;
        const label = before && !before.querySelector('input,select,textarea') ? before.textContent.trim() : '';
        return !!label && label.length <= 40 && !!labelled(before, [], [label]);
      }

      function text(block, list) {
        if (!list.some((n) => n.data.trim())) return;
        if (!onScreen(block.getBoundingClientRect()) && !list.some((n) => onScreen(n.parentElement.getBoundingClientRect()))) return;
        // Склеиваем пробелы и помним, откуда взят каждый символ
        let s = '';
        const from = [];
        for (const n of list) {
          for (let i = 0; i < n.data.length; i++) {
            const space = /\s/.test(n.data[i]);
            if (space && (!s || s.endsWith(' '))) continue;
            s += space ? ' ' : n.data[i];
            from.push([n, i]);
          }
        }
        if (!s.trim()) return;
        const whole = (cfg.strict && !block.closest(INTERFACE)) || block.closest(PERSON_TEXT) || hasPersonalLabel(block);
        const ranges = whole ? [[0, s.length]] : [...rangesOf(s, cfg, !!block.closest(DATA_CELL))];
        // Соседние <span> без пробела склеиваются («ФИОКим Ли»), поэтому каждый кусок проверяем и отдельно
        if (!whole && list.length > 1) {
          for (let a = 0, b; a < s.length; a = b) {
            const node = from[a][0];
            for (b = a + 1; b < s.length && from[b][0] === node;) b++;
            let labelledPart = false;
            for (let el = node.parentElement; el && el !== block && !labelledPart; el = el.parentElement) labelledPart = hasPersonalLabel(el);
            if (labelledPart) ranges.push([a, b]);
            else for (const [x, y] of rangesOf(s.slice(a, b), cfg, !!block.closest(DATA_CELL))) ranges.push([a + x, a + y]);
          }
        }
        const pair = !whole && s.match(/^([^:]{2,40}): ?(?=\S)/);
        if (pair && labelled(block, [], [pair[1]])) ranges.push([pair[0].length, s.length]);
        for (const [a, b] of ranges) {
          for (let i = a; i < b;) {
            const [node, start] = from[i];
            let j = i;
            while (j + 1 < b && from[j + 1][0] === node) j++;
            const range = doc.createRange();
            range.setStart(node, start);
            range.setEnd(node, from[j][1] + 1);
            for (const r of range.getClientRects()) add(r);
            i = j + 1;
          }
        }
      }

      walk(doc.documentElement);
      for (const [block, list] of blocks) text(block, list);
    };

    const size = [window.innerWidth, window.innerHeight];
    visit(document, 0, 0, [0, 0, ...size]);
    const r = marked?.isConnected ? marked.getBoundingClientRect() : null;
    const visible = r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < size[1] && r.left < size[0];
    return { size, rects: out, mark: visible ? [r.left, r.top, r.width, r.height].map(Math.round) : null };
  };
})();
