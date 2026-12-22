// Внедряется только во вкладки, где идёт запись. Ловит действия пользователя
// и отправляет их в background.js. Сам ничего не хранит.
(() => {
  if (globalThis.__tcRecorder) {
    globalThis.__tcRecorder.start(globalThis.__tcConfig);
    return;
  }

  // Всё, что уходит со страницы, сначала обезличивается здесь
  const M = globalThis.__tcMask;
  let shared = globalThis.__tcConfig || {}; // настройки и слова, известные по всем вкладкам
  let cfg = shared;
  // Слова, которые скрываем только в этом документе: то, что печатают прямо сейчас, и введённые секреты.
  // Секреты дальше этого места не уходят.
  const local = new Map();
  function refresh() {
    cfg = local.size ? { ...shared, known: [...(shared.known || []), ...[...local.values()].flat()] } : shared;
  }
  function hideHere(key, words) {
    if (words.length) local.set(key, words); else if (!local.delete(key)) return;
    refresh();
  }
  const clean = (s) => M.scan(s, cfg).text;
  const isPersonal = (s) => !!s && M.scan(s, cfg).hit;
  const isPersonalId = (s) => !!s && M.slug(s, cfg);

  const DOC_ID = Math.random().toString(36).slice(2);
  const TEST_ID_ATTRS = ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-cy', 'data-autotest'];
  const INTERACTIVE = [
    'button', 'a[href]', 'input', 'select', 'textarea', 'label', 'summary', 'option', '[onclick]',
    '[contenteditable]:not([contenteditable="false"])',
    ...['button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'checkbox',
      'radio', 'switch', 'treeitem', 'combobox', 'textbox', 'searchbox'].map((r) => `[role="${r}"]`),
  ].join(',');
  const LIVE = '[role="alert"],[role="status"],[role="dialog"],[role="alertdialog"],dialog,[aria-live="polite"],[aria-live="assertive"]';
  const NAMED_ROLES = new Set(['button', 'link', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
    'option', 'checkbox', 'radio', 'switch', 'treeitem', 'heading', 'dialog', 'alertdialog']);
  const NATIVE_ROLE = {
    button: 'button,input[type="button"],input[type="submit"],input[type="reset"],input[type="image"]',
    link: 'a[href]',
    checkbox: 'input[type="checkbox"]',
    radio: 'input[type="radio"]',
    option: 'option',
    heading: 'h1,h2,h3,h4,h5,h6',
    dialog: 'dialog',
  };

  const squash = (s) => (s || '').replace(/[\s\u200b\u00ad]+/g, ' ').trim();
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const attr = (v) => JSON.stringify(v);

  // ---------- Что это за элемент ----------

  const inputType = (el) => (el.localName === 'input' ? el.type : '');
  const isToggle = (el) => ['checkbox', 'radio'].includes(inputType(el));
  const isButtonInput = (el) => ['button', 'submit', 'reset', 'image'].includes(inputType(el));
  const isTextField = (el) =>
    el.localName === 'textarea' ||
    el.isContentEditable ||
    (el.localName === 'input' && !isToggle(el) && !isButtonInput(el) && el.type !== 'file');
  const isMultiline = (el) => el.localName === 'textarea' || el.isContentEditable;

  function roleOf(el) {
    const explicit = squash(el.getAttribute('role')).split(' ')[0];
    if (explicit) return explicit;
    for (const [role, selector] of Object.entries(NATIVE_ROLE)) if (el.matches(selector)) return role;
    return '';
  }

  function kindOf(el) {
    if (isTextField(el)) return 'field';
    if (el.localName === 'select') return 'select';
    if (inputType(el) === 'file') return 'file';
    const role = roleOf(el);
    if (role) return role;
    if (el.localName === 'summary') return 'summary';
    if (el.localName === 'img') return 'image';
    return 'element';
  }

  function isShown(el) {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  // ---------- Имя элемента, как его видит пользователь ----------

  function textOf(node, skipControls = false) {
    const children = node.localName === 'slot' ? node.assignedNodes() : [];
    let out = '';
    for (const n of children.length ? children : node.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) { out += n.data; continue; }
      if (n.nodeType !== Node.ELEMENT_NODE) continue;
      if (['script', 'style', 'noscript', 'template'].includes(n.localName)) continue;
      if (n.getAttribute('aria-hidden') === 'true') continue;
      if (skipControls && n.matches('input,select,textarea,button')) continue;
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      let t = n.getAttribute('aria-label') || '';
      if (!t && n.localName === 'img') t = n.alt;
      if (!t && n.localName === 'svg') t = n.querySelector('title')?.textContent || '';
      if (!t && n.localName !== 'svg') t = textOf(n, skipControls);
      out += cs.display !== 'inline' || n.localName === 'br' ? ` ${t} ` : t;
    }
    return out;
  }

  function ariaName(el) {
    const root = el.getRootNode();
    const ids = squash(el.getAttribute('aria-labelledby')).split(' ').filter(Boolean);
    const byId = ids.map((id) => root.getElementById?.(id)).filter(Boolean).map((n) => textOf(n));
    return squash(byId.join(' ')) || squash(el.getAttribute('aria-label'));
  }

  // Имя, по которому элемент найдёт getByRole
  function roleName(el) {
    const aria = ariaName(el);
    if (aria) return aria;
    if (isButtonInput(el)) return squash(el.value || el.alt || { submit: 'Submit', reset: 'Reset' }[el.type]);
    if (isToggle(el)) return squash([...(el.labels || [])].map((l) => textOf(l, true)).join(' '));
    if (['dialog', 'alertdialog'].includes(roleOf(el))) return '';
    return squash(textOf(el)) || squash(el.getAttribute('title'));
  }

  // Имя для человека: берём первое, что есть
  function displayName(el) {
    const kind = kindOf(el);
    if (['field', 'select', 'file'].includes(kind)) {
      return ariaName(el) ||
        squash([...(el.labels || [])].map((l) => textOf(l, true)).join(' ')).replace(/\s*[*:]+$/, '') ||
        squash(el.getAttribute('placeholder')) || squash(el.getAttribute('title')) || el.getAttribute('name') || '';
    }
    if (kind === 'dialog' || kind === 'alertdialog') {
      const heading = el.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]');
      return ariaName(el) || squash(heading ? textOf(heading) : textOf(el));
    }
    return roleName(el) || squash(el.getAttribute('alt')) || el.getAttribute('name') || '';
  }

  // ---------- Локаторы ----------

  const isUnique = (root, selector) => {
    try { return root.querySelectorAll(selector).length === 1; } catch { return false; }
  };

  // Сгенерированные id (react, radix, ember, uuid) меняются от сборки к сборке
  const isStableId = (id) => !!id && !/\d{3,}|:|^(ember|radix|react|mui|headlessui|ng-|cdk-)|[0-9a-f]{8}-/i.test(id);

  function anchorSelector(root, el) {
    for (const a of TEST_ID_ATTRS) {
      const v = el.getAttribute(a);
      if (v && !isPersonalId(v) && isUnique(root, `[${a}=${attr(v)}]`)) return `[${a}=${attr(v)}]`;
    }
    if (isStableId(el.id) && !isPersonalId(el.id) && isUnique(root, `#${CSS.escape(el.id)}`)) return `#${CSS.escape(el.id)}`;
    const name = el.getAttribute('name');
    if (name && !isPersonalId(name)) {
      const s = `${el.localName}[name=${attr(name)}]`;
      if (isUnique(root, s)) return s;
      const withValue = `${s}[value=${attr(el.getAttribute('value') || '')}]`;
      if (isToggle(el) && !isPersonalId(el.getAttribute('value')) && isUnique(root, withValue)) return withValue;
    }
    return '';
  }

  function cssOf(el) {
    const root = el.getRootNode();
    return (root instanceof ShadowRoot ? cssOf(root.host) + ' ' : '') + localCss(el);
  }

  // Путь внутри своего документа или shadow root
  function localCss(el) {
    const root = el.getRootNode();
    const parts = [];
    for (let n = el; n && n.nodeType === Node.ELEMENT_NODE; n = n.parentElement) {
      const anchor = anchorSelector(root, n);
      if (anchor) { parts.unshift(anchor); break; }
      const tag = CSS.escape(n.localName);
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.localName === n.localName) : [n];
      parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(n) + 1})` : tag);
      if (parts.length > 1 && isUnique(root, parts.join(' > '))) break;
    }
    return parts.join(' > ');
  }

  function roleLocator(el, root) {
    const role = roleOf(el);
    if (!NAMED_ROLES.has(role)) return null;
    const name = roleName(el);
    if (!name || name.length > 80 || isPersonal(name)) return null;
    const bare = name.replace(/\s/g, '');
    const selector = [`[role="${role}"]`, NATIVE_ROLE[role]].filter(Boolean).join(',');
    let count = 0;
    for (const c of root.querySelectorAll(selector)) {
      if (c !== el) {
        if (roleOf(c) !== role) continue;
        const quick = c.hasAttribute('aria-label') || c.hasAttribute('aria-labelledby') || isToggle(c) ||
          isButtonInput(c) || c.querySelector('img,svg,[aria-label]') || c.title ||
          c.textContent.replace(/\s/g, '').includes(bare);
        if (!quick || (c.checkVisibility && !c.checkVisibility()) || roleName(c) !== name) continue;
      }
      if (++count > 1) return null;
    }
    return { by: 'role', role, name };
  }

  function fieldLocator(el, root) {
    const label = el.labels?.[0];
    const text = squash(el.getAttribute('aria-label')) ||
      (label && !label.querySelector('select,textarea') ? squash(label.textContent) : '');
    if (text && text.length <= 80 && !isPersonal(text)) {
      const hits = new Set();
      for (const n of root.querySelectorAll('[aria-label]')) if (squash(n.getAttribute('aria-label')) === text) hits.add(n);
      for (const l of root.querySelectorAll('label')) if (l.control && squash(l.textContent) === text) hits.add(l.control);
      if (hits.size === 1) return { by: 'label', value: text };
    }
    const placeholder = squash(el.getAttribute('placeholder'));
    if (placeholder && !isPersonal(placeholder) && isUnique(root, `[placeholder=${attr(el.getAttribute('placeholder'))}]`)) {
      return { by: 'placeholder', value: placeholder };
    }
    return null;
  }

  function textLocator(el, root) {
    const text = squash(el.textContent);
    if (el.childElementCount || !text || text.length > 60 || isPersonal(text)) return null;
    let count = 0;
    for (const n of root.querySelectorAll('*')) {
      if (!n.childElementCount && n.textContent.length < 400 && squash(n.textContent) === text &&
        !['script', 'style', 'title'].includes(n.localName) && ++count > 1) return null;
    }
    return { by: 'text', value: text };
  }

  function locatorOf(el) {
    const root = el.getRootNode();
    // Нарисованный чекбокс: сам input спрятан, кликают по его label
    if (isToggle(el) && !isShown(el) && el.labels?.[0]) return { by: 'css', value: cssOf(el.labels[0]) };
    for (const a of TEST_ID_ATTRS) {
      const v = el.getAttribute(a);
      if (v && !isPersonalId(v) && isUnique(root, `[${a}=${attr(v)}]`)) return { by: 'testid', attr: a, value: v };
    }
    const kind = kindOf(el);
    const css = { by: 'css', value: cssOf(el) };
    if (kind === 'field' || kind === 'select' || kind === 'file') return fieldLocator(el, root) || css;
    const byRole = roleLocator(el, root);
    if (byRole) return byRole;
    if (['alert', 'status', 'dialog', 'alertdialog'].includes(kind)) {
      const tag = { dialog: ',dialog', status: ',output' }[kind] || '';
      return isUnique(root, `[role="${kind}"]${tag}`) ? { by: 'role', role: kind } : css;
    }
    return anchorSelector(root, el) ? css : textLocator(el, root) || css;
  }

  const xpathText = (s) => (!s.includes("'") ? `'${s}'` : !s.includes('"') ? `"${s}"` : null);

  // XPath по тексту или подписи для Selenium. Возвращаем только тот, что находит ровно этот элемент.
  function xpathOf(el, context) {
    if (el.getRootNode() !== document || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return '';
    const tag = el.localName;
    const find = [];
    const add = (value, build) => {
      const text = squash(value);
      const quoted = text && text.length <= 60 && !isPersonal(text) && xpathText(text);
      if (quoted) find.push(build(quoted));
    };
    add(el.getAttribute('aria-label'), (t) => `//${tag}[@aria-label=${t}]`);
    if (isButtonInput(el)) add(el.value, (t) => `//${tag}[@value=${t}]`);
    if (el.labels?.[0]) {
      const label = el.labels[0].textContent;
      add(label, (t) => `//label[normalize-space()=${t}]//${tag}`);
      add(label, (t) => `//${tag}[@id=//label[normalize-space()=${t}]/@for]`);
    }
    add(el.getAttribute('placeholder'), (t) => `//${tag}[@placeholder=${t}]`);
    if (!isTextField(el) && el.localName !== 'select') {
      add(el.textContent, (t) => `//${tag}[normalize-space()=${t}]`);
      const row = context && el.closest('li,tr,article,[role="row"],[role="listitem"]');
      const rowText = context && !isPersonal(context) && xpathText(context.replace(/…$/, ''));
      if (rowText) add(el.textContent, (t) => `//${row.localName}[contains(normalize-space(),${rowText})]//${tag}[normalize-space()=${t}]`);
    }
    return find.find((x) => {
      try {
        const r = document.evaluate(x, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
        return r.snapshotLength === 1 && r.snapshotItem(0) === el;
      } catch { return false; }
    }) || '';
  }

  // Селекторы хостов Shadow DOM от внешнего к внутреннему
  function shadowHosts(el) {
    const hosts = [];
    for (let r = el.getRootNode(); r instanceof ShadowRoot; r = r.host.getRootNode()) hosts.unshift(localCss(r.host));
    return hosts;
  }

  // Путь из iframe до верхней страницы
  function framePath() {
    const path = [];
    for (let w = window; w !== w.top; w = w.parent) {
      let frame = null;
      try { frame = w.frameElement; } catch { /* чужой origin */ }
      if (frame) path.unshift(cssOf(frame));
      else {
        path.unshift(w === window ? `iframe[src^=${attr(location.origin)}]` : 'iframe');
        if (w.parent === w.top) break;
      }
    }
    return path;
  }

  // ---------- Личные данные ----------

  const secretFields = new WeakSet(); // пароль остаётся паролем, даже если его показали кнопкой «глаз»

  // Что вводят в поле: 'secret', вид личных данных или null
  function dataKind(el) {
    if (secretFields.has(el)) return 'secret';
    const kind = M.fieldKind({
      type: el.type || '',
      autocomplete: el.getAttribute('autocomplete') || '',
      attrs: [el.getAttribute('name'), el.id],
      labels: [ariaName(el), ...[...(el.labels || [])].map((l) => textOf(l, true)), el.getAttribute('placeholder'), el.getAttribute('title')],
    }, cfg);
    if (kind === 'secret' || isMasked(el)) { secretFields.add(el); return 'secret'; }
    return kind;
  }

  // Код из СМС по одной цифре в поле и поля, где символы скрыты стилем
  function isMasked(el) {
    if (el.localName !== 'input') return false;
    if (!['none', '', undefined].includes(getComputedStyle(el).webkitTextSecurity)) return true;
    return !!codeBox(el);
  }

  function codeBox(el) {
    if (el.maxLength !== 1) return null;
    let box = el.parentElement;
    for (let i = 0; box && i < 4; i++, box = box.parentElement) if (box.querySelectorAll('input[maxlength="1"]').length >= 4) return box;
    return null;
  }

  function typed(el, raw) {
    const kind = dataKind(el);
    if (kind === 'secret') return { value: '', secret: true };
    const hide = kind || (cfg.strict && !['range', 'color'].includes(el.type) ? 'text' : null);
    if (hide && raw) return { value: M.render(hide, cfg, el.type), mask: hide };
    return { value: clean(raw).slice(0, 5000) };
  }

  function chosen(el) {
    const values = [...el.selectedOptions].map((o) => squash(o.label));
    const kind = dataKind(el);
    if (kind && values.length) return { values: [M.render(kind === 'secret' ? 'text' : kind, cfg)], mask: kind };
    return values.some(isPersonal) ? { values: values.map(clean), mask: 'text' } : { values };
  }

  // В имени файла часто бывает фамилия, оставляем только расширение
  function fileNames(el) {
    return [...el.files].map((f, i, all) => {
      const ext = f.name.match(/\.[a-z0-9]{1,8}$/i)?.[0].toLowerCase() || '';
      return `test-file${all.length > 1 ? `-${i + 1}` : ''}${ext}`;
    });
  }

  function textCheck(el) {
    const visible = M.scan(el.innerText.trim(), cfg);
    return {
      value: cut(clean(squash(el.textContent)), 300),
      visible: visible.text.slice(0, 300).trim(),
      ...(visible.hit || isPersonal(squash(el.textContent)) ? { fragment: visible.fragment || '' } : {}),
    };
  }

  // Введённые имя, логин или адрес запоминаем до закрытия браузера, чтобы скрыть их и в тексте следующих страниц
  function remember(el) {
    const kind = dataKind(el) || (cfg.strict ? 'text' : null);
    if (kind === 'secret') return;
    hideHere(el, []);
    const words = kind ? M.toKnown(valueOf(el), kind) : [];
    if (words.length || keys.has(el)) send({ type: 'known', words, key: keyOf(el) });
    if (!words.length) return;
    shared = { ...shared, known: [...(shared.known || []), ...words] };
    refresh();
  }

  const valueOf = (el) => (el.isContentEditable ? el.innerText.trim() : el.value || '');
  const keys = new WeakMap();
  const keyOf = (el) => { if (!keys.has(el)) keys.set(el, `${DOC_ID}-${Math.random()}`); return keys.get(el); };

  // Страница может повторять ввод на лету: «Привет, Ага…». Скрываем его, не дожидаясь конца ввода.
  function hideWhileTyping(el) {
    const kind = dataKind(el) || (cfg.strict ? 'text' : null);
    const value = valueOf(el);
    lastPersonal = kind && kind !== 'secret' ? kind : null;
    // В обычном поле номер или почта узнаются только целиком, поэтому до конца ввода прячем всё похожее
    const words = kind ? M.toKnown(value, kind === 'secret' ? 'token' : kind)
      : value.length < 200 && (value.replace(/\D/g, '').length >= 4 || value.includes('@')) ? [{ value: value.trim(), kind: 'text' }] : [];
    hideHere(el, words);
    // Код из отдельных цифр страница может показать целиком
    const box = codeBox(el);
    if (box) hideHere(box, M.toKnown([...box.querySelectorAll('input[maxlength="1"]')].map((n) => n.value).join(''), 'token'));
    if (kind !== 'secret') send({ type: 'typing', words, key: keyOf(el) });
  }

  // Подсказка с адресом или ФИО под личным полем: её текст такой же личный, как и само поле
  let lastPersonal = null;
  function hideSuggestion(el) {
    const kind = lastPersonal;
    lastPersonal = null;
    if (!kind || !closestAcross(el, '[role="option"],[role="listbox"],[class*="suggest" i],[class*="autocomplete" i],[class*="typeahead" i],[class*="dropdown" i]')) return;
    const item = closestAcross(el, '[role="option"],li') || el;
    const words = [...new Set([el, item].map((n) => squash(textOf(n))))].flatMap((t) => M.toKnown(t, kind));
    if (!words.length) return;
    shared = { ...shared, known: [...(shared.known || []), ...words] };
    refresh();
    send({ type: 'known', words });
  }

  // Поля, заполненные самой страницей: в профиле уже стоят имя и телефон, и они же встретятся в тексте
  const harvested = new WeakMap();
  function harvest() {
    for (const el of [...document.querySelectorAll('input,textarea')].slice(0, 300)) {
      if (!isTextField(el) || el.type === 'hidden' || !el.value || el === document.activeElement || harvested.get(el) === el.value) continue;
      harvested.set(el, el.value);
      const kind = dataKind(el);
      if (kind === 'secret') hideHere(el, M.toKnown(el.value, 'token'));
      else if (kind) remember(el);
    }
  }

  // Экранная клавиатура для пин-кода: по нажатым цифрам восстанавливается код
  function isPinKey(el) {
    const digit = (n) => /^\d$/.test(squash(n.textContent || n.value || n.getAttribute('aria-label')));
    if (!digit(el)) return false;
    let pad = el.parentElement;
    for (let i = 0; pad && i < 5; i++, pad = pad.parentElement) {
      if ([...pad.querySelectorAll(el.localName)].filter(digit).length >= 9) break;
    }
    if (!pad) return false;
    const near = `${pad.textContent} ${pad.parentElement?.textContent.slice(0, 500) || ''} ${pad.id} ${pad.className}`;
    return !!document.querySelector('input[type="password"]') || /пин|pin|код|code|cvv|парол/i.test(near);
  }

  // Для одинаковых кнопок («В корзину» у каждого товара) подсказывает, в какой они строке
  function contextOf(el, name) {
    const box = el.closest('li,tr,article,[role="row"],[role="listitem"]');
    if (cfg.strict || !name || !box || box === el) return '';
    const twins = [...el.getRootNode().querySelectorAll(el.localName)].filter((n) => squash(n.textContent) === squash(el.textContent));
    if (twins.length < 2) return '';
    const heading = box.querySelector('h1,h2,h3,h4,h5,h6,th,[role="rowheader"]');
    const text = squash(heading ? textOf(heading) : textOf(box, true));
    return text === name ? '' : cut(M.row(text, cfg), 50);
  }

  function describe(el) {
    // В ячейке таблицы любые два слова с заглавной буквы могут быть именем
    const inCell = !!el.closest('td,[role="cell"],[role="gridcell"]') && !isTextField(el);
    const shown = displayName(el);
    const name = cut(inCell ? M.row(shown, cfg) : clean(shown), 80);
    if (inCell && name !== cut(shown, 80)) hideHere(el, [{ value: shown, kind: 'person' }]); // и из локаторов
    const locator = locatorOf(el);
    const field = el.getAttribute('name') || el.id || '';
    const context = ['css', 'text'].includes(locator.by) && !isTextField(el) ? contextOf(el, name) : '';
    const hosts = shadowHosts(el);
    return {
      kind: kindOf(el),
      type: el.type || '',
      name,
      context,
      xpath: xpathOf(el, context),
      shadow: hosts.length ? { hosts, css: localCss(el) } : null,
      field: isPersonalId(field) ? '' : field,
      locator,
      css: cssOf(el),
      frame: framePath(),
    };
  }

  // ---------- Отправка ----------

  let active = false;
  let lastTarget = null; // обводится на скриншоте
  let lastActionAt = Date.now();

  function send(message) {
    try {
      chrome.runtime.sendMessage(message).catch(() => {});
    } catch {
      stop(); // расширение обновили или выключили
    }
  }

  // Шаги уходят строго в порядке действий, даже если один из них ждёт проверки в таймере
  const outbox = [];
  function flush() {
    while (outbox.length && outbox[0].ready) {
      const { message } = outbox.shift();
      if (message) send(message);
    }
  }

  // Если передан event, шаг запишется, только когда страница сама обработала это событие
  function step(action, el, extra = {}, event = null) {
    lastActionAt = Date.now();
    const target = el ? describe(el) : null;
    lastTarget = el;
    const entry = { ready: !event, message: { type: 'step', step: { action, target, ...extra, key: DOC_ID + (target?.css || '') } } };
    outbox.push(entry);
    if (event) {
      setTimeout(() => {
        if (!event.defaultPrevented) entry.message = null;
        entry.ready = true;
        flush();
      });
    }
    flush();
  }

  // ---------- Обработчики действий ----------

  function origin(e) {
    let el = e.composedPath()[0];
    if (el?.nodeType === Node.TEXT_NODE) el = el.parentElement;
    return el instanceof Element ? el : null;
  }

  function closestAcross(el, selector) {
    for (let n = el; n;) {
      const hit = n.closest(selector);
      if (hit) return hit;
      const root = n.getRootNode();
      n = root instanceof ShadowRoot ? root.host : null;
    }
    return null;
  }

  function clickTarget(e) {
    const raw = origin(e);
    if (!raw || raw === document.documentElement || raw === document.body) return null;
    const el = closestAcross(raw, INTERACTIVE);
    if (!el) return raw.ownerSVGElement?.parentElement || (raw.localName === 'svg' ? raw.parentElement : raw);
    if (el.isContentEditable) return editableRoot(el);
    // Клик по label браузер сам передаст полю
    if (el.localName === 'label') return el.control ? null : raw;
    // Эти элементы запишет событие change
    if (isToggle(el) || inputType(el) === 'file' || ['select', 'option'].includes(el.localName)) return null;
    return el;
  }

  // Ввод закончен: шаг можно записать на диск, а слова запомнить для следующих страниц
  function typedDone(el) {
    if (!keys.has(el)) return;
    remember(el);
    outbox.push({ ready: true, message: { type: 'typed' } });
    flush();
  }

  function editableRoot(el) {
    while (el.parentElement?.isContentEditable) el = el.parentElement;
    return el;
  }

  let enter = { at: 0, el: null };
  let pin = '';
  let pinAt = 0;

  function modifiers(e) {
    return [e.ctrlKey && 'Control', e.metaKey && 'Meta', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  }

  const handlers = {
    click(e) {
      if (picking || !e.isTrusted) return;
      const el = clickTarget(e);
      if (!el) return;
      // Enter в поле формы порождает клик по кнопке submit. Это не действие пользователя.
      if (e.detail === 0 && Date.now() - enter.at < 100 && el !== enter.el) return;
      if (isPinKey(el)) {
        pin = (Date.now() - pinAt < 30000 ? pin : '') + squash(el.textContent || el.value || el.getAttribute('aria-label'));
        pinAt = Date.now();
        hideHere('pin', M.toKnown(pin, 'token'));
        return step('pin', null);
      }
      hideSuggestion(el);
      step('click', el, { modifiers: modifiers(e) });
    },
    dblclick(e) {
      if (picking || !e.isTrusted) return;
      const el = clickTarget(e);
      if (el) step('dblclick', el);
    },
    contextmenu(e) {
      if (picking || !e.isTrusted) return;
      const el = clickTarget(e);
      if (el) step('rightclick', el);
    },
    input(e) {
      if (!e.isTrusted) return;
      let el = origin(e);
      if (!el) return;
      if (el.isContentEditable) el = editableRoot(el);
      if (!isTextField(el)) return;
      hideHere(el, []); // своё же значение поле скрывать не должно
      const value = typed(el, valueOf(el));
      hideWhileTyping(el);
      step('fill', el, { ...value, draft: true });
    },
    focusout(e) {
      const el = origin(e);
      if (e.isTrusted && el && isTextField(el)) typedDone(el.isContentEditable ? editableRoot(el) : el);
    },
    change(e) {
      if (!e.isTrusted) return;
      const el = origin(e);
      if (!el) return;
      if (isToggle(el)) step(el.checked ? 'check' : 'uncheck', el);
      else if (el.localName === 'select') step('select', el, chosen(el));
      else if (inputType(el) === 'file') step('upload', el, { values: fileNames(el) });
      else if (isTextField(el)) typedDone(el);
    },
    keydown(e) {
      if (picking || !e.isTrusted || e.isComposing) return;
      if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'Tab', 'CapsLock', 'Dead', 'Unidentified'].includes(e.key)) return;
      const el = origin(e);
      if (!el) return;
      const combo = e.ctrlKey || e.metaKey || (e.altKey && !e.getModifierState('AltGraph'));
      const mods = modifiers(e);
      const printable = e.key.length === 1;
      const key = printable && combo && /^(Key|Digit)/.test(e.code) ? e.code : e.key === ' ' ? 'Space' : e.key;
      const pressed = [...(printable && !combo ? [] : mods), key].join('+');
      const target = el === document.body || el === document.documentElement ? null
        : el.isContentEditable ? editableRoot(el) : el;
      const record = (event) => step('press', target, { value: pressed }, event);

      if (e.key === 'Enter' && !combo) {
        if (isTextField(el)) remember(el);
        enter = { at: Date.now(), el };
        if (isTextField(el) && !isMultiline(el)) record();
        else if (isMultiline(el)) record(e);
        return; // на кнопках и ссылках Enter превращается в click
      }
      if (e.key === 'Escape') return record();
      // Одиночные символы вне полей могут быть пин-кодом или текстом в самодельном редакторе
      if (printable && !combo && (isTextField(el) || !'/?'.includes(e.key))) return;
      // Стрелки, хоткеи и прочее пишем, только если страница их обработала
      record(e);
    },
    dragstart(e) {
      const el = origin(e);
      dragged = e.isTrusted && el ? describe(closestAcross(el, '[draggable="true"]') || el) : null;
    },
    drop(e) {
      const el = origin(e);
      if (e.isTrusted && dragged && el) step('drag', closestAcross(el, INTERACTIVE) || el, { source: dragged });
      dragged = null;
    },
  };
  let dragged = null;

  // ---------- Автоматические ожидаемые результаты: сообщения и окна ----------

  const pending = new Set();
  const reported = new WeakMap();
  let pendingTimer = 0;

  function queueLive(node) {
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el) return;
    const host = el.closest(LIVE);
    if (host) pending.add(host);
    if (node === el) for (const n of el.querySelectorAll(LIVE)) pending.add(n);
    if (!pending.size) return;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(flushLive, 250);
  }

  function flushLive() {
    const found = [...pending];
    pending.clear();
    if (Date.now() - lastActionAt > 15000) return;
    harvest();
    const checks = [];
    for (const el of found) {
      if (!el.isConnected || !isShown(el)) { reported.delete(el); continue; }
      const isDialog = el.localName === 'dialog' || /dialog/.test(el.getAttribute('role') || '');
      const text = isDialog ? displayName(el) : squash(textOf(el));
      if (!text || reported.get(el) === text) continue;
      reported.set(el, text);
      if (!isDialog && (text.length > 300 || /^(загрузка|подождите|loading|please wait)/i.test(text))) continue;
      // Сообщение внутри открытого окна уже описано самим окном
      if (!isDialog && found.some((o) => o !== el && o.contains(el) && checks.length)) continue;
      checks.push({
        kind: isDialog ? 'dialog' : 'message',
        name: cut(clean(text), isDialog ? 80 : 300),
        ...(isDialog ? {} : textCheck(el)),
        target: describe(el),
      });
    }
    if (!checks.length) return;
    outbox.push({ ready: true, message: { type: 'checks', checks: checks.slice(0, 3) } });
    flush();
  }

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach(queueLive);
      else if (r.type === 'characterData') queueLive(r.target);
      else if (r.target.matches(LIVE)) queueLive(r.target);
    }
  });

  // ---------- Режим «указать элемент для проверки» ----------

  let picking = false;
  let box = null;

  function pickTarget(e) {
    const el = origin(e);
    return el === document.documentElement ? null : el;
  }

  const pickHandlers = {
    mousemove(e) {
      const el = pickTarget(e);
      if (!el || !box) return;
      const r = el.getBoundingClientRect();
      Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    },
    click(e) {
      block(e);
      const el = pickTarget(e);
      if (!el) return;
      send({ type: 'picked', check: checkFor(el) });
      pick(false);
    },
    keydown(e) {
      if (e.key !== 'Escape') return;
      block(e);
      send({ type: 'picked', check: null });
      pick(false);
    },
    pointerdown: block, mousedown: block, pointerup: block, mouseup: block,
  };

  function block(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  function checkFor(raw) {
    const near = closestAcross(raw, INTERACTIVE);
    const label = near?.localName === 'label' ? near.control : null;
    const el = label || (near && near.localName !== 'label' ? near : raw);
    const target = describe(el);
    if (isToggle(el)) return { kind: el.checked ? 'checked' : 'unchecked', target };
    if (el.localName === 'select') {
      const { values, mask } = chosen(el);
      return mask || isPersonal(el.value) ? { kind: 'visible', target } : { kind: 'value', name: values[0] || '', value: el.value, target };
    }
    if (isTextField(el) && !el.isContentEditable) {
      const { value, mask, secret } = typed(el, el.value);
      // Личные данные внутри обычного текста: сверять поле целиком уже не с чем
      return secret || (!mask && value !== el.value) ? { kind: 'visible', target } : { kind: 'value', name: value, value, mask, target };
    }
    const text = squash(textOf(el));
    if (text && text.length <= 300 && !cfg.strict) {
      return { kind: 'text', name: clean(text), ...textCheck(el), target };
    }
    return { kind: 'visible', target };
  }

  function pick(on) {
    if (picking === on) return;
    picking = on;
    for (const [type, fn] of Object.entries(pickHandlers)) {
      window[on ? 'addEventListener' : 'removeEventListener'](type, fn, true);
    }
    box?.remove();
    box = null;
    if (on) {
      box = document.createElement('div');
      Object.assign(box.style, {
        position: 'fixed', display: 'none', zIndex: '2147483647', pointerEvents: 'none', boxSizing: 'border-box',
        border: '2px solid #1f7a5c', background: 'rgba(31,122,92,.15)', borderRadius: '3px', margin: '0',
      });
      document.documentElement.append(box);
    }
  }

  // ---------- Время загрузки страницы ----------

  function reportTiming() {
    if (window !== window.top) return;
    const entry = () => performance.getEntriesByType('navigation')[0];
    const page = (url) => url.split('#')[0];
    // Запись началась на уже открытой странице, а SPA успела сменить адрес: замер относится к другой странице
    if (document.readyState !== 'loading' && page(entry()?.name || '') !== page(location.href)) return;
    let lcp = 0;
    try {
      new PerformanceObserver((list) => { lcp = list.getEntries().at(-1).startTime; })
        .observe({ type: 'largest-contentful-paint', buffered: true });
    } catch { /* браузер не умеет LCP */ }
    const report = () => {
      const nav = entry();
      if (!active || !nav?.loadEventEnd) return;
      const ms = (v) => Math.max(0, Math.round(v - (nav.activationStart || 0)));
      send({ type: 'timing', timing: {
        load: ms(nav.loadEventEnd), ttfb: ms(nav.responseStart), dom: ms(nav.domContentLoadedEventEnd), ...(lcp ? { lcp: ms(lcp) } : {}),
      } });
    };
    // LCP может уточниться и после события load
    const loaded = () => { setTimeout(report); setTimeout(report, 2000); };
    if (document.readyState === 'complete') loaded();
    else window.addEventListener('load', loaded, { once: true });
  }

  // ---------- Скриншот ----------

  // Два кадра подряд гарантируют, что на экране уже то состояние, которое мы сейчас измерим
  function answerRedact(reply) {
    const late = setTimeout(() => reply(null), 500);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(late);
      let areas = null;
      try {
        harvest();
        if (active && !picking) areas = globalThis.__tcRedact(cfg, lastTarget);
      } catch { /* без скриншота лучше, чем с незакрашенными данными */ }
      reply(areas);
    }));
  }

  // ---------- Включение и выключение ----------

  function start(config = shared) {
    shared = config;
    refresh();
    if (active) return;
    active = true;
    lastActionAt = Date.now();
    for (const [type, fn] of Object.entries(handlers)) window.addEventListener(type, fn, true);
    observer.observe(document, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['open', 'hidden', 'class', 'style', 'aria-hidden'],
    });
    const scan = () => { if (document.documentElement) { harvest(); queueLive(document.documentElement); } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan, { once: true });
    else scan();
    reportTiming();
  }

  function stop() {
    if (!active) return;
    active = false;
    for (const [type, fn] of Object.entries(handlers)) window.removeEventListener(type, fn, true);
    observer.disconnect();
    clearTimeout(pendingTimer);
    pending.clear();
    pick(false);
  }

  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m.type === 'redact') { answerRedact(reply); return true; }
    if (m.type === 'stop') stop();
    if (m.type === 'config') { shared = m.config; refresh(); }
    if (m.type === 'pick') pick(m.on);
  });

  globalThis.__tcRecorder = { start };
  start();
})();
