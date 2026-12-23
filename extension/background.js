// Единственный, кто пишет в хранилище. Все изменения идут через очередь run(),
// поэтому порядок шагов совпадает с порядком действий.
import './lib/mask.js';
import { newCase, newStep, newCheck } from './lib/model.js';
import { loadSettings, maskConfig } from './lib/settings.js';
import { buildFiles, saveFiles, wantedFormats } from './lib/save.js';
import { FORMATS } from './lib/export.js';
import { hideValue, scrubCase } from './lib/scrub.js';
import { capture } from './lib/shots.js';
import { deleteShots, putShot, shotKeys } from './lib/db.js';

const M = globalThis.__tcMask;

// Скрипты на страницах не должны видеть сохранённые тест-кейсы, даже если страницу взломали
chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch(() => {});

const IDLE = { status: 'idle', caseId: null, tabs: [], picking: false };
const CONTINUE_MS = 2000; // навигация сразу после действия считается его следствием
const EFFECT_MS = 30000;

let rec = null;
let current = null;
let options = null; // настройки
let config = null; // правила обезличивания для страниц
let queue = Promise.resolve();

function run(fn) {
  const result = queue.then(load).then(fn);
  queue = result.catch((e) => console.error('[рекордер]', e));
  return result;
}

async function load() {
  // Введённые имена и адреса, которые надо скрывать дальше, держим только в памяти браузера, на диск они не пишутся
  options ||= await loadSettings();
  config ||= maskConfig(options, (await chrome.storage.session.get('known')).known);
  if (current) return;
  const s = await chrome.storage.local.get(['rec', 'currentId']);
  rec = s.rec || { ...IDLE };
  const key = `case:${s.currentId}`;
  current = (await chrome.storage.local.get(key))[key] || newCase();
  const { draft } = await chrome.storage.session.get('draft');
  const step = draft && current.steps.find((x) => x.id === draft.id && x.draft);
  if (step) step.value = draft.value;
}

// Недописанный номер карты или почта ещё не похожи на личные данные, а журнал хранилища помнит и старые значения.
// Поэтому до конца ввода значение живёт только в памяти браузера.
async function save() {
  current.updatedAt = Date.now();
  const step = current.steps.find((s) => s.draft);
  await chrome.storage.session.set({ draft: step ? { id: step.id, value: step.value } : null });
  const stored = step ? { ...current, steps: current.steps.map((s) => (s === step ? { ...s, value: '' } : s)) } : current;
  await chrome.storage.local.set({ rec, currentId: current.id, [`case:${current.id}`]: stored });
}

function finishTyping() {
  for (const s of current.steps) {
    if (!s.draft) continue;
    delete s.draft;
    if (!s.mask && !s.secret) s.value = M.scan(s.value, config).text;
  }
}

function badge() {
  const text = { recording: 'REC', paused: '||', idle: '' }[rec.status];
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: rec.status === 'recording' ? '#c8321f' : '#6b6f76' });
}

const cleanUrl = (url) => M.url(url, config);
const typing = new Map(); // что печатают прямо сейчас, до конца ввода
const cleanTitle = (t) => M.scan(t, typing.size ? { ...config, known: [...config.known, ...[...typing.values()].flat()] } : config).text;
const isWeb = (url) => /^(https?|file):/.test(url || '');
const tabNo = (tabId) => rec.tabs.indexOf(tabId) + 1;
const lastStep = () => current.steps.at(-1);

// ---------- Запись ----------

async function inject(tabId, frameId) {
  const target = frameId === undefined ? { tabId, allFrames: true } : { tabId, frameIds: [frameId] };
  try {
    await chrome.scripting.executeScript({ target, func: (c) => { globalThis.__tcConfig = c; }, args: [config], injectImmediately: true });
    await chrome.scripting.executeScript({ target, files: ['lib/mask.js', 'lib/redact.js', 'content.js'], injectImmediately: true });
    return true;
  } catch {
    return false; // chrome://, магазин расширений, уже закрытый фрейм
  }
}

const tell = (message) => Promise.all(rec.tabs.map((id) => chrome.tabs.sendMessage(id, message).catch(() => {})));

async function activeTab() {
  const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
  const tabs = await chrome.tabs.query({ windowId: win.id });
  const active = tabs.find((t) => t.active);
  if (!active?.url?.startsWith(chrome.runtime.getURL(''))) return active;
  // Открыты наши настройки: записываем сайт, с которого сюда пришли
  const site = tabs.filter((t) => isWeb(t.url)).sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
  if (site) await chrome.tabs.update(site.id, { active: true });
  return site;
}

async function startRecording(append = false) {
  if (rec.status === 'paused') return resumeRecording();
  if (rec.status !== 'idle') return;
  const tab = await activeTab();
  if (!tab) throw new Error('Откройте вкладку с тестируемым сайтом и нажмите «Старт» ещё раз.');
  if (current.steps.length && !append) current = newCase();
  rec = { status: 'recording', caseId: current.id, tabs: [tab.id], picking: false };
  if (isWeb(tab.url)) {
    if (!(await inject(tab.id))) {
      rec = { ...IDLE };
      throw new Error('Браузер не даёт расширениям работать на этой странице. Откройте тестируемый сайт и начните запись там.');
    }
    const url = cleanUrl(tab.url);
    if (current.lastUrl !== url) openPage(tab.id, url, tab.title);
  }
  badge();
  await save();
  scheduleShot(tab.id);
  await dropLostShots();
}

async function stopRecording() {
  if (rec.status === 'idle') return;
  await tell({ type: 'stop' });
  finishTyping();
  typing.clear();
  rec = { ...IDLE };
  badge();
  await save();
  afterStop(structuredClone(current)); // не ждём: окно сохранения может быть открыто долго
}

async function pauseRecording() {
  if (rec.status !== 'recording') return;
  await setPicking(false);
  finishTyping();
  rec.status = 'paused';
  badge();
  await save();
}

async function resumeRecording() {
  if (rec.status !== 'paused') return;
  rec.status = 'recording';
  badge();
  await save();
}

// ---------- Сохранение файла ----------

const report = (result) => chrome.storage.session.set({ lastSave: { at: Date.now(), ...result } });

function askWhere(id, reason = '') {
  const query = new URLSearchParams({ case: id, reason });
  return chrome.windows.create({ url: `save.html?${query}`, type: 'popup', width: 480, height: 640 });
}

async function saveNow(c, formats, settings) {
  try {
    await report({ saved: await saveFiles(await buildFiles(c, formats, '', settings.place, settings), settings) });
  } catch (e) {
    if (e.code === 'folder') await askWhere(c.id, e.message);
    else await report({ error: e.message });
  }
}

async function afterStop(c) {
  if (!c.steps.length) return report({ error: 'Шагов нет, сохранять нечего.' });
  const settings = await loadSettings();
  return settings.askAfterStop ? askWhere(c.id) : saveNow(c, wantedFormats(settings), settings);
}

async function setPicking(on) {
  if (on && rec.status !== 'recording') return;
  rec.picking = on;
  await tell({ type: 'pick', on });
  await save();
}

function openPage(tabId, url, title, action = 'goto') {
  current.steps.push(newStep({ action, url, tab: tabNo(tabId) }));
  pageOpened(tabId, url, title, true);
}

// «Открылась страница …» как ожидаемый результат последнего шага
// fresh: страница загружена с сервера, а не сменила адрес внутри SPA
function pageOpened(tabId, url, title = '', fresh = false) {
  current.lastUrl = url;
  title = cleanTitle(title);
  const step = lastStep();
  if (!step || Date.now() - step.at > EFFECT_MS) return;
  const tab = tabNo(tabId);
  const old = step.expected.find((c) => c.kind === 'url' && c.auto && c.tab === tab);
  const check = old || newCheck({ kind: 'url', auto: true, tab });
  Object.assign(check, { url, title });
  if (fresh) { check.fresh = true; delete check.timing; }
  if (!old) step.expected.push(check);
}

function addStep(raw, tabId) {
  const step = newStep({ ...raw, tab: tabNo(tabId) });
  if (step.action !== 'fill' || lastStep()?.key !== step.key) finishTyping();
  const isSame = (s) => s && !s.manual && s.key === step.key && s.tab === step.tab;
  // Клик в поле перед вводом отдельным шагом не нужен
  if (step.action === 'fill' && isSame(lastStep()) && lastStep().action === 'click' && !lastStep().text) current.steps.pop();
  const last = lastStep();
  const same = isSame(last);

  if (step.action === 'fill' && same && last.action === 'fill') {
    Object.assign(last, { value: step.value, secret: step.secret, mask: step.mask, draft: step.draft, at: step.at });
    return;
  }
  if (step.action === 'pin' && same && last.action === 'pin') { last.at = step.at; return; }
  if (step.action === 'press' && same && last.action === 'press' && last.value === step.value) {
    last.count = (last.count || 1) + 1;
    last.at = step.at;
    return;
  }
  if (step.action === 'dblclick') {
    for (let i = 0; i < 2; i++) {
      const s = lastStep();
      if (s?.action === 'click' && s.key === step.key) step.expected.unshift(...current.steps.pop().expected);
    }
  }
  current.steps.push(step);
}

function addAutoChecks(checks, tabId) {
  const step = lastStep();
  if (!step) return;
  for (const c of checks) {
    if (step.expected.some((x) => x.kind === c.kind && x.name === c.name)) continue;
    step.expected.push(newCheck({ ...c, auto: true, tab: tabNo(tabId) }));
  }
}

function addTiming(timing, tabId) {
  const check = current.steps.slice(-3).flatMap((s) => s.expected).findLast((c) => c.fresh && c.tab === tabNo(tabId));
  if (!check || !options.timing) return;
  check.timing = {};
  for (const k of ['load', 'ttfb', 'dom', 'lcp']) if (Number.isFinite(timing[k])) check.timing[k] = timing[k];
}

// ---------- Скриншоты ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shotTimer = 0;
let wanted = null; // какой шаг и какую вкладку снять
let shooting = Promise.resolve();

// Снимаем результат шага: ждём, пока страница загрузится и ненадолго затихнет
function scheduleShot(tabId) {
  const step = lastStep();
  if (!options.shots || !step || step.action === 'manual') return;
  clearTimeout(shotTimer);
  wanted = null;
  if (step.action === 'pin') return; // подсветка кнопок и табло могут выдать код
  wanted = { stepId: step.id, tabId };
  shotTimer = setTimeout(shoot, 350);
}

function shoot() {
  clearTimeout(shotTimer);
  const job = wanted;
  wanted = null;
  if (job) shooting = shooting.then(() => takeShot(job)).catch((e) => console.warn('[рекордер] скриншот', e));
  return shooting;
}

async function takeShot({ stepId, tabId }) {
  const needed = () => !wanted && rec.status === 'recording' && lastStep()?.action !== 'pin';
  for (let i = 0; i < 80; i++) {
    if (!needed()) return;
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) return;
    if (tab.status === 'complete') break;
    await sleep(250);
  }
  const shot = await capture(tabId, needed);
  if (!shot) return;
  await putShot(stepId, shot.blob);
  await run(async () => {
    const step = findStep(stepId);
    if (!step) return deleteShots([stepId]);
    step.shot = { width: shot.width, height: shot.height, at: Date.now() };
    await save();
  });
}

// Перед остановкой доснимаем последний шаг
const finishShots = () => (rec?.status === 'recording' ? Promise.race([shoot(), sleep(2500)]) : Promise.resolve());

// Снимки шагов, которых больше нет ни в одном тест-кейсе
async function dropLostShots() {
  const all = await chrome.storage.local.get(null);
  const used = new Set(Object.entries(all).filter(([k]) => k.startsWith('case:')).flatMap(([, c]) => c.steps.filter((s) => s.shot).map((s) => s.id)));
  const lost = (await shotKeys()).filter((id) => !used.has(id));
  if (lost.length) await deleteShots(lost);
}

const recorded = (tabId) => rec.status === 'recording' && rec.tabs.includes(tabId);

async function addKnown(words) {
  const known = [...config.known];
  for (const w of words) if (!known.some((k) => k.value === w.value)) known.push(w);
  config = { ...config, known };
  await chrome.storage.session.set({ known });
  await tell({ type: 'config', config });
}

function onPageMessage(m, tabId) {
  if (!recorded(tabId)) return;
  if (m.type === 'typing') { m.words.length ? typing.set(m.key, m.words) : typing.delete(m.key); return; }
  if (m.type === 'known') { typing.delete(m.key); return m.words.length ? addKnown(m.words) : undefined; }
  if (m.type === 'typed') { finishTyping(); return save(); }
  if (m.type === 'timing') { addTiming(m.timing, tabId); return save(); }
  if (m.type === 'step') { addStep(m.step, tabId); scheduleShot(tabId); }
  else if (m.type === 'checks') { addAutoChecks(m.checks, tabId); scheduleShot(tabId); }
  else if (m.type === 'picked') {
    if (m.check && lastStep()) lastStep().expected.push(newCheck({ ...m.check, tab: tabNo(tabId) }));
    return setPicking(false);
  } else return;
  return save();
}

// ---------- Навигация и вкладки ----------

chrome.webNavigation.onCommitted.addListener((d) => run(async () => {
  if (rec.status === 'idle' || !rec.tabs.includes(d.tabId)) return;
  await inject(d.tabId, d.frameId);
  if (d.frameId !== 0 || rec.status !== 'recording' || !isWeb(d.url)) return;
  if (rec.picking) await setPicking(false);

  const url = cleanUrl(d.url);
  const type = d.transitionType;
  const q = d.transitionQualifiers || [];
  const last = lastStep();
  const caused = last && Date.now() - last.at < CONTINUE_MS;
  const typed = ['typed', 'generated', 'auto_bookmark', 'keyword', 'keyword_generated', 'start_page'].includes(type) ||
    (q.includes('from_address_bar') && type !== 'reload');

  // «Назад» проверяем первым: у такого перехода остаётся тип исходного, например typed или reload
  if (q.includes('forward_back')) caused ? pageOpened(d.tabId, url, '', true) : openPage(d.tabId, url, '', 'history');
  else if (typed && !q.includes('client_redirect')) openPage(d.tabId, url);
  else if (type === 'reload' && !caused) openPage(d.tabId, url, '', 'reload');
  else pageOpened(d.tabId, url, '', true);
  scheduleShot(d.tabId);
  await save();
}));

// Переходы внутри SPA. Смену одних только параметров (?q=…) пропускаем.
const onSpa = (d) => run(async () => {
  if (d.frameId !== 0 || !recorded(d.tabId)) return;
  const url = cleanUrl(d.url);
  const path = (u) => (u || '').replace(/\?[^#]*/, '');
  if (path(url) === path(current.lastUrl)) return;
  pageOpened(d.tabId, url);
  scheduleShot(d.tabId);
  await save();
});
chrome.webNavigation.onHistoryStateUpdated.addListener(onSpa);
chrome.webNavigation.onReferenceFragmentUpdated.addListener(onSpa);

chrome.webNavigation.onCreatedNavigationTarget.addListener((d) => run(async () => {
  if (!recorded(d.sourceTabId) || rec.tabs.includes(d.tabId)) return;
  rec.tabs.push(d.tabId);
  if (lastStep()) lastStep().opensTab = tabNo(d.tabId);
  await inject(d.tabId);
  await save();
}));

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!info.title && info.status !== 'complete') return;
  run(async () => {
    if (!recorded(tabId)) return;
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab?.title) return;
    const url = cleanUrl(tab.url);
    const check = current.steps.slice(-3).flatMap((s) => s.expected)
      .findLast((c) => c.kind === 'url' && c.auto && c.tab === tabNo(tabId) && c.url === url);
    // Пока страница грузится, вместо заголовка приходит её адрес
    const title = cleanTitle(tab.title);
    if (!check || check.title === title || tab.url.includes(tab.title)) return;
    check.title = title;
    await save();
  });
});

chrome.tabs.onRemoved.addListener((tabId) => run(async () => {
  if (rec.status === 'idle' || !rec.tabs.includes(tabId)) return;
  const open = await Promise.all(rec.tabs.map((id) => chrome.tabs.get(id).catch(() => null)));
  if (!open.some((t) => t && t.id !== tabId)) await stopRecording();
}));

// ---------- Команды панели ----------

const findStep = (id) => current.steps.find((s) => s.id === id);

const commands = {
  start: ({ append }) => startRecording(append),
  stop: stopRecording,
  pause: pauseRecording,
  pick: ({ on }) => setPicking(on),

  async save({ format }) {
    const settings = await loadSettings();
    finishTyping();
    if (Object.hasOwn(FORMATS, format)) saveNow(structuredClone(current), [format], settings);
  },
  showFile: ({ id }) => { chrome.downloads.show(id); },

  // Пока идёт запись, менять тест-кейс нельзя
  async newCase() {
    if (rec.status !== 'idle') return;
    current = newCase();
    await save();
  },
  async selectCase({ id }) {
    if (rec.status !== 'idle') return;
    const key = `case:${id}`;
    const found = (await chrome.storage.local.get(key))[key];
    if (!found) return;
    current = found;
    await chrome.storage.local.set({ currentId: id });
  },
  async deleteCase() {
    if (rec.status !== 'idle') return;
    await deleteShots(current.steps.map((s) => s.id));
    await chrome.storage.local.remove(`case:${current.id}`);
    const all = await chrome.storage.local.get(null);
    current = Object.entries(all).filter(([k]) => k.startsWith('case:')).map(([, v]) => v)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0] || newCase();
    await save();
  },
  async patchCase({ patch }) {
    for (const k of ['title', 'preconditions', 'priority']) if (k in patch) current[k] = patch[k];
    await save();
  },

  async patchStep({ id, text }) {
    const step = findStep(id);
    if (step) { step.text = text; await save(); }
  },
  async hideStep({ id }) {
    const step = findStep(id);
    if (step?.action === 'fill' && !step.secret && !step.mask) {
      const { value } = step;
      hideValue(current, step, config);
      if (value.trim().length >= 3) await addKnown([{ value: value.trim(), kind: 'text' }]);
      await save();
    }
  },
  openShot: ({ id }) => chrome.windows.create({ url: `shot.html?${new URLSearchParams({ case: current.id, step: id })}`, type: 'popup', width: 1100, height: 820 }),
  // Снимок закрасили вручную (size) или удалили
  async setShot({ caseId, id, size }) {
    const key = `case:${caseId}`;
    const c = caseId === current.id ? current : (await chrome.storage.local.get(key))[key];
    const step = c?.steps.find((s) => s.id === id);
    if (!step) return;
    if (size) step.shot = { ...size, at: Date.now() };
    else { delete step.shot; await deleteShots([id]); }
    await (c === current ? save() : chrome.storage.local.set({ [key]: c }));
  },
  async insertStep({ index, step }) {
    current.steps.splice(index, 0, step || newStep({ action: 'manual', manual: true }));
    await save();
  },
  async deleteStep({ id }) {
    current.steps = current.steps.filter((s) => s.id !== id);
    await save();
  },
  async moveStep({ id, by }) {
    const from = current.steps.findIndex((s) => s.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= current.steps.length) return;
    current.steps.splice(to, 0, ...current.steps.splice(from, 1));
    await save();
  },

  async addCheck({ stepId }) {
    const step = findStep(stepId);
    if (step) { step.expected.push(newCheck({ kind: 'manual' })); await save(); }
  },
  async patchCheck({ stepId, id, text }) {
    const check = findStep(stepId)?.expected.find((c) => c.id === id);
    if (check) { check.text = text; await save(); }
  },
  async deleteCheck({ stepId, id }) {
    const step = findStep(stepId);
    if (step) { step.expected = step.expected.filter((c) => c.id !== id); await save(); }
  },
};

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.cmd) {
    // Управлять записью может только наша панель, но не скрипт на странице
    if (!sender.url?.startsWith(chrome.runtime.getURL('')) || !Object.hasOwn(commands, m.cmd)) return;
    (m.cmd === 'stop' ? finishShots() : Promise.resolve()).then(() => run(() => commands[m.cmd](m))).then(() => reply({ ok: true }), (e) => reply({ error: e.message }));
    return true;
  }
  if (sender.tab) run(() => onPageMessage(m, sender.tab.id)).catch(() => {});
});

chrome.commands.onCommand.addListener((name) => (name === 'toggle-recording' ? finishShots() : Promise.resolve()).then(() => run(async () => {
  if (name === 'toggle-recording') await (rec.status === 'idle' ? startRecording() : stopRecording());
  if (name === 'toggle-pause') await (rec.status === 'paused' ? resumeRecording() : pauseRecording());
  if (name === 'pick-check') await setPicking(!rec.picking);
})));

// ---------- Открытие панели ----------

const hasSidePanel = !!chrome.sidePanel?.setPanelBehavior;
if (hasSidePanel) chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.action.onClicked.addListener(() => {
  if (globalThis.browser?.sidebarAction) browser.sidebarAction.toggle();
  // Браузер без боковой панели: открываем отдельным окном
  else if (!hasSidePanel) chrome.windows.create({ url: 'panel.html', type: 'popup', width: 420, height: 760 });
});

// После перезапуска браузера номера вкладок уже другие, запись продолжать нельзя
const reset = () => run(async () => {
  rec = { ...IDLE };
  // Браузер закрыли посреди ввода: значение было только в памяти
  for (const s of current.steps) if (s.draft && !s.value) Object.assign(s, { value: M.render('text', config, s.target?.type), mask: 'text' });
  finishTyping();
  badge();
  await save();
});
chrome.runtime.onStartup.addListener(reset);
chrome.runtime.onInstalled.addListener(({ reason }) => {
  reset();
  if (reason === 'update') run(scrubOldCases);
});

// Тест-кейсы из версий, которые ещё не обезличивали данные
async function scrubOldCases() {
  const all = await chrome.storage.local.get(null);
  for (const [key, c] of Object.entries(all)) {
    if (!key.startsWith('case:')) continue;
    scrubCase(c, config);
    await chrome.storage.local.set({ [key]: c });
    if (c.id === current.id) current = c;
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  run(async () => {
    options = await loadSettings();
    config = maskConfig(options, config.known);
    if (rec.status !== 'idle') await tell({ type: 'config', config });
  });
});
