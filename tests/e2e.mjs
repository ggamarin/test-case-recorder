// Записывает сценарий на демо-стенде настоящим расширением, проверяет шаги,
// затем прогоняет сгенерированный автотест на том же стенде.
import { copyFile, readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { serveDemo } from './server.mjs';
import { launch, runSpec, waitFile } from './harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}test-results`;
await mkdir(out, { recursive: true });
const site = 'http://localhost:4173';
const server = await serveDemo(4173);
const { ctx, sw, page, panel, errors, downloads } = await launch(`${site}/?token=abc123`);
let code = 1;
try {
  const pause = (ms = 150) => new Promise((r) => setTimeout(r, ms));

  // Кнопка «Проверка» и клик по элементу
  const verify = async (selector, where = page) => {
    await pause(50);
    await panel.click('#pick');
    await panel.waitForSelector('#pick[aria-pressed=true]');
    await where.locator(selector).click();
    await panel.waitForSelector('#pick[aria-pressed=false]');
  };

  await panel.fill('#title', 'Покупка: вход и корзина');
  await panel.fill('#preconditions', 'Пользователь зарегистрирован');
  await panel.selectOption('#priority', 'Высокий');
  await sw.evaluate(() => chrome.storage.local.set({ settings: { purpose: 'auto', autoFormat: 'playwright', caseFormat: 'md' } }));
  await panel.waitForFunction(() => document.querySelector('#target').textContent.includes('Playwright'));
  await panel.click('#start');
  await panel.waitForSelector('body[data-status=recording]');

  await page.click('text=Email *');
  await page.keyboard.type('qa@example.com');
  await page.click('[name=password]');
  await page.keyboard.type('wrong');
  await page.click('button');
  await page.waitForSelector('text=Неверный пароль');
  await pause(1500); // человек не щёлкает быстрее, а снимку нужно время
  await page.fill('[name=password]', '');
  await page.type('[name=password]', 'super-secret-1');
  await page.keyboard.press('Enter');
  await page.waitForURL(/shop/);
  await pause(400);

  await page.focus('[name=city]');
  await page.keyboard.press('ArrowDown');
  await page.click('text=Согласен с условиями');
  await page.click('.sw i');
  await verify('.sw i');
  await page.click('text=Наличные');
  await page.focus('[name=date]');
  await page.keyboard.type('12222026');
  await verify('[name=date]');
  await page.click('option:text("Утро")');
  await page.click('option:text("Вечер")', { modifiers: ['Control'] });
  await verify('#slots');
  await page.setInputFiles('[name=avatar]', `${root}package.json`);
  await page.click('[role=combobox]');
  await page.keyboard.type('ча');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await verify('#picked');
  await page.click('li:nth-child(2) button');
  await pause(1500);

  await verify('#total');

  await page.click('[data-qa=open-cart]');
  await pause(500);
  await page.click('#close');
  await page.dblclick('#dbl');
  await verify('#dbl');
  await page.click('[aria-label=Комментарий]');
  await page.keyboard.type('строка 1\nстрока 2');
  await verify('[aria-label=Комментарий]');
  await page.click('#chat');
  await page.keyboard.type('привет');
  await page.keyboard.press('Enter');
  await verify('#log');
  await page.dragAndDrop('#src', '#dst');
  await verify('#dst');
  await page.click('text=Кнопка в тени');
  await verify('my-widget output');
  const frame = page.frameLocator('iframe');
  await frame.locator('[name=holder]').click();
  await page.keyboard.type('IVAN');
  await frame.locator('button').click();
  await verify('button', frame);
  await pause();

  // На паузе ничего не пишем
  await panel.click('#pause');
  await page.click('h1');
  await pause();
  await panel.click('#start');
  await panel.waitForSelector('body[data-status=recording]');

  await page.click('#spa');
  await pause();
  const popup = ctx.waitForEvent('page');
  await page.click('text=Справка');
  const help = await popup;
  await help.waitForLoadState();
  await pause(300);
  await help.click('text=Полезно');
  await pause(400);
  await panel.bringToFront();
  await panel.screenshot({ path: `${out}/panel-recording.png` });
  await panel.click('#stop');
  await panel.waitForSelector('body[data-status=idle]');
  // После «Стоп» оба файла сами легли в папку из настроек
  assert.ok((await waitFile(`${downloads}/Тест-кейсы/Покупка вход и корзина.md`)).includes('Неверный пароль'));
  assert.ok((await waitFile(`${downloads}/Тест-кейсы/Покупка вход и корзина.spec.ts`)).includes('test.step'));
  const savedMd = await waitFile(`${downloads}/Тест-кейсы/Покупка вход и корзина.md`);
  const images = [...savedMd.matchAll(/!\[Шаг \d+\]\(<(.+?)>\)/g)].map((m) => m[1]);
  assert.ok(images.length >= 3, `скриншотов: ${images.length}`);
  for (const p of images) {
    await waitFile(`${downloads}/Тест-кейсы/${p}`);
    assert.deepEqual([...(await readFile(`${downloads}/Тест-кейсы/${p}`)).subarray(0, 2)], [0xff, 0xd8], p);
  }
  await copyFile(`${downloads}/Тест-кейсы/${images.at(-1)}`, `${out}/shot-last.jpg`);
  assert.match(savedMd, /Загрузка \d+,\d\d с \(первый байт/);
  await page.click('h1');
  await pause();

  // Правки в панели: текст, порядок, удаление с возвратом, ручной шаг
  const count = await panel.locator('.step').count();
  const first = panel.locator('.step').first();
  await first.getByLabel('Удалить шаг').click();
  await panel.waitForFunction((n) => document.querySelectorAll('.step').length === n, count - 1);
  await panel.click('#toast button');
  await panel.waitForFunction((n) => document.querySelectorAll('.step').length === n, count);
  await panel.click('#addStep');
  await panel.waitForFunction((n) => document.querySelectorAll('.step').length === n, count + 1);
  await panel.locator('.step').last().getByLabel('Шаг', { exact: true }).fill('Проверить письмо о заказе');
  await pause(300);

  const data = await sw.evaluate(async () => {
    const s = await chrome.storage.local.get(null);
    return s[`case:${s.currentId}`];
  });
  await writeFile(`${out}/case.json`, JSON.stringify(data, null, 2));
  const { toMarkdown, toPlaywright, toCsv } = await import('../extension/lib/export.js');
  const md = toMarkdown(data);
  await writeFile(`${out}/case.md`, md);
  await writeFile(`${out}/case.csv`, toCsv(data));

  // Повторное сохранение после правок не затирает первый файл
  await panel.selectOption('#format', 'playwright');
  await panel.click('#save');
  const spec = await waitFile(`${downloads}/Тест-кейсы/Покупка вход и корзина.spec (1).ts`);
  assert.equal(spec, toPlaywright(data));

  await panel.setViewportSize({ width: 380, height: 900 });
  await panel.screenshot({ path: `${out}/panel.png` });
  await panel.emulateMedia({ colorScheme: 'dark' });
  await panel.screenshot({ path: `${out}/panel-dark.png` });

  const raw = JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null)));
  for (const leak of ['super-secret', 'wrong', 'abc123', 'qa@example.com', '"IVAN"', 'package.json']) assert.ok(!raw.includes(leak), `в хранилище попал секрет: ${leak}`);

  const { stepText, checkText } = await import('../extension/lib/format.js');
  const actual = data.steps.map(stepText);
  const expected = JSON.parse(await readFile(`${root}tests/demo/expected.json`, 'utf8'));
  assert.deepEqual(actual, expected);
  const results = data.steps.flatMap((s) => s.expected.map(checkText)).join('\n');
  for (const t of ['Неверный пароль', 'Открылось окно «Ваша корзина»', 'Итого: 200 ₽', '«Магазин»', '/catalog', '«Справка»']) {
    assert.ok(results.includes(t), `нет ожидаемого результата: ${t}`);
  }
  assert.deepEqual(errors, []);

  code = await runSpec('recorded', spec.replace("'test-file.json'", `'${root}package.json'`), { TEST_PASSWORD: 'wrong', TEST_PASSWORD_2: 'super-secret-1' });
} catch (e) {
  console.error(e, errors, await sw.evaluate(async () => JSON.stringify(await chrome.storage.session.get('lastSave'))).catch(() => ''));
} finally {
  await ctx.close();
  server.close();
}
process.exit(code);
