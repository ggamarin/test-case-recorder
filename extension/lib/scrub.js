// Обезличивает уже записанные шаги: кнопка «Скрыть» и тест-кейсы из старых версий.
import './mask.js';

const M = globalThis.__tcMask;

function rewrite(item, change) {
  for (const k of ['value', 'name', 'visible', 'text', 'title']) if (typeof item[k] === 'string') item[k] = change(item[k]);
}

function rewriteTarget(t, change) {
  if (!t) return;
  t.name = change(t.name);
  t.context = change(t.context || '');
  if (change(t.field) !== t.field) t.field = '';
  t.css = change(t.css);
  if (change(JSON.stringify(t.locator)) !== JSON.stringify(t.locator)) t.locator = { by: 'css', value: t.css };
  if (t.xpath && change(t.xpath) !== t.xpath) t.xpath = '';
}

function rewriteCase(c, change) {
  for (const s of c.steps) {
    const before = JSON.stringify(s.values);
    rewrite(s, change);
    if (s.values) s.values = s.values.map(change);
    if (s.action === 'select' && JSON.stringify(s.values) !== before) s.mask = 'text';
    rewriteTarget(s.target, change);
    rewriteTarget(s.source, change);
    for (const e of s.expected) {
      const was = `${e.name}${e.value}${e.visible}`;
      rewrite(e, change);
      if (`${e.name}${e.value}${e.visible}` !== was) {
        if (['message', 'text'].includes(e.kind)) e.fragment = '';
        if (e.kind === 'value') e.mask = 'text';
      }
      rewriteTarget(e.target, change);
    }
  }
}

// Прячет введённое в шаге значение здесь и везде, где оно повторяется
export function hideValue(c, step, cfg, kind = 'text') {
  const { value } = step;
  const type = step.target.type;
  if (value?.trim().length >= 3) rewriteCase(c, (s) => s.split(value).join(M.render(kind, cfg, type)));
  Object.assign(step, { value: M.render(kind, cfg, type), mask: kind });
}

export function scrubCase(c, cfg) {
  for (const s of c.steps) {
    if (s.action !== 'fill' || s.secret || s.mask || !s.value) continue;
    const kind = M.fieldKind({ type: s.target.type, autocomplete: '', attrs: [s.target.field], labels: [s.target.name] }, cfg);
    if (kind === 'secret') Object.assign(s, { value: '', secret: true });
    else if (kind) hideValue(c, s, cfg, kind);
  }
  for (const s of c.steps) {
    if (s.url) s.url = M.url(s.url, cfg);
    for (const e of s.expected) if (e.url) e.url = M.url(e.url, cfg);
  }
  rewriteCase(c, (s) => M.scan(s, cfg).text);
  if (c.lastUrl) c.lastUrl = M.url(c.lastUrl, cfg);
}
