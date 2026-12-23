// Page Object в живом браузере: выбор в настройках, запись, «Стоп», папка с классами на диске, повторное сохранение.
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { serveDemo } from './server.mjs';
import { launch, waitFile } from './harness.mjs';

const out = fileURLToPath(new URL('../test-results', import.meta.url));
await mkdir(out, { recursive: true });
const server = await serveDemo(4178);
const { ctx, sw, page, panel, errors, downloads } = await launch('http://localhost:4178/');
let code = 1;
const list = async (dir) => (await readdir(dir).catch(() => [])).filter((f) => !f.endsWith('.crdownload')).sort();
async function until(fn, what) {
  for (let i = 0; i < 50; i++) { const r = await fn(); if (r) return r; await new Promise((r2) => setTimeout(r2, 100)); }
  throw new Error(`не дождались: ${what}`);
}

try {
  const opened = ctx.waitForEvent('page');
  await panel.click('#settings');
  const settings = await opened;
  await settings.waitForSelector('#caseFormat option', { state: 'attached' });
  assert.equal(await settings.isVisible('#allureRow'), false);
  await settings.check('[name=purpose][value=auto]');
  assert.equal(await settings.isVisible('#allureRow'), false, 'для обычного автотеста шаги Allure не предлагаем');
  await settings.selectOption('#autoFormat', 'selenidePages');
  assert.equal(await settings.isVisible('#allureRow'), true);
  await settings.check('#allure');
  await until(() => sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings?.allure), 'настройка');
  await settings.setViewportSize({ width: 760, height: 1000 });
  await settings.screenshot({ path: `${out}/pages-settings.png` });
  await settings.close();
  await page.bringToFront();

  await panel.click('#start');
  await panel.waitForSelector('body[data-status=recording]');
  await page.fill('#email', 'agafya@corp.example');
  await page.fill('[name=password]', 'super-secret-1');
  await page.press('[name=password]', 'Enter');
  await page.waitForURL(/shop/);
  await page.waitForTimeout(400);
  await page.focus('[name=city]'); // selectOption() создаёт ненастоящее событие, рекордер такие пропускает
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(600);
  await panel.click('#stop');
  await panel.waitForSelector('body[data-status=idle]');

  const root = path.join(downloads, 'Тест-кейсы');
  const dirs = async () => (await list(root)).filter((f) => f.includes('Page Object'));
  const first = (await until(async () => (await dirs()).length === 1 && dirs(), 'папка'))[0];
  const names = await until(async () => { const l = await list(path.join(root, first)); return l.length === 3 && l; }, 'три файла');
  assert.deepEqual(names.filter((n) => /Page/.test(n)), ['MainPage.java', 'ShopPage.java']);
  const main = await waitFile(path.join(root, first, 'MainPage.java'));
  assert.ok(main.includes('Allure.step("Ввести [скрыто] в поле «Пароль»"') && main.includes('public class MainPage'));
  const test = await waitFile(path.join(root, first, names.find((n) => /Test/.test(n))));
  assert.ok(test.includes('shopPage.selectCity("София");'), test);
  for (const n of names) assert.ok(!/agafya|super-secret/.test(await readFile(path.join(root, first, n), 'utf8')), n);

  // Ещё раз из панели: новая папка, имена классов прежние
  await panel.selectOption('#format', 'seleniumPages');
  await new Promise((r) => setTimeout(r, 1100));
  await panel.click('#save');
  const both = await until(async () => { const d = await dirs(); return d.length === 2 && d; }, 'вторая папка');
  assert.deepEqual(await until(async () => { const l = await list(path.join(root, both[1])); return l.length === 3 && l; }, 'файлы второй папки'), names);
  const { lastSave } = await sw.evaluate(() => chrome.storage.session.get('lastSave'));
  assert.ok(!lastSave.error && lastSave.saved.length === 1, JSON.stringify(lastSave));

  // Окно сохранения показывает папку, а через системное окно уйдёт один архив
  const id = await sw.evaluate(async () => (await chrome.storage.local.get('currentId')).currentId);
  const save = await ctx.newPage();
  await save.goto(`${panel.url().replace(/panel\.html.*/, '')}save.html?case=${id}`);
  await save.waitForSelector('#paths li');
  assert.match(await save.textContent('#paths'), /папка «.+ Page Object»/);
  await save.check('[name=place][value=ask]');
  assert.match(await save.textContent('#paths'), /\.zip/);
  await save.screenshot({ path: `${out}/pages-save.png` });
  assert.deepEqual(errors, []);
  await writeFile(`${out}/pages.txt`, main);
  console.log('Page Object: настройки, запись и сохранение в порядке');
  code = 0;
} catch (e) {
  console.error(e.message, '\n', e.stack.split('\n').find((l) => l.includes('pages.mjs')), errors, await list(path.join(downloads, 'Тест-кейсы')));
} finally {
  await ctx.close();
  server.close();
}
process.exit(code);
