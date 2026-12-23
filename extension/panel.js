import { stepText, checkText, caseTitle, timingText } from './lib/format.js';
import { FORMATS, formatsOf } from './lib/export.js';
import { DEFAULTS } from './lib/settings.js';
import { getShot, loadFolder } from './lib/db.js';
import { describePlace } from './lib/place.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children);
  return n;
};

let state = { rec: { status: 'idle' }, current: null, cases: [], settings: DEFAULTS };
let error = '';

async function send(cmd, data = {}) {
  error = '';
  const r = await chrome.runtime.sendMessage({ cmd, ...data });
  if (r?.error) { error = r.error; renderControls(); }
}

// ---------- Поля, которые можно править во время записи ----------

function fit(area) {
  area.style.height = 'auto';
  area.style.height = `${area.scrollHeight + 2}px`;
}

// Не трогаем поле, в котором сейчас печатают
function setValue(field, value) {
  if (field === document.activeElement || field.value === value) return;
  field.value = value;
  if (field.localName === 'textarea') fit(field);
}

function editable(label, save) {
  const area = el('textarea', { rows: 1 });
  area.setAttribute('aria-label', label);
  area.addEventListener('input', () => { fit(area); save(area.value); });
  // Стёрли текст целиком: возвращаем автоматический
  area.addEventListener('blur', () => { if (!area.value.trim()) save(null); });
  area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); area.blur(); } });
  return area;
}

// Обновляет список, сохраняя существующие узлы и фокус в них
function reconcile(list, items, create, update) {
  const old = new Map([...list.children].map((n) => [n.dataset.id, n]));
  items.forEach((item, i) => {
    let node = old.get(item.id);
    if (!node) { node = create(item); node.dataset.id = item.id; }
    old.delete(item.id);
    if (list.children[i] !== node) list.insertBefore(node, list.children[i] || null);
    update(node, item, i);
  });
  old.forEach((n) => n.remove());
}

// ---------- Шаги ----------

const button = (text, title, onclick) => {
  const b = el('button', { type: 'button', textContent: text, title, onclick });
  b.setAttribute('aria-label', title);
  return b;
};

function createStep({ id }) {
  const node = el('li', { className: 'step' });
  const num = el('span', { className: 'num' });
  const text = editable('Шаг', (v) => send('patchStep', { id, text: v }));
  const checks = el('div', { className: 'checks' });
  const css = button('', 'Скопировать CSS-селектор', () => copy(css.textContent, 'Селектор скопирован'));
  css.className = 'css';
  const hide = button('Скрыть', 'Скрыть введённое значение', () => hideStep(id));
  hide.className = 'hide';
  const add = button('+ результат', 'Добавить ожидаемый результат', () => { focusNew = true; send('addCheck', { stepId: id }); });
  add.className = 'add';
  const up = button('↑', 'Переместить выше', () => send('moveStep', { id, by: -1 }));
  const down = button('↓', 'Переместить ниже', () => send('moveStep', { id, by: 1 }));
  const del = button('✕', 'Удалить шаг', () => removeStep(id));
  const timing = el('p', { className: 'timing' });
  const image = el('img', { alt: '' });
  const shot = button('', 'Открыть скриншот', () => send('openShot', { id }));
  shot.className = 'shot';
  shot.append(image);
  node.append(num, el('div', {}, text, checks, timing, shot, el('div', { className: 'tools' }, css, hide, add, up, down, del)));
  node.parts = { num, text, checks, timing, shot, image, css, hide, up, down };
  return node;
}

function updateStep(node, step, i) {
  const { num, text, checks, timing, shot, image, css, hide, up, down } = node.parts;
  num.textContent = i + 1;
  setValue(text, stepText(step));
  text.placeholder = 'Опишите шаг';
  const times = step.expected.map((c) => c.timing).filter(Boolean);
  timing.textContent = times.map(timingText).join('\n');
  timing.hidden = !times.length;
  showShot(shot, image, step);
  css.textContent = step.target?.css || '';
  css.hidden = !step.target || state.settings.purpose !== 'auto';
  hide.hidden = step.action !== 'fill' || !!step.secret || !!step.mask || (!step.value && !step.draft);
  up.disabled = i === 0;
  down.disabled = i === state.current.steps.length - 1;
  reconcile(checks, step.expected, (c) => createCheck(step.id, c), (n, c) => setValue(n.area, checkText(c)));
}

function createCheck(stepId, { id }) {
  const node = el('div', { className: 'check' });
  node.area = editable('Ожидаемый результат', (v) => send('patchCheck', { stepId, id, text: v }));
  node.area.placeholder = 'Что должно произойти';
  node.append(node.area, button('✕', 'Удалить результат', () => send('deleteCheck', { stepId, id })));
  return node;
}

async function showShot(button, image, step) {
  button.hidden = !step.shot;
  const version = step.shot ? String(step.shot.at) : '';
  if (image.dataset.version === version) return;
  image.dataset.version = version;
  if (image.src) URL.revokeObjectURL(image.src);
  image.removeAttribute('src');
  if (!version) return;
  image.width = step.shot.width;
  image.height = step.shot.height;
  const blob = await getShot(step.id);
  if (blob && image.dataset.version === version) image.src = URL.createObjectURL(blob);
}

async function hideStep(id) {
  await send('hideStep', { id });
  if (state.current.steps.some((s) => s.shot)) toast('Значение скрыто в шагах. Проверьте скриншоты: там его можно закрасить вручную.');
}

async function removeStep(id) {
  const index = state.current.steps.findIndex((s) => s.id === id);
  const step = state.current.steps[index];
  await send('deleteStep', { id });
  toast('Шаг удалён', () => send('insertStep', { index, step }));
}

// ---------- Отрисовка ----------

function describeTarget() {
  const s = state.settings;
  if (s.askAfterStop) return 'После «Стоп» спрошу, куда и в каком формате сохранить.';
  const formats = [s.caseFormat, ...(s.purpose === 'auto' ? [s.autoFormat] : [])].map((f) => FORMATS[f].label).join(' и ');
  return `После «Стоп» сохраню ${formats}: ${describePlace(s)}.`;
}

let shownFormats = '';
function renderFormats() {
  const { purpose, caseFormat } = state.settings;
  if (shownFormats === purpose + caseFormat) return;
  shownFormats = purpose + caseFormat;
  const list = [...formatsOf('case'), ...(purpose === 'auto' ? formatsOf('auto') : [])];
  $('format').replaceChildren(...list.map(([value, f]) => el('option', { value, textContent: f.label })));
  $('format').value = caseFormat;
}

let focusNew = false;

function renderControls() {
  const { status, picking } = state.rec;
  const steps = state.current?.steps.length || 0;
  document.body.dataset.status = status;
  $('start').disabled = status === 'recording';
  $('pause').disabled = status !== 'recording';
  $('stop').disabled = status === 'idle';
  $('cases').disabled = $('newCase').disabled = $('deleteCase').disabled = status !== 'idle';
  $('append').hidden = status !== 'idle' || !steps;
  $('pick').hidden = status === 'idle';
  $('pick').textContent = picking ? 'Отменить' : 'Добавить проверку';
  $('target').firstElementChild.textContent = describeTarget();
  $('pick').title = 'Указать на странице элемент, который нужно проверить';
  $('pick').disabled = status !== 'recording';
  $('pick').setAttribute('aria-pressed', !!picking);
  $('status').classList.toggle('error', !!error);
  $('status').textContent = error || (picking ? 'Кликните на странице по элементу, который нужно проверить. Esc отменяет.'
    : { idle: '', recording: 'Идёт запись. Действуйте на странице как обычно.', paused: 'Пауза. Действия не записываются. «Старт» продолжит запись.' }[status]);
}

function render() {
  const c = state.current;
  renderControls();
  const options = c && !state.cases.some((x) => x.id === c.id) ? [c, ...state.cases] : state.cases;
  $('cases').replaceChildren(...options.map((x) => el('option', { value: x.id, textContent: caseTitle(x), selected: x.id === c?.id })));
  setValue($('title'), c?.title || '');
  setValue($('preconditions'), c?.preconditions || '');
  $('priority').value = c?.priority || '';

  const main = document.querySelector('main');
  const before = $('steps').children.length;
  const atEnd = main.scrollHeight - main.scrollTop - main.clientHeight < 80;
  reconcile($('steps'), c?.steps || [], createStep, updateStep);
  const after = $('steps').children.length;
  if (after > before && atEnd) main.scrollTop = main.scrollHeight;
  if (focusNew) {
    const blank = [...document.querySelectorAll('.step textarea')].find((a) => !a.value);
    if (blank) { blank.focus(); focusNew = false; }
  }
  $('empty').hidden = after > 0;
  $('copy').disabled = $('save').disabled = !after;
  renderFormats();
}

async function refresh() {
  const all = await chrome.storage.local.get(null);
  const cases = Object.entries(all).filter(([k]) => k.startsWith('case:')).map(([, v]) => v).sort((a, b) => b.createdAt - a.createdAt);
  state = { rec: all.rec || { status: 'idle' }, cases, current: all[`case:${all.currentId}`] || null, settings: { ...DEFAULTS, ...all.settings } };
  render();
}

// ---------- Экспорт ----------

let toastTimer = 0;
function toast(text, action, label = 'Вернуть') {
  const [span, btn] = $('toast').children;
  span.textContent = text;
  btn.hidden = !action;
  btn.textContent = label;
  btn.onclick = () => { $('toast').hidden = true; action(); };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, action ? 8000 : 4000);
}

function showSaved({ saved, error: problem }) {
  if (problem) return toast(problem);
  const id = saved[0].id;
  toast(`Сохранено: ${saved.map((f) => f.path).join(', ')}`, id === undefined ? null : () => send('showFile', { id }), 'Показать');
}

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Не удалось скопировать. Кликните в панель и попробуйте ещё раз.'); }
}

// ---------- События ----------

async function start(append) {
  // В Firefox и при ограниченном доступе к сайтам разрешение надо попросить
  const ok = state.rec.status === 'paused' || await chrome.permissions.request({ origins: ['<all_urls>'] });
  if (ok) return send('start', { append });
  error = 'Без доступа к сайтам запись невозможна. Нажмите «Старт» ещё раз и разрешите доступ.';
  renderControls();
}

async function stop() {
  // Доступ к папке браузер даёт только по клику, поэтому спрашиваем здесь, а не при сохранении
  if (state.settings.place === 'folder' && !state.settings.askAfterStop) {
    await loadFolder().then((f) => f?.requestPermission({ mode: 'readwrite' })).catch(() => {});
  }
  await send('stop');
}

$('start').onclick = () => start(false);
$('append').onclick = () => start(true);
$('pause').onclick = () => send('pause');
$('stop').onclick = stop;
$('settings').onclick = () => chrome.runtime.openOptionsPage();
$('pick').onclick = () => send('pick', { on: !state.rec.picking });
$('newCase').onclick = () => send('newCase');
$('deleteCase').onclick = () => {
  if (!state.current?.steps.length || confirm(`Удалить «${caseTitle(state.current)}»? Вернуть его будет нельзя.`)) send('deleteCase');
};
$('cases').onchange = (e) => send('selectCase', { id: e.target.value });
$('title').oninput = (e) => send('patchCase', { patch: { title: e.target.value } });
$('preconditions').oninput = (e) => { fit(e.target); send('patchCase', { patch: { preconditions: e.target.value } }); };
$('priority').onchange = (e) => send('patchCase', { patch: { priority: e.target.value } });
$('addStep').onclick = () => { focusNew = true; send('insertStep', { index: state.current?.steps.length || 0 }); };
$('copy').onclick = () => copy(FORMATS[$('format').value].build(state.current, {}, state.settings), 'Тест-кейс скопирован');
$('save').onclick = () => send('save', { format: $('format').value });
window.addEventListener('resize', () => document.querySelectorAll('textarea').forEach(fit));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') refresh();
  else if (changes.lastSave?.newValue) showSaved(changes.lastSave.newValue);
});
refresh();
