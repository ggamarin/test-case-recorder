// Короткая проверка сборки для Firefox через WebDriver BiDi.
// Запуск: npm run build && FIREFOX=/путь/к/firefox node tests/firefox.mjs
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { serveDemo } from './server.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const { stepText, checkText } = await import('../extension/lib/format.js');
const EXT = 'test-case-recorder@example.org';
const UUID = '11111111-2222-4333-8444-555555555555';
const profile = await mkdtemp(path.join(tmpdir(), 'tcr-ff-'));
await writeFile(`${profile}/user.js`, [
  ['extensions.webextensions.uuids', JSON.stringify({ [EXT]: UUID })],
  ['datareporting.policy.dataSubmissionEnabled', false],
  ['browser.shell.checkDefaultBrowser', false],
  ['browser.download.folderList', 2],
  ['browser.download.dir', `${profile}/Downloads`],
].map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));

const server = await serveDemo(4174);

const ff = spawn(process.env.FIREFOX || 'firefox', ['--headless', '--no-remote', '--profile', profile,
  '--remote-debugging-port=9333', 'about:blank'], {
  stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } });
const killer = setTimeout(() => { console.error('Превышено время ожидания'); ff.kill('SIGKILL'); process.exit(1); }, 50000);
let code = 1;
try {
  await new Promise((resolve) => ff.stderr.on('data', (d) => String(d).includes('WebDriver BiDi listening') && resolve()));
  const ws = new WebSocket('ws://127.0.0.1:9333/session');
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    const w = waiting.get(m.id);
    if (w) m.type === 'error' ? w.reject(new Error(`${w.method}: ${m.message}`)) : w.resolve(m.result);
  };
  const bidi = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const run = async (context, expression) => {
    const r = await bidi('script.evaluate', { expression, target: { context }, awaitPromise: true, userActivation: true });
    if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };

  await bidi('session.new', { capabilities: {} });
  await bidi('webExtension.install', { extensionData: { type: 'path', path: `${root}dist/firefox` } });
  const page = (await bidi('browsingContext.getTree')).contexts[0].context;
  await bidi('browsingContext.navigate', { context: page, url: 'http://localhost:4174/', wait: 'complete' });
  // Обычной навигацией на moz-extension:// не попасть, открываем панель из окна браузера
  const chromeWindow = (await bidi('browsingContext.getTree', { 'moz:scope': 'chrome' })).contexts[0].context;
  await run(chromeWindow, `void gBrowser.addTab('moz-extension://${UUID}/panel.html', {
    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() })`);
  let panel;
  for (let i = 0; i < 50 && !panel; i++) {
    await sleep(100);
    panel = (await bidi('browsingContext.getTree')).contexts.find((c) => c.url.startsWith('moz-extension:'))?.context;
  }
  assert.ok(panel, 'панель не открылась');
  await sleep(500);
  await bidi('browsingContext.activate', { context: page });

  const reply = await run(panel, `chrome.runtime.sendMessage({ cmd: 'start' }).then(JSON.stringify)`);
  assert.equal(reply, '{"ok":true}');

  const click = async (selector) => {
    const [x, y] = JSON.parse(await run(page, `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return JSON.stringify([Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]); })()`));
    await bidi('input.performActions', { context: page, actions: [{ type: 'pointer', id: 'm', actions: [
      { type: 'pointerMove', x, y }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }] });
  };
  const type = (keys) => bidi('input.performActions', { context: page, actions: [{ type: 'key', id: 'k',
    actions: [...keys].flatMap((value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }]) }] });

  await click('#email'); await type('qa@example.com');
  await click('[name=password]'); await type('wrong');
  await click('button'); await sleep(600);
  await click('[name=password]'); await run(page, `document.querySelector('[name=password]').value = ''`);
  await type('super-secret-1\uE007'); await sleep(1000);
  await click('[name=agree]');
  await click('[role=combobox]'); await type('ча\uE015\uE007');
  await click('li:nth-child(2) button');
  await click('#spa'); await sleep(2500);

  const data = JSON.parse(await run(panel, `chrome.storage.local.get(null).then((s) => JSON.stringify(s['case:' + s.currentId]))`));
  const shown = JSON.parse(await run(panel, `JSON.stringify([...document.querySelectorAll('.step')].map((n) => n.querySelector('textarea').value))`));
  const steps = data.steps.map(stepText);
  assert.deepEqual(shown, steps, 'панель показывает не то, что записано');
  assert.deepEqual(steps, [
    'Открыть страницу http://localhost:4174/',
    'Ввести «user@example.com» в поле «Email»',
    'Ввести значение в поле «Пароль» (в записи скрыто)',
    'Нажать кнопку «Войти»',
    'Ввести значение в поле «Пароль» (в записи скрыто)',
    'Нажать Enter в поле «Пароль»',
    'Отметить чекбокс «Согласен с условиями»',
    'Ввести «ча» в поле «Поиск»',
    'Нажать ↓ в поле «Поиск»',
    'Нажать Enter в поле «Поиск»',
    'Нажать кнопку «В корзину» в строке «Кофе»',
    'Перейти по ссылке «Каталог»',
  ]);
  const results = data.steps.flatMap((s) => s.expected.map(checkText)).join('\n');
  for (const t of ['Неверный пароль', '«Магазин»', '/catalog']) assert.ok(results.includes(t), `нет результата: ${t}`);
  for (const leak of ['qa@example', 'super-secret', 'wrong']) assert.ok(!JSON.stringify(data).includes(leak), `утекло: ${leak}`);

  // «Стоп» сохраняет файл в папку внутри загрузок
  await run(panel, `chrome.runtime.sendMessage({ cmd: 'stop' }).then(JSON.stringify)`);
  await sleep(1500);
  const last = await run(panel, `chrome.storage.session.get('lastSave').then(JSON.stringify)`);
  const files = await readdir(`${profile}/Downloads/Тест-кейсы`).catch(() => []);
  const saved = files.find((f) => f.endsWith('.txt'));
  const folder = files.find((f) => f.includes('скриншоты'));
  assert.ok(files.length === 2 && saved && folder, `файлы не сохранены: ${files} ${last}`);
  assert.ok((await readdir(`${profile}/Downloads/Тест-кейсы/${folder}`)).length >= 1, 'нет скриншотов');
  assert.ok(data.steps.flatMap((s) => s.expected).some((c) => c.timing), 'нет времени загрузки');
  assert.ok((await readFile(`${profile}/Downloads/Тест-кейсы/${saved}`, 'utf8')).includes('1. Открыть страницу'));
  console.log(`Firefox: записано ${steps.length} шагов, всё совпало, файл сохранён`);
  code = 0;
} catch (e) {
  console.error(e);
} finally {
  clearTimeout(killer);
  const gone = new Promise((r) => ff.on('exit', r));
  ff.kill();
  await gone;
  server.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
process.exit(code);
