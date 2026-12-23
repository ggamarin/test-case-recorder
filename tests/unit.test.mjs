import test from 'node:test';
import { pageOf, toSelenidePages, toSeleniumPages } from '../extension/lib/pages.js';
import { LEAK, KEEP, URLS, URLKEEP, MEN, WOMEN, SURNAMES } from './corpus.mjs';
import assert from 'node:assert/strict';
import { newCase, newStep, newCheck } from '../extension/lib/model.js';
import { stepText, keyLabel } from '../extension/lib/format.js';
import { scrubCase } from '../extension/lib/scrub.js';
import { toSelenium, toSelenide, javaClassName } from '../extension/lib/java.js';
import { zip } from '../extension/lib/zip.js';
import { buildFiles, plan } from '../extension/lib/save.js';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { toMarkdown, toCsv, toJson, toPlaywright, toText, toRtf } from '../extension/lib/export.js';

const M = globalThis.__tcMask;
const cleanUrl = (u) => M.url(u);
const target = (extra = {}) => ({ kind: 'button', name: 'ОК', field: '', locator: { by: 'role', role: 'button', name: 'ОК' }, css: '#ok', frame: [], ...extra });
const make = (steps, extra = {}) => ({ ...newCase(), ...extra, steps });

test('адрес: скрывает логин, пароль и секретные параметры', () => {
  assert.equal(cleanUrl('https://u:p@x.io/a?token=1&page=2'), 'https://x.io/a?token=***&page=2');
  assert.equal(cleanUrl('https://x.io/#access_token=abc&x=1'), 'https://x.io/#access_token=***&x=1');
  assert.equal(cleanUrl('https://x.io/#/users/5'), 'https://x.io/#/users/5');
  assert.equal(cleanUrl('https://x.io/?country_code=BG&code=77'), 'https://x.io/?country_code=BG&code=***');
});

test('текст шага: правка пользователя важнее автоматической', () => {
  const s = newStep({ action: 'click', target: target() });
  assert.equal(stepText(s), 'Нажать кнопку «ОК»');
  assert.equal(stepText({ ...s, text: 'Подтвердить' }), 'Подтвердить');
});

test('клавиши и склонение «раз»', () => {
  assert.equal(keyLabel('Control+KeyK'), 'Ctrl+K');
  const press = (count) => stepText(newStep({ action: 'press', value: 'ArrowDown', count, target: null }));
  assert.equal(press(1), 'Нажать ↓');
  assert.equal(press(3), 'Нажать ↓ 3 раза');
  assert.equal(press(5), 'Нажать ↓ 5 раз');
  assert.equal(press(12), 'Нажать ↓ 12 раз');
  assert.equal(press(22), 'Нажать ↓ 22 раза');
});

test('Markdown: текст страницы не ломает таблицу и не становится HTML', () => {
  const md = toMarkdown(make([newStep({ action: 'click', target: target({ name: 'a|b <img src=x>' }) })]));
  assert.ok(md.includes('a\\|b &lt;img src=x>'));
});

test('CSV: кавычки, разделитель, переносы и формулы', () => {
  const csv = toCsv(make([newStep({ text: '=1+1', expected: [newCheck({ text: 'a;"b"' }), newCheck({ text: 'c' })] })], { title: 'Т' }));
  assert.ok(csv.startsWith('\ufeffНазвание;'));
  assert.ok(csv.includes(`Т;;;1;'=1+1;"a;""b""\nc"`));
});

test('JSON: скрытое значение не попадает в файл', () => {
  const json = JSON.parse(toJson(make([newStep({ action: 'fill', value: 'x', secret: true, target: target() })])));
  assert.equal(json.steps[0].secret, true);
  assert.ok(!('value' in json.steps[0]));
});

test('Playwright: строки экранируются, кода из текста страницы не получается', () => {
  const evil = "'); process.exit(); //\n\\";
  const code = toPlaywright(make([
    newStep({ action: 'fill', value: evil, target: target({ name: evil, locator: { by: 'label', value: evil } }), text: evil }),
    newStep({ action: 'manual', expected: [newCheck({ kind: 'manual', text: evil })] }),
  ], { title: evil }));
  const js = code.replace(/^import.*$/m, '');
  const calls = [];
  const chain = new Proxy(() => {}, { get: (_, k) => (k === 'then' ? undefined : (...a) => { calls.push([k, ...a]); return chain; }) });
  const testFn = (name, body) => { calls.push(['test', name]); return body({ page: chain }); };
  testFn.step = (_, body) => body();
  const run = new Function('test', 'expect', 'process', `return (async () => {${js.replace("test('", "await test('")}})()`);
  return run(testFn, () => chain, { env: {}, exit: () => assert.fail('выполнился чужой код') })
    .then(() => assert.ok(calls.some((c) => c[0] === 'fill' && c[1] === evil)));
});

test('Java: имя класса из русского названия', () => {
  assert.equal(javaClassName({ title: 'Вход: верный пароль' }), 'VkhodVernyyParolTest');
  assert.equal(javaClassName({ title: '404 страница' }), 'Case404StranitsaTest');
  assert.equal(javaClassName({ title: '' }), 'RecordedTest');
});

test('Java: записи, сделанные до появления XPath, тоже экспортируются', () => {
  const c = make([newStep({ action: 'click', target: target({ css: 'form > button' }), expected: [newCheck({ kind: 'text', name: 'Да', value: 'Да', target: target() })] })]);
  assert.ok(toSelenium(c).includes('clickable(By.cssSelector("form > button")).click();'));
  assert.ok(toSelenide(c).includes('$("#ok").shouldHave(exactText("Да"));'));
});

test('Java: клик, открывающий системный выбор файла, не попадает в автотест', () => {
  const c = make([newStep({ action: 'click', target: target() }), newStep({ action: 'upload', values: ['a.png'], target: target({ css: '#file' }) })]);
  assert.ok(!toSelenide(c).includes('.click()'));
  assert.ok(toSelenide(c).includes('$("#file").uploadFile('));
});

test('личные данные в тексте находятся, обычные числа остаются', () => {
  const stub = (t) => M.scan(t, { style: 'stub' }).text;
  for (const [from, to] of [
    ['Письмо на ivan.p@mail.ru отправлено', 'Письмо на [email] отправлено'],
    ['Звоните 8 (912) 345-67-89', 'Звоните [телефон]'],
    ['Карта 4111 1111 1111 1111', 'Карта [номер карты]'],
    ['Петров Иван Сергеевич, паспорт 4509 123456', '[ФИО], паспорт [номер документа]'],
    ['Белов Пётр Ильич', '[ФИО]'], ['Клиент Мышкина', 'Клиент [фамилия]'], ['Клиент: Анна Кузнецова (VIP)', 'Клиент: [ФИО] (VIP)'], ['Петренко Олег', '[ФИО]'],
    ['Здравствуйте, Анна!', 'Здравствуйте, [ФИО]!'],
  ]) assert.equal(stub(from), to);
  for (const t of ['Итого: 12 000 ₽, заказ 1234567890', 'Добро пожаловать в магазин', '8 900 ₽ за 2025 год', 'Вера в себя', 'Город София', 'Роман «Мастер»', 'Личный кабинет', 'Клиент банка', '2025-12-22 14:30']) assert.equal(stub(t), t);
});

test('вид поля определяется по подписи, name и autocomplete', () => {
  const kind = (label, name = '', extra = {}, cfg) => M.fieldKind({ type: 'text', autocomplete: '', attrs: [name], labels: [label], ...extra }, cfg);
  assert.equal(kind('Ваше имя'), 'given');
  assert.equal(kind('Имя файла'), null);
  assert.equal(kind('Название товара', 'name'), null);
  assert.equal(kind('', 'userEmail'), 'email');
  assert.equal(kind('Код из СМС'), 'secret');
  assert.equal(kind('', '', { autocomplete: 'shipping family-name' }), 'family');
  assert.equal(kind('Номер договора'), null);
  assert.equal(kind('Номер договора *', '', {}, { hiddenFields: ['номер договора'] }), 'text');
});

test('автотест: личное значение берётся из переменной, скрытая часть текста не проверяется', () => {
  const t = target({ kind: 'field', type: 'email', field: 'email', css: '#email', locator: { by: 'css', value: '#email' } });
  const c = make([newStep({ action: 'fill', value: '[email]', mask: 'email', target: t, expected: [
    newCheck({ kind: 'message', name: 'Письмо на [email] ушло', value: 'x', visible: 'x', fragment: 'Письмо на', target: target({ css: '#msg', locator: { by: 'css', value: '#msg' } }) })] })]);
  assert.ok(toPlaywright(c).includes("fill(process.env.TEST_EMAIL ?? 'user@example.com')"));
  assert.ok(toPlaywright(c).includes("toContainText('Письмо на')"));
  assert.ok(toSelenide(c).includes('setValue(System.getenv().getOrDefault("TEST_EMAIL", "user@example.com"))'));
  assert.ok(toSelenide(c).includes('$("#msg").shouldHave(text("Письмо на"))'));
});

test('старые тест-кейсы обезличиваются целиком', () => {
  const c = make([
    newStep({ action: 'fill', value: 'Кузнецова', target: target({ kind: 'field', name: 'Фамилия', field: 'lastName' }),
      expected: [newCheck({ kind: 'text', name: 'Клиент Кузнецова', value: 'Клиент Кузнецова', target: target({ name: 'Кузнецова', locator: { by: 'text', value: 'Кузнецова' }, css: '#c' }) })] }),
    newStep({ action: 'goto', url: 'https://x.io/?email=a@b.ru', text: 'Открыть профиль a@b.ru' }),
    newStep({ action: 'fill', value: '4321', target: target({ name: 'Пин-код' }) }),
  ]);
  scrubCase(c, { style: 'fake' });
  const raw = JSON.stringify(c);
  for (const leak of ['Кузнецова', 'a@b.ru', '4321']) assert.ok(!raw.includes(leak), leak);
  assert.equal(c.steps[0].expected[0].target.locator.value, '#c');
  assert.equal(c.steps[2].secret, true);
});

test('TXT и RTF', () => {
  const c = make([newStep({ text: 'Шаг {1} \\ тест', expected: [newCheck({ text: 'А' }), newCheck({ text: 'Б' })] })], { title: 'Вход', priority: 'Высокий', preconditions: 'раз\nдва' });
  assert.equal(toText(c), ['Вход', '====', '', 'Приоритет: Высокий', '', 'Предусловия:', 'раз', 'два', '', 'Шаги:', '', '1. Шаг {1} \\ тест',
    '   Ожидаемый результат:', '   - А', '   - Б', ''].join('\r\n'));
  const rtf = toRtf(c);
  assert.ok(/^[\x00-\x7f]*$/.test(rtf));
  assert.ok(rtf.includes('\\{1\\} \\\\ '));
});

const withShot = () => {
  const c = newCase();
  c.title = 'Вход';
  const s = newStep({ action: 'goto', url: 'https://a.ru/', text: 'Открыть' });
  s.shot = { width: 100, height: 50, at: 1 };
  s.expected.push(newCheck({ kind: 'url', url: 'https://a.ru/', title: 'А', timing: { load: 1234, ttfb: 80, dom: 700 } }));
  c.steps.push(s);
  return [c, { [s.id]: { ...s.shot, bytes: new Uint8Array([0xff, 0xd8, 1]), path: 'Вход скриншоты/шаг-01.jpg' } }];
};

test('скриншоты и время загрузки попадают в форматы', () => {
  const [c, shots] = withShot();
  const time = 'Загрузка 1,23 с (первый байт 0,08 с, DOM 0,70 с)';
  assert.ok(toText(c, shots).includes(time) && toText(c, shots).includes('Скриншот: Вход скриншоты/шаг-01.jpg'));
  assert.ok(toMarkdown(c, shots).includes(time) && toMarkdown(c, shots).includes('![Шаг 1](<Вход скриншоты/шаг-01.jpg>)'));
  assert.match(toRtf(c, shots), /\\pict\\jpegblip\\picw100\\pich50.*\nffd801\}/);
  assert.ok(toCsv(c, shots).includes('1234;80;700;;Вход скриншоты/шаг-01.jpg'));
  assert.equal(JSON.parse(toJson(c, shots)).steps[0].screenshot, 'Вход скриншоты/шаг-01.jpg');
  assert.ok(!toText(c).includes('Скриншот') && !toMarkdown(c).includes('!['));
});

test('что сохраняется: архив только когда место спрашивает система', () => {
  const [c] = withShot();
  assert.deepEqual(plan(c, ['txt'], '', 'ask').files, ['Вход.zip']);
  assert.deepEqual(plan(c, ['rtf'], '', 'ask').files, ['Вход.rtf']);
  assert.deepEqual(plan(c, ['txt'], '', 'downloads').files, ['Вход.txt', 'папка со скриншотами']);
  delete c.steps[0].shot;
  assert.deepEqual(plan(c, ['txt'], '', 'ask').files, ['Вход.txt']);
});

test('ZIP открывается обычным распаковщиком, русские имена целы', () => {
  const file = `${mkdtempSync(`${tmpdir()}/tcr-`)}/a.zip`;
  writeFileSync(file, zip([{ name: 'Вход.txt', bytes: Buffer.from('привет') }, { name: 'папка/шаг-01.jpg', bytes: new Uint8Array(5000).fill(7) }]));
  const py = 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps([z.testzip(),z.namelist(),z.read("Вход.txt").decode()]))';
  assert.deepEqual(JSON.parse(execFileSync('python3', ['-c', py, file], { encoding: 'utf8' })), [null, ['Вход.txt', 'папка/шаг-01.jpg'], 'привет']);
});

test('личные данные находятся и в склеенном тексте соседних элементов', () => {
  const M = globalThis.__tcMask;
  const cfg = { maskStyle: 'stub', known: [{ value: 'Ли', kind: 'person' }] };
  for (const [text, secrets] of [
    ['КураторБелов Пётр Ильич', ['Белов', 'Пётр', 'Ильич']], ['ФИООрлова Мария ПетровнаУдалить', ['Орлова', 'Мария', 'Петровна']],
    ['Телефон+7 912 345-67-89', ['912', '89']], ['Телефон89123456789', ['8912']], ['ОрловаМария Петровна', ['Орлова', 'Мария']],
    ['Менеджер Мария Петровна Орлова', ['Мария', 'Орлова']], ['КлиентЛи', ['Ли']],
  ]) {
    const { text: safe, fragment } = M.scan(text, cfg);
    const covered = M.ranges(text, cfg).reduce((s, [a, b]) => s.slice(0, a) + '#'.repeat(b - a) + s.slice(b), text);
    for (const w of secrets) {
      assert.ok(!safe.replace(M.render('person', cfg), '').includes(w), `${text} -> ${safe}`);
      assert.ok(!covered.includes(w), `${text} -> ${covered}`);
      assert.ok(!fragment.includes(w), `${text}: ${fragment}`);
    }
  }
  for (const text of ['JavaScript и TypeScript', 'Размер10', 'Заказ №1234', 'Кнопка Отправить']) {
    assert.equal(M.scan(text, cfg).text, text);
    assert.deepEqual(M.ranges(text, cfg), []);
  }
});

const covered = (t, cfg) => globalThis.__tcMask.ranges(t, cfg).reduce((s, [a, b]) => s.slice(0, a) + '#'.repeat(b - a) + s.slice(b), t);

test('личные данные кириллицей и латиницей: в тексте, на скриншоте и в адресах', () => {
  const M = globalThis.__tcMask;
  const cfg = { style: 'stub' };
  const missed = [];
  for (const [text, secrets] of LEAK) for (const s of secrets) {
    const { text: safe, fragment } = M.scan(text, cfg);
    if (safe.includes(s) || fragment?.includes(s) || covered(text, cfg).includes(s)) missed.push(`${text} -> ${safe}`);
  }
  for (const [url, secrets] of URLS) if (secrets.some((s) => M.url(url, cfg).includes(s))) missed.push(`${url} -> ${M.url(url, cfg)}`);
  assert.deepEqual(missed, []);
  assert.deepEqual(KEEP.filter((t) => M.scan(t, cfg).text !== t), []);
  assert.deepEqual(URLKEEP.filter((t) => M.url(t, cfg) !== t), []);
});

test('ФИО в любом порядке, в дательном падеже и двух видах транслита', () => {
  const M = globalThis.__tcMask;
  const table = (extra) => ({ ...Object.fromEntries('а-a б-b в-v г-g д-d е-e ё-e ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-kh ц-ts ч-ch ш-sh щ-shch ъ- ы-y ь- э-e ю-yu я-ya'.split(' ').map((p) => p.split('-'))), ...extra });
  const tables = [table({}), table({ й: 'i', ю: 'iu', я: 'ia', х: 'h', ц: 'c', щ: 'sch', ё: 'yo' })];
  const latin = (w, t) => { const s = [...w.toLowerCase()].map((c) => t[c] ?? c).join(''); return s[0].toUpperCase() + s.slice(1); };
  const dative = (n) => n.replace(/й$/, 'ю').replace(/ь$/, 'ю').replace(/([^аяюеь])$/, '$1у').replace(/ия$/, 'ии').replace(/[ая]$/, 'е');
  const missed = [];
  const check = (text, words) => { const r = M.scan(text, { style: 'stub' }).text; if (words.some((w) => r.includes(w))) missed.push(`${text} -> ${r}`); };
  [MEN, WOMEN].forEach((names, female) => names.forEach((a, i) => SURNAMES.forEach((s, j) => {
    if ((i + j) % 4) return; // каждая четвёртая пара: все имена и все фамилии всё равно встретятся
    const b = s + (female ? 'а' : '');
    check(`Заказ оформил ${a} ${b}`, [a, b]);
    check(`${b} ${a}`.toUpperCase(), [a.toUpperCase(), b.toUpperCase()]);
    const [da, db] = [dative(a), s + (female ? 'ой' : 'у')];
    check(`Передать ${db} ${da}`, [da, db]);
    for (const t of tables) { const [x, y] = [latin(a, t), latin(b, t)]; check(`Order placed by ${x} ${y} today`, [x, y]); check(`${y} ${x}`, [x, y]); }
  })));
  assert.deepEqual(missed, []);
});

test('введённое имя находится в другом падеже и в другой азбуке, номер с любыми разделителями', () => {
  const M = globalThis.__tcMask;
  const cfg = { style: 'stub', known: [...M.toKnown('Жумабекова', 'family'), ...M.toKnown('Quillfeather', 'family'), ...M.toKnown('1985-03-15', 'birth'), ...M.toKnown('4509 123456', 'document'), ...M.toKnown('zeb.quirke@corp.example', 'email')] };
  for (const [text, secret] of [['Заявка Жумабековой принята', 'Жумабеков'], ['Request by Zhumabekova', 'Zhumabekova'], ['quillfeather', 'quill'], ['с 15 марта 1985', '1985'], ['on 3/15/1985', '1985'],
    ['док. 45-09-123-456', '456'], ['Hi zeb.quirke', 'quirke']]) assert.ok(!M.scan(text, cfg).text.includes(secret), `${text} -> ${M.scan(text, cfg).text}`);
});

test('подписи полей на русском, английском, украинском и болгарском', () => {
  const kind = (l) => globalThis.__tcMask.fieldKind({ attrs: [], labels: [l] });
  for (const [label, k] of [['Прізвище', 'family'], ['Familiya', 'family'], ['Парола', 'secret'], ['Рождена дата', 'birth'], ['Менеджер', 'person'], ['Код', 'secret'], ['fname', 'given'], ['Кодовое слово', 'secret'],
    ['Vorname', 'given'], ['Telegram', 'login'], ['Имейл', 'email'], ['Adres dostavki', 'address'], ['API key', 'secret'], ['Код товара', null], ['Тип клиента', null], ['Поиск', null], ['Название', null], ['Количество', null]]) assert.equal(kind(label), k, label);
});

test('страница не может подвесить поиск длинным текстом', () => {
  const M = globalThis.__tcMask;
  for (const part of ['a', '1', '1-', 'a.', 'Ab', '1 ', 'a@', '**** ', 'имя: ', 'паспорт ', 'ул. ', 'Иван Петров ', 'код ', 'password ', 'А. ', 'Иван\n']) {
    const start = performance.now();
    M.scan(part.repeat(20000 / part.length), { known: [{ value: 'Мышкина', kind: 'family' }] });
    assert.ok(performance.now() - start < 1500, `${JSON.stringify(part)}: ${Math.round(performance.now() - start)} мс`);
  }
});

const el = (name, css, extra) => ({ kind: 'button', type: 'button', name, context: '', field: '', locator: { by: 'css', value: css }, css, xpath: '', shadow: null, frame: [], ...extra });
const opened = (url, tab = 1) => newCheck({ kind: 'url', url, tab });
const caseOf = (...steps) => ({ ...newCase(), title: 'Вход', steps: steps.map((s) => newStep(s)) });
const byName = (files) => Object.fromEntries(files.map((f) => [f.name, f.text]));

test('Page Object: имена страниц из адресов', () => {
  for (const [url, name] of [['https://a.ru/', 'MainPage'], ['https://a.ru/index.html', 'MainPage'], ['https://a.ru/shop.html?x=1', 'ShopPage'], ['https://a.ru/users/42/edit', 'UsersEditPage'], ['https://a.ru/77', 'ItemPage'],
    ['https://a.ru/#/cart/items?x=1', 'CartItemsPage'], ['https://a.ru/%D0%BA%D0%BE%D1%80%D0%B7%D0%B8%D0%BD%D0%B0', 'KorzinaPage'], ['https://a.ru/loginPage', 'LoginPage'], ['https://a.ru/3d-models', 'Page3dModelsPage'], ['about:blank', 'BlankPage'], ['', 'StartPage']]) assert.equal(pageOf(url).name, name, url);
  assert.equal(pageOf('https://a.ru/users/1/edit').key, pageOf('https://a.ru/users/2/edit?tab=a').key);
  assert.notEqual(pageOf('https://a.ru/login').key, pageOf('https://b.ru/login').key);
});

test('Page Object: одна страница на адрес, одинаковые действия — один метод', () => {
  const save = el('Save', '#save');
  const files = byName(toSelenidePages(caseOf(
    { action: 'goto', url: 'https://a.ru/users/1', expected: [opened('https://a.ru/users/1')] }, { action: 'click', target: save },
    { action: 'goto', url: 'https://a.ru/users/2', expected: [opened('https://a.ru/users/2')] }, { action: 'click', target: save },
    { action: 'click', target: el('Save', '#other-1') },
    { action: 'goto', url: 'https://b.ru/Users', expected: [opened('https://b.ru/Users')] })));
  assert.deepEqual(Object.keys(files), ['VkhodTest.java', 'UsersPage.java', 'UsersPage2.java'], 'имена не совпадают и без учёта регистра');
  const page = files['UsersPage.java'];
  assert.equal(page.split('UsersPage clickSave()').length, 2);
  assert.ok(page.includes('UsersPage clickSave2()') && page.includes('saveButton2 = $("#other-1")'));
  assert.ok(page.includes('openPage(String url)') && page.includes('shouldBeOpened(String url)'));
  assert.ok(files['VkhodTest.java'].includes('usersPage.openPage("https://a.ru/users/2");'));
  assert.ok(!/\$\(|\$x\(/.test(files['VkhodTest.java']), 'в тесте нет локаторов');
});

test('Page Object: метод сам заходит во фрейм и выходит, даже если клавишу нажали вне поля', () => {
  const c = caseOf({ action: 'goto', url: 'https://a.ru/' }, { action: 'press', value: 'Escape', target: el('Окно', '#w', { kind: 'element', frame: ['#pay'] }) });
  for (const [build, enter, leave] of [[toSelenidePages, 'switchTo().frame($("#pay"));', 'switchTo().defaultContent();'], [toSeleniumPages, 'frameToBeAvailableAndSwitchToIt', 'driver.switchTo().defaultContent();']]) {
    const page = byName(build(c))['MainPage.java'];
    const body = page.slice(page.indexOf('pressEscape()'));
    assert.ok(body.indexOf(enter) > 0 && body.indexOf(enter) < body.indexOf('Keys.ESCAPE') && body.indexOf('Keys.ESCAPE') < body.indexOf(leave));
  }
});

test('Page Object: пароль, личные данные и токен адреса не передаются в @Step', () => {
  const field = (name, extra) => el(name, `[name=${name}]`, { kind: 'field', type: 'text', field: name, ...extra });
  const c = caseOf({ action: 'goto', url: 'https://a.ru/?token=***' }, { action: 'fill', value: '', secret: true, target: field('password') },
    { action: 'fill', value: 'user@example.com', mask: 'email', target: field('email') }, { action: 'fill', value: 'кофе', target: field('search') });
  for (const build of [toSelenidePages, toSeleniumPages]) {
    const page = byName(build(c, { allure: true }))['MainPage.java'];
    for (const m of ['openPage(', 'enterPassword(', 'enterEmail(']) assert.match(page, new RegExp(`(?<!@Step[^\\n]*\\n)    public MainPage ${m.slice(0, -1)}\\(String \\w+\\) \\{\\n        Allure\\.step\\("[^"{]*\\[скрыто\\][^"{]*", `), m);
    assert.ok(page.includes('@Step("Ввести «{value}» в поле «search»")'));
    assert.ok(!byName(build(c))['MainPage.java'].includes('llure'), 'без настройки Allure нет');
  }
});

test('Selenide: тест с вкладками закрывает за собой браузер', () => {
  const click = { action: 'click', target: el('Справка', '#help'), expected: [opened('https://a.ru/help', 2)] };
  const first = { action: 'goto', url: 'https://a.ru/' };
  for (const text of [toSelenide(caseOf(first, click)), toSelenidePages(caseOf(first, click))[0].text]) assert.ok(text.includes('closeWebDriver();') && text.includes('AfterEach;'));
  assert.ok(!toSelenide(caseOf(first)).includes('closeWebDriver'));
});

test('Page Object сохраняется папкой, а через системное окно архивом', async () => {
  const c = caseOf({ action: 'goto', url: 'https://a.ru/', expected: [opened('https://a.ru/')] });
  assert.deepEqual(plan(c, ['txt', 'selenidePages'], '', 'downloads').files, ['Вход.txt', 'папка «Vkhod Page Object»']);
  assert.deepEqual(plan(c, ['selenidePages'], '', 'ask').files, ['VkhodTest.zip']);
  const files = await buildFiles(c, ['txt', 'selenidePages'], '', 'downloads', {});
  assert.deepEqual(files.map((f) => f.name.replace(/ \d{4}-.*\//, '/')), ['Вход.txt', 'Vkhod Page Object/VkhodTest.java', 'Vkhod Page Object/MainPage.java']);
  assert.deepEqual(files.map((f) => !!f.extra), [false, false, true]);
  assert.equal((await buildFiles(c, ['txt', 'selenidePages'], '', 'ask', {})).length, 1);
});
