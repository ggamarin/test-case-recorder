// Автотест по схеме Page Object: класс на каждый адрес и короткий тест, который их вызывает.
// Шаги разбирает тот же scenario(), что и для обычного автотеста. Здесь только другой диалект:
// он кладёт действие в метод страницы, а в тест возвращает вызов этого метода.
import { stepText, checkText, secretNamer } from './format.js';
import {
  KEYS, collector, compound, find, indent, javaClassName, latinWords, note, scenario,
  selenide, selenideParts, selenideTest, selenium, seleniumParts, seleniumTest, str, urlBase,
} from './java.js';

const camel = (words) => words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join('');
const upper = (s) => s[0].toUpperCase() + s.slice(1);
const lower = (s) => s[0].toLowerCase() + s.slice(1);

// Берёт свободное имя: button, button2, button3… Регистр не важен: в Windows файлы LoginPage и Loginpage совпадут
function free(name, taken) {
  let result = name;
  for (let i = 2; taken.has(result.toLowerCase()); i++) result = name + i;
  taken.add(result.toLowerCase());
  return result;
}

// ---------- Страницы ----------

// Номера, UUID, хеши и скрытые части адреса у одной и той же страницы разные
const isIdPart = (p) => /^\d+$/.test(p) || p.includes('***') || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(p) || /^(?=.*\d)[0-9a-f]{12,}$/i.test(p);

function decode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

export function pageOf(url) {
  let u;
  try { u = new URL(url); } catch { return { key: url, name: 'StartPage' }; }
  const route = /^#!?\//.test(u.hash) ? u.hash.replace(/^#!?/, '').split('?')[0] : '';
  const parts = `${u.pathname}${route}`.split('/').filter(Boolean).map(decode);
  const words = parts.filter((p) => !isIdPart(p)).map((p) => p.replace(/\.(html?|php|aspx?|jsp)$/i, '')).filter((p) => !/^index$/i.test(p))
    .slice(-3).flatMap((p) => latinWords(splitCamel(p))).slice(0, 5);
  let name = upper(camel(words) || (parts.some(isIdPart) ? 'item' : 'main')).slice(0, 40);
  if (/^\d/.test(name)) name = `Page${name}`;
  return {
    key: [u.origin === 'null' ? u.protocol : u.origin, ...parts.map((p) => (isIdPart(p) ? ':id' : p))].join('/'),
    name: `${name.replace(/(.)Page$/, '$1')}Page`,
  };
}

const splitCamel = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2');

// ---------- Имена элементов ----------

const SUFFIX = {
  button: 'Button', link: 'Link', field: 'Field', select: 'Select', combobox: 'Select', checkbox: 'Checkbox', switch: 'Checkbox', radio: 'Radio',
  file: 'File', tab: 'Tab', image: 'Image', dialog: 'Dialog', heading: 'Heading', option: 'Option', menuitem: 'MenuItem', summary: 'Summary',
};
const TAIL = new Set(['button', 'btn', 'link', 'field', 'input', 'select', 'checkbox', 'radio', 'tab', 'image', 'dialog', 'element']);
const EMPTY = new Set([...TAIL, 'text', 'value', 'name', 'id', 'item', 'root', 'container', 'wrapper', 'label', 'data', 'test']);

// Имя, которое дал разработчик: data-testid, id или name. Подходит, если это слова, а не набор символов
function givenWords(t) {
  for (const raw of [t.locator?.by === 'testid' && t.locator.value, t.field]) {
    if (!raw || !/^[a-z]+([-_. ]?[a-z]+)*$/i.test(raw) || raw.length < 3) continue;
    const words = latinWords(splitCamel(raw));
    if (words.length <= 5 && words.some((w) => !EMPTY.has(w))) return words;
  }
  return null;
}

function elementName(t) {
  const words = [...(givenWords(t) || latinWords(t.name || '').slice(0, 5))];
  while (words.length > 1 && TAIL.has(words.at(-1))) words.pop();
  // У вариантов одной группы общее имя, различает их значение; у кнопок в строках таблицы — сама строка
  const option = ['radio', 'checkbox'].includes(t.type) && /\[value="([^"]+)"\]/.exec(t.css || '');
  if (option) words.push(...latinWords(option[1]).slice(0, 3));
  if (t.context) words.push(...latinWords(t.context).slice(0, 3));
  const name = camel(words.length ? words : ['element']).slice(0, 50);
  return /^\d/.test(name) ? `n${name}` : name;
}

function keyName(combo) {
  const parts = combo.replace(/^\+$|\+\+$/, (m) => (m === '+' ? 'Plus' : '+Plus')).split('+');
  return parts.map((k) => ({ Control: 'Ctrl', Meta: 'Cmd' }[k] || (KEYS[k] || /^F\d+$/.test(k) || k === 'Plus' ? k : /^(Key|Digit).$/.test(k) ? k.at(-1).toUpperCase() : /^[a-z0-9]$/i.test(k) ? k.toUpperCase() : 'Symbol'))).join('');
}

// ---------- Класс страницы ----------

function createPage(name, dialect) {
  const { used, use } = collector();
  const fields = new Map(); // локатор → { name, code }
  const names = new Set();
  const methods = [];
  const methodNames = new Set();
  const ref = (f, code, t) => {
    const key = JSON.stringify(f);
    if (!fields.has(key)) {
      const main = JSON.stringify(find(t)) === key;
      fields.set(key, { name: free(elementName(t) + (main ? SUFFIX[t.kind] || 'Element' : 'Label'), names), code });
      use('element');
    }
    return fields.get(key).name;
  };
  const d = dialect(use, ref);
  return {
    className: name, varName: lower(name), used, fields, methods,
    d: { ...d, ...compound(d, use) },
    // Одинаковые действия — один метод. Если имя занято другим действием, добавляется номер
    method(wanted, params, body, title, masked) {
      const same = JSON.stringify([wanted, params, body]);
      let m = methods.find((x) => x.same === same);
      if (!m) methods.push(m = { same, name: free(wanted, methodNames), params, body, title, masked: false });
      m.masked ||= masked;
      return m.name;
    },
  };
}

// Диалект для scenario(): собирает страницы и возвращает строки теста
function pageDialect(c, dialect, testUse, fileType) {
  const own = dialect(testUse);
  const pages = new Map();
  const taken = new Set();
  const at = {}; // вкладка → ключ страницы
  let tab = 1;
  let item = null; // шаг или проверка, которые сейчас разбираем

  // Адрес уходит в параметр, если у страницы их несколько или часть адреса скрыта
  const opened = new Map();
  const shown = new Map();
  const add = (map, key, url) => map.set(key, (map.get(key) || new Set()).add(url));
  const mode = (url) => `${pageOf(url).key} ${!!urlBase(url)}`;
  for (const s of c.steps) {
    if (['goto', 'history'].includes(s.action)) add(opened, pageOf(s.url).key, s.url);
    for (const e of s.expected) if (e.kind === 'url') add(shown, mode(e.url), urlBase(e.url) || e.url);
  }

  function go(url) {
    const { key, name } = pageOf(url);
    if (!pages.has(key)) pages.set(key, createPage(free(name, taken), dialect));
    at[tab] = key;
    return pages.get(key);
  }
  const current = () => (at[tab] ? pages.get(at[tab]) : go('')); // запись началась не с открытия страницы

  function call(page, t, name, args, build) {
    const { d } = page;
    const lines = [build(d)].flat();
    const frame = (t || item?.target)?.frame || []; // клавишу могли нажать во фрейме и вне поля
    const body = frame.length ? [...frame.map(d.frame), ...lines, d.top()] : lines;
    const masked = !!(item?.secret || item?.mask || (item?.action && item.url?.includes('***'))); // вместо *** подставят настоящий токен
    const method = page.method(name, args.map(([type, param]) => [type, param]), body, title(item, args), masked);
    return `${page.varName}.${method}(${args.flatMap(([, , value]) => value).join(', ')});`;
  }
  const act = (t, name, args, build) => call(current(), t, name, args, build);
  const N = (t) => upper(elementName(t));
  const element = (t) => elementName(t) + (SUFFIX[t.kind] || '');

  return {
    pages,
    ownFrames: true, // метод страницы сам заходит во фрейм и возвращается
    about: (x) => { item = x; if (x.tab && x.action !== 'manual') tab = x.tab; },
    tab: own.tab, opened: own.opened, file: own.file,

    open(url) {
      const page = go(url);
      const param = opened.get(pageOf(url).key)?.size > 1 || url.includes('***');
      return param ? call(page, null, 'openPage', [['String', 'url', str(url)]], (d) => d.open(url, 'url')) : call(page, null, 'openPage', [], (d) => d.open(url));
    },
    url(url) {
      const page = go(url);
      const key = pageOf(url).key;
      const name = urlBase(url) && shown.has(`${key} false`) ? 'shouldBeOpenedWithParams' : 'shouldBeOpened';
      return shown.get(mode(url))?.size > 1
        ? call(page, null, name, [['String', 'url', str(urlBase(url) || url)]], (d) => d.url(url, 'url')) : call(page, null, name, [], (d) => d.url(url));
    },
    refresh: () => act(null, 'refreshPage', [], (d) => d.refresh()),
    click: (t) => act(t, `click${N(t)}`, [], (d) => d.click(t)),
    modClick: (t, mods) => act(t, `click${N(t)}With${keyName(mods.join('+'))}`, [], (d) => d.modClick(t, mods)),
    dblclick: (t) => act(t, `doubleClick${N(t)}`, [], (d) => d.dblclick(t)),
    rightclick: (t) => act(t, `rightClick${N(t)}`, [], (d) => d.rightclick(t)),
    fill: (t, value) => act(t, `enter${N(t)}`, [['String', 'value', value]], (d) => d.fill(t, 'value')),
    setValue: (t, value) => act(t, `enter${N(t)}`, [['String', 'value', value]], (d) => d.setValue(t, 'value')),
    press: (t, keys, combo) => act(t, `press${keyName(combo)}${t ? `In${N(t)}` : ''}`, [], (d) => d.press(t, keys)),
    toggle: (t, on) => act(t, `${on ? (t.type === 'radio' ? 'choose' : 'check') : 'uncheck'}${N(t)}`, [], (d) => d.toggle(t, on)),
    select: (t, value) => act(t, `select${N(t)}`, [['String', 'value', value]], (d) => d.select(t, 'value')),
    selectMany: (t, values) => [act(t, `select${N(t)}`, [['String...', 'values', values]],
      (d) => d.selectMany(t, ['for (String value : values) {', '    select.selectByVisibleText(value);', '}']))],
    upload: (t, files) => act(t, `upload${N(t)}`, [[`${fileType}...`, 'files', files]],
      (d) => { if (fileType === 'File') current().used.add('File'); return d.upload(t, [fileType === 'File' ? 'files' : 'String.join("\\n", files)']); }),
    drag: (from, t) => act(t, `drag${N(from)}To${N(t)}`, [], (d) => d.drag(from, t)),
    hasText: (t, text) => act(t, `${element(t)}ShouldHaveText`, [['String', 'text', text]], (d) => d.hasText(t, 'text')),
    containsText: (t, text) => act(t, `${element(t)}ShouldContainText`, [['String', 'text', text]], (d) => d.containsText(t, 'text')),
    value: (t, value) => act(t, `${element(t)}ShouldHaveValue`, [['String', 'value', value]], (d) => d.value(t, 'value')),
    checked: (t, on) => act(t, `${element(t)}Should${on ? '' : 'Not'}BeChecked`, [], (d) => d.checked(t, on)),
    visible: (t) => act(t, `${element(t)}ShouldBeVisible`, [], (d) => d.visible(t)),
  };
}

// Название шага для Allure: тот же текст, что в тест-кейсе, но вместо значений параметры метода
function title(x, args) {
  if (!x) return '';
  const p = args[0] && `{${args[0][1]}}`;
  const one = { ...x, text: null, tab: 1, count: 1 };
  if (!x.action) return checkText({ ...one, ...(p && (x.kind === 'url' ? { url: p } : { name: p })) });
  return stepText({ ...one, ...(p && { value: p, values: [p], url: p, secret: false, draft: false }) });
}

// ---------- Сборка файлов ----------

// @Step кладёт параметры метода в отчёт открытым текстом, даже с @Param(mode = MASKED): значение прячется только на экране.
// Поэтому пароли и личные данные оборачиваем в Allure.step(), он о параметрах не знает.
const isHidden = (m) => m.masked && m.params.length > 0;

function methodCode(page, m, allure) {
  const params = m.params.map(([type, name]) => `${type} ${name}`).join(', ');
  const wrap = allure && isHidden(m);
  const body = wrap ? [`Allure.step(${str(m.title.replace(/«?\{\w+\}»?/, '[скрыто]'))}, () -> {`, ...indent(m.body, 4), '});'] : m.body;
  return ['', ...(allure && !wrap ? [`@Step(${str(m.title)})`] : []), `public ${page.className} ${m.name}(${params}) {`, ...indent(body, 4), '    return this;', '}'];
}

const allureImports = (page, allure) => (allure ? [
  ...(page.methods.some(isHidden) ? ['import io.qameta.allure.Allure;'] : []),
  ...(page.methods.every(isHidden) ? [] : ['import io.qameta.allure.Step;']),
] : []);

function buildPage(page, key, kind, allure) {
  const { className, used } = page;
  const methods = page.methods.flatMap((m) => methodCode(page, m, allure));
  const type = kind === 'selenide' ? 'SelenideElement' : 'By';
  const fields = [...page.fields.values()].map((f) => `private final ${type} ${f.name} = ${f.code};`);
  const lines = [...fields, ...methods];
  const head = key.includes('/') ? [note(`Страница ${key}`)] : [];
  if (kind === 'selenide') {
    const { imports, std, statics } = selenideParts(lines, used);
    const groups = [[...imports, ...allureImports(page, allure)].sort(), std, statics].filter((g) => g.length);
    return [...groups.flatMap((g) => [...g, '']), ...head, `public class ${className} {`,
      ...(fields.length ? ['', ...indent(fields, 4)] : []), ...indent(methods, 4), '}', ''].join('\n');
  }
  const { imports, std, helpers, waits } = seleniumParts(lines, used);
  const groups = [[...allureImports(page, allure), ...imports], std].filter((g) => g.length);
  return [...groups.flatMap((g) => [...g, '']), ...head, `public class ${className} {`, '',
    '    private final WebDriver driver;', ...(waits ? ['    private final WebDriverWait wait;'] : []),
    ...(fields.length ? ['', ...indent(fields, 4)] : []), '',
    `    public ${className}(WebDriver driver) {`, '        this.driver = driver;',
    ...(waits ? ['        this.wait = new WebDriverWait(driver, Duration.ofSeconds(10));'] : []), '    }',
    ...indent(methods, 4), ...indent(helpers, 4), '}', ''].join('\n');
}

function build(c, kind, allure) {
  const { used, use } = collector();
  const { secrets, secretFor } = secretNamer();
  const d = pageDialect(c, kind === 'selenide' ? selenide : selenium, use, kind === 'selenide' ? 'File' : 'String');
  const steps = scenario(c, d, use, secretFor);
  const list = [...d.pages].filter(([, p]) => p.methods.length);
  const declare = list.map(([, p]) => `${p.className} ${p.varName} = new ${p.className}(${kind === 'selenide' ? '' : 'driver'});`);
  const lines = [...declare, ...(declare.length ? [''] : []), ...steps];
  const test = kind === 'selenide' ? selenideTest(c, lines, used, secrets) : seleniumTest(c, lines, used, secrets, used.has('newTab'));
  return [
    { name: `${javaClassName(c)}.java`, text: test },
    ...list.map(([key, p]) => ({ name: `${p.className}.java`, text: buildPage(p, key, kind, allure) })),
  ];
}

// Первым идёт тест, за ним страницы
export const toSelenidePages = (c, { allure = false } = {}) => build(c, 'selenide', allure);
export const toSeleniumPages = (c, { allure = false } = {}) => build(c, 'selenium', allure);

// Для буфера обмена: все файлы подряд
export const joinFiles = (files) => files.map((f) => `// ===== ${f.name} =====\n${f.text}`).join('\n');
