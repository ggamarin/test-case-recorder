// Личные данные не попадают ни в хранилище, ни в файлы. Плюс настройки, окно сохранения и сохранение в папку.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { serveDemo } from './server.mjs';
import { launch, runSpec, waitFile } from './harness.mjs';
import { FORMATS } from '../extension/lib/export.js';
import { stepText, checkText } from '../extension/lib/format.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}test-results`;
await mkdir(out, { recursive: true });
await writeFile(`${out}/Скан паспорта Мышкина.pdf`, 'x');
const server = await serveDemo(4175);
const { ctx, sw, page, panel, errors, downloads } = await launch('http://localhost:4175/profile.html');
if (process.env.DEBUG) {
  const c = await ctx.newCDPSession(page);
  await c.send('Runtime.enable');
  c.on('Runtime.exceptionThrown', (e) => console.log('EXC', e.exceptionDetails.exception?.description));
}
const pause = (ms = 200) => new Promise((r) => setTimeout(r, ms));
const LEAKS = ['Агафья', 'Мышкина', '912 345', '912345', 'agafya', '1985', 'Лесная', '4509', 'ДОГ-77', '4111', 'second@mail', 'Орлова', 'Белов', 'Скан паспорта'];
let code = 1;

const stored = () => sw.evaluate(async () => {
  const s = await chrome.storage.local.get(null);
  return { all: JSON.stringify(s), current: s[`case:${s.currentId}`], session: JSON.stringify(await chrome.storage.session.get('known')) };
});
const start = async () => { await panel.click('#start'); await panel.waitForSelector('body[data-status=recording]'); };
const stop = async () => { await panel.click('#stop'); await panel.waitForSelector('body[data-status=idle]'); };
const noLeaks = (text, where) => { for (const l of LEAKS) assert.ok(!text.toLowerCase().includes(l.toLowerCase()), `${where}: утекло «${l}»`); };
const verify = async (selector) => {
  await pause(50);
  await panel.click('#pick');
  await panel.waitForSelector('#pick[aria-pressed=true]');
  await page.click(selector);
  await panel.waitForSelector('#pick[aria-pressed=false]');
};

// Снимок шага: доля пикселей цвета закраски в каждой области страницы
const covered = async (stepId, boxes) => panel.evaluate(async ([id, list, cover]) => {
  const { getShot } = await import('./lib/db.js');
  const image = await createImageBitmap(await getShot(id));
  const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
  g.drawImage(image, 0, 0);
  return Object.fromEntries(list.map(([name, x, y, w, h]) => {
    const { data } = g.getImageData(x, y, w, h);
    let hit = 0;
    for (let i = 0; i < data.length; i += 4) if (cover.every((c, k) => Math.abs(data[i + k] - c) < 24)) hit++;
    return [name, hit / (data.length / 4)];
  }));
}, [stepId, boxes, [139, 145, 142]]);

// Границы самого текста или картинки, независимо от кода расширения
const textBoxes = (selectors) => page.evaluate((list) => list.map((s) => {
  const el = document.querySelector(s);
  let r;
  if (el.matches('input,textarea,img')) {
    r = el.getBoundingClientRect();
    r = { x: r.x + 4, y: r.y + 4, width: r.width - 8, height: r.height - 8 };
  } else { const range = document.createRange(); range.selectNodeContents(el); r = range.getBoundingClientRect(); }
  return [s, Math.ceil(r.x), Math.ceil(r.y), Math.floor(r.width) - 1, Math.floor(r.height) - 1];
}), selectors);
const lastShot = async () => (await stored()).current.steps.filter((s) => s.shot).at(-1);
const saveShot = async (id, file) => writeFile(`${out}/${file}`, Buffer.from(await panel.evaluate(async (s) => {
  const { getShot } = await import('./lib/db.js');
  return (await new Response(await getShot(s)).bytes()).toBase64?.() ?? btoa(Array.from(new Uint8Array(await (await getShot(s)).arrayBuffer()), (b) => String.fromCharCode(b)).join(''));
}, id), 'base64'));

async function fillForm() {
  await page.goto('http://localhost:4175/profile.html');
  const type = async (name, text) => { await page.click(`[name=${name}]`); await page.keyboard.type(text); };
  await type('first', 'Агафья');
  await type('last', 'Мышкина');
  await type('tel', '+7 912 345-67-89');
  await type('mail', 'agafya@mail.ru');
  await page.focus('[name=dob]'); await page.keyboard.type('03151985');
  await type('ship', 'ул. Лесная, 5');
  await type('doc', '4509 123456');
  await type('contract', 'ДОГ-77');
  await type('pan', '4111111111111111');
  await type('note', 'Пишите на second@mail.ru после обеда');
  await page.setInputFiles('[name=scan]', `${out}/Скан паспорта Мышкина.pdf`);
  await page.click('text=Сохранить');
  await pause(500);
}

try {
  // ---------- Настройки задаём через саму страницу настроек ----------
  const opened = ctx.waitForEvent('page');
  await panel.click('#settings');
  const settings = await opened;
  await settings.waitForSelector('#caseFormat option', { state: 'attached' });
  await settings.fill('#hiddenFields', 'Номер договора');
  await settings.check('[name=purpose][value=auto]');
  await settings.selectOption('#caseFormat', 'rtf');
  await settings.selectOption('#autoFormat', 'playwright');
  await settings.fill('#subfolder', '../Проект: A/кейсы');
  await pause();
  await settings.screenshot({ path: `${out}/settings.png`, fullPage: true });
  assert.ok((await panel.textContent('#target')).includes('RTF (Word) и Playwright (TypeScript): Загрузки / Проект A / кейсы'), await panel.textContent('#target'));

  // ---------- Вымышленные данные ----------
  await start();
  await fillForm();
  await pause(2000);
  const shot = await lastShot();
  assert.ok(stepText(shot).includes('Сохранить'), stepText(shot));
  await saveShot(shot.id, 'privacy-shot.jpg');
  const fields = ['first', 'last', 'tel', 'mail', 'dob', 'ship', 'doc', 'contract', 'pan', 'note', 'scan'].map((n) => `[name=${n}]`);
  const hidden = await covered(shot.id, await textBoxes([...fields, 'tr:nth-child(1) td', 'tr:nth-child(2) td', '#odd', '#name', '#split b', '#split i', '#cell', '#avatar']));
  for (const [s, part] of Object.entries(hidden)) assert.ok(part > 0.97, `на скриншоте видно ${s}: закрашено ${part}`);
  const visible = await covered(shot.id, await textBoxes(['h1', '#sum', '#clients th:nth-child(2)', '#pad b']));
  for (const [s, part] of Object.entries(visible)) assert.ok(part < 0.2, `на скриншоте зря закрашено ${s}: ${part}`);
  await verify('#who');
  await verify('[name=mail]');
  for (const n of ['4', '7', '1', '1']) await page.click(`#pad button:text-is("${n}")`);
  await page.keyboard.press('9');
  await pause(1500);
  await page.click('tr:nth-child(2) .del');
  await pause();
  assert.ok((await stored()).session.includes('Мышкина'), 'во время записи слово для замены хранится в памяти');
  await stop();
  await pause(300);

  const first = await stored();
  noLeaks(first.all, 'хранилище');
  const steps = first.current.steps.map(stepText);
  assert.ok(first.current.steps[0].expected.some((e) => e.timing?.load >= 0), 'у открытия страницы есть время загрузки');
  const results = first.current.steps.flatMap((s) => s.expected.map(checkText));
  for (const [id, f] of Object.entries(FORMATS)) noLeaks(f.build(first.current), id);
  for (const t of ['Ввести «Иван» в поле «Имя»', 'Ввести «user@example.com» в поле «Эл. почта»', 'Ввести «тестовый текст» в поле «Номер договора»',
    'Ввести «Пишите на user@example.com после обеда» в поле «Комментарий»', 'Загрузить «test-file.pdf» в поле «Скан»']) assert.ok(steps.includes(t), t);
  assert.equal(steps.filter((s) => s.includes('экранной клавиатуре')).length, 1, 'пин-код одним шагом');
  assert.ok(!first.current.steps.find((s) => s.action === 'pin').shot, 'шаг с пин-кодом не снимается');
  assert.ok(!steps.some((s) => /Нажать (кнопку «)?\d/.test(s)), 'цифр кода нет в шагах');
  assert.ok(results.includes('Появилось сообщение «Спасибо, Иван! Письмо отправлено на user@example.com»'), results.join('\n'));
  assert.ok(results.includes('Отображается текст «Клиент: Иванов»'));

  const dir = `${downloads}/Проект A/кейсы`;
  const name = (await sw.evaluate(() => chrome.storage.session.get('lastSave'))).lastSave.saved.map((f) => f.path.split('/').pop());
  assert.ok((await waitFile(`${dir}/${name[0]}`)).startsWith('{\\rtf1'));
  assert.ok((await waitFile(`${dir}/${name[0]}`)).includes('\\jpegblip'), 'скриншоты внутри RTF');
  await writeFile(`${out}/privacy.rtf`, await waitFile(`${dir}/${name[0]}`));
  const spec = (await waitFile(`${dir}/${name[1]}`)).replace(/\['test-file\.pdf'\]/, '[]');
  assert.ok(await panel.locator('#toast button', { hasText: 'Показать' }).isVisible());

  // ---------- Заглушки, строгий режим, окно после остановки ----------
  await settings.check('[name=maskStyle][value=stub]');
  await settings.check('#strict');
  await settings.check('#askAfterStop');
  await settings.check('[name=purpose][value=case]');
  await pause();
  await start();
  assert.equal(await panel.locator('.step').count(), 1, '«Старт» после готового тест-кейса начинает новый');
  await fillForm();
  await panel.click('#pause');
  await page.click('h1');
  await panel.waitForSelector('body[data-status=paused]');
  await panel.screenshot({ path: `${out}/panel-paused.png` });
  const popup = ctx.waitForEvent('page');
  await stop();
  const dialog = await popup;
  await dialog.waitForSelector('#paths li');
  const second = await stored();
  noLeaks(second.all, 'хранилище, строгий режим');
  assert.ok(!JSON.stringify(second.current).includes('после обеда'));
  const strict = second.current.steps.map(stepText);
  for (const t of ['Ввести [email] в поле «Эл. почта»', 'Ввести [текст] в поле «Комментарий»', 'Ввести [дата рождения] в поле «Дата рождения»']) assert.ok(strict.includes(t), strict.join('\n'));
  assert.ok(!strict.some((s) => s.includes('«Анкета»')), 'на паузе ничего не пишется');

  await dialog.fill('#name', 'Анкета: заглушки');
  await dialog.selectOption('#caseFormat', 'txt');
  await dialog.fill('#subfolder', 'Итог');
  assert.equal(await dialog.textContent('#paths li'), 'Загрузки / Итог / Анкета заглушки.txt');
  await dialog.screenshot({ path: `${out}/save.png`, fullPage: true });
  await Promise.all([dialog.waitForEvent('close'), dialog.click('[type=submit]')]);
  assert.ok((await waitFile(`${downloads}/Итог/Анкета заглушки.txt`)).includes('Ввести [ФИО]') === false);

  // ---------- Своя папка. Системный выбор папки не автоматизируется, берём внутреннюю файловую систему ----------
  await settings.evaluate(async () => {
    const { saveSettings } = await import('./lib/settings.js');
    const { storeFolder } = await import('./lib/db.js');
    const dirHandle = await (await navigator.storage.getDirectory()).getDirectoryHandle('кейсы', { create: true });
    await storeFolder(dirHandle);
    await saveSettings({ place: 'folder', folderName: 'кейсы', askAfterStop: false, caseFormat: 'txt' });
  });
  await panel.fill('#title', 'В папку');
  for (let i = 0; i < 2; i++) { await panel.click('#save'); await pause(400); }
  const names = await settings.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('кейсы');
    const list = [];
    for await (const [n, h] of d.entries()) if (h.kind === 'file') list.push(`${n}:${(await (await h.getFile()).text()).startsWith('В папку')}`);
    return list.sort();
  }).catch((e) => [e.message]);
  assert.deepEqual(names, ['В папку (1).txt:true', 'В папку.txt:true']);

  // ---------- Кнопка «Скрыть» ----------
  await settings.uncheck('#strict');
  await pause();
  await start();
  await page.goto('http://localhost:4175/shop.html');
  await page.click('[aria-label=Комментарий]');
  await page.keyboard.type('Тайный проект');
  await pause();
  await panel.click('.hide:visible');
  await pause();
  assert.ok(!(await stored()).all.includes('Тайный'));

  // Остановка горячей клавишей или закрытием вкладок тоже сохраняет файл
  await settings.evaluate(async () => (await import('./lib/settings.js')).saveSettings({ place: 'downloads', subfolder: 'Закрытие' }));
  await panel.fill('#title', 'Закрыли вкладку');
  await pause();
  await page.close();
  await waitFile(`${downloads}/Закрытие/Закрыли вкладку.txt`);

  assert.deepEqual(errors, []);
  code = await runSpec('privacy', spec, {});
} catch (e) {
  console.error(e, errors, await sw.evaluate(async () => JSON.stringify(await chrome.storage.session.get('lastSave'))).catch(() => ''));
} finally {
  await ctx.close();
  server.close();
}
process.exit(code);
