// Автотесты на Java: Selenium WebDriver и Selenide, оба под JUnit 5.
import { stepText, checkText, caseTitle, secretNamer, personal } from './format.js';

const str = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;
// Обратный слэш удваиваем: компилятор Java разбирает \uXXXX даже в комментариях
const note = (s) => `// ${String(s).replace(/\s+/g, ' ').trim().replace(/\\/g, '\\\\')}`;
// input[name="x"] → input[name='x'], чтобы не экранировать кавычки в Java
const css = (s) => str(s.replace(/="([^"'\\]*)"\]/g, "='$1']"));

const TRANSLIT = Object.fromEntries('а-a б-b в-v г-g д-d е-e ё-e ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-kh ц-ts ч-ch ш-sh щ-sch ъ- ы-y ь- э-e ю-yu я-ya'
  .split(' ').map((p) => p.split('-')));

export function javaClassName(c) {
  const d = c.createdAt && new Date(c.createdAt);
  const stamp = d ? `recorded ${[d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join('')}` : 'recorded';
  const words = (c.title.trim() || stamp).toLowerCase().replace(/[а-яё]/g, (l) => TRANSLIT[l]).match(/[a-z0-9]+/g) || ['recorded'];
  const name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('').slice(0, 60);
  return `${/^\d/.test(name) ? 'Case' : ''}${name.replace(/Test$/, '')}Test`;
}

// ---------- Локаторы ----------

const ANCHOR = /^(#\S+|[\w-]*(\[[\w-]+="(?:[^"\\]|\\.)*"\])+)$/;

// Порядок: data-testid, id или name, роль без имени, XPath по тексту, CSS-путь
function find(t) {
  const l = t.locator;
  if (t.shadow) return { by: 'shadow', ...t.shadow };
  if (l.by === 'testid') return { by: 'css', value: `[${l.attr}=${JSON.stringify(l.value)}]` };
  if (ANCHOR.test(t.css)) return { by: 'css', value: t.css };
  if (l.by === 'role' && !l.name) return { by: 'css', value: `[role="${l.role}"]${l.role === 'dialog' ? ', dialog' : ''}` };
  if (t.xpath) return { by: 'xpath', value: t.xpath };
  return { by: 'css', value: t.css };
}

// Нарисованный чекбокс: состояние читаем у input, а кликаем по label
const labelOf = (t) => (['checkbox', 'radio'].includes(t.type) && !t.shadow && t.locator.by === 'css' && t.locator.value !== t.css
  ? { by: 'css', value: t.locator.value } : null);

// Дату, время, цвет и ползунок клавиатурой надёжно не ввести
const NOT_TYPED = ['date', 'time', 'month', 'week', 'datetime-local', 'range', 'color'];
const SET_VALUE_JS = [
  '"const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, \'value\').set;"',
  '+ "set.call(arguments[0], arguments[1]);"',
  '+ "for (const type of [\'input\', \'change\']) arguments[0].dispatchEvent(new Event(type, { bubbles: true }));",',
];

// ---------- Клавиши ----------

const KEYS = {
  Enter: 'ENTER', Escape: 'ESCAPE', Space: 'SPACE', Backspace: 'BACK_SPACE', Delete: 'DELETE', Insert: 'INSERT', Tab: 'TAB',
  Home: 'HOME', End: 'END', PageUp: 'PAGE_UP', PageDown: 'PAGE_DOWN',
  ArrowUp: 'ARROW_UP', ArrowDown: 'ARROW_DOWN', ArrowLeft: 'ARROW_LEFT', ArrowRight: 'ARROW_RIGHT',
  Control: 'CONTROL', Meta: 'META', Alt: 'ALT', Shift: 'SHIFT',
};

function keysCode(combo) {
  const parts = combo === '+' ? ['+'] : combo.replace(/\+\+$/, '+Plus').split('+');
  const codes = parts.map((k) => {
    if (KEYS[k]) return `Keys.${KEYS[k]}`;
    if (/^F([1-9]|1[0-2])$/.test(k)) return `Keys.${k}`;
    if (/^(Key|Digit).$/.test(k)) return str(k.at(-1).toLowerCase());
    if (k === 'Plus') return str('+');
    return [...k].length === 1 ? str(k) : null;
  });
  if (codes.includes(null)) return null;
  return codes.length > 1 ? `Keys.chord(${codes.join(', ')})` : codes[0];
}

// ---------- Диалекты ----------

const urlBase = (url) => (/\?|\*\*\*/.test(url) ? url.split(/\?|\*\*\*/)[0] : null);
const visibleText = (c) => (c.visible || c.name || '').replace(/…$/, '').trim();
// Проверять текст у элемента, найденного по этому же тексту, незачем
const foundByText = (c) => find(c.target).by === 'xpath' && /normalize-space\(\)=/.test(find(c.target).value);

function selenium(use) {
  const by = (f) => {
    if (f.by === 'shadow') { use('shadow'); return `shadow(${[f.css, ...f.hosts].map(css).join(', ')})`; }
    return f.by === 'xpath' ? `By.xpath(${str(f.value)})` : `By.cssSelector(${css(f.value)})`;
  };
  const ready = (t) => { use('clickable'); return `clickable(${by(find(t))})`; };
  const present = (t) => { use('conditions'); return `wait.until(ExpectedConditions.presenceOfElementLocated(${by(find(t))}))`; };
  const until = (code) => { use('conditions'); return `wait.until(ExpectedConditions.${code});`; };
  const act = (code) => { use('Actions'); return `new Actions(driver).${code}.perform();`; };
  return {
    ready, act,
    open: (url) => `driver.get(${str(url)});`,
    refresh: () => 'driver.navigate().refresh();',
    top: () => 'driver.switchTo().defaultContent();',
    frame: (f) => until(`frameToBeAvailableAndSwitchToIt(By.cssSelector(${css(f)}))`),
    tab: (n) => `driver.switchTo().window(tabs.get(${n - 1}));`,
    opened: () => { use('newTab'); return 'rememberNewTab();'; },
    click: (t) => `${ready(t)}.click();`,
    dblclick: (t) => act(`doubleClick(${ready(t)})`),
    rightclick: (t) => act(`contextClick(${ready(t)})`),
    fill: (t, value) => { use('type'); return `type(${by(find(t))}, ${value});`; },
    setValue: (t, value) => [`((JavascriptExecutor) driver).executeScript(`, ...SET_VALUE_JS.map((l) => `    ${l}`), `    ${present(t)}, ${value});`],
    press: (t, keys) => `${t ? ready(t) : 'driver.switchTo().activeElement()'}.sendKeys(${keys});`,
    toggle: (t, on) => {
      const click = labelOf(t);
      use('toggle');
      return `setChecked(${by(find(t))}, ${by(click || find(t))}, ${on});`;
    },
    select: (t, value) => `new Select(${ready(t)}).selectByVisibleText(${str(value)});`,
    upload: (t, names) => { use('file'); return `${present(t)}.sendKeys(${names.map((n) => `file(${str(n)})`).join(' + "\\n" + ')});`; },
    url: (url) => (urlBase(url) ? until(`urlContains(${str(urlBase(url))})`) : until(`urlToBe(${str(url)})`)),
    hasText: (t, text) => until(`textToBe(${by(find(t))}, ${str(text)})`),
    containsText: (t, text) => until(`textToBePresentInElementLocated(${by(find(t))}, ${str(text)})`),
    value: (t, value) => until(`domPropertyToBe(${present(t)}, "value", ${value})`),
    checked: (t, on) => until(`elementSelectionStateToBe(${by(find(t))}, ${on})`),
    visible: (t) => until(`visibilityOfElementLocated(${by(find(t))})`),
  };
}

function selenide(use) {
  const el = (f) => {
    use('$');
    if (f.by === 'shadow') { use('shadowCss'); return `$(shadowCss(${[f.css, ...f.hosts].map(css).join(', ')}))`; }
    return f.by === 'xpath' ? `$x(${str(f.value)})` : `$(${css(f.value)})`;
  };
  const ready = (t) => el(find(t));
  const should = (t, how, condition, arg = '') => { use(`condition:${condition}`); return `${ready(t)}.${how}(${condition}${arg});`; };
  return {
    ready,
    act: (code) => `actions().${code}.perform();`,
    open: (url) => `open(${str(url)});`,
    refresh: () => 'refresh();',
    top: () => 'switchTo().defaultContent();',
    frame: (f) => `switchTo().frame($(${css(f)}));`,
    tab: (n) => `switchTo().window(${n - 1});`,
    opened: () => null,
    click: (t) => `${ready(t)}.click();`,
    dblclick: (t) => `${ready(t)}.doubleClick();`,
    rightclick: (t) => `${ready(t)}.contextClick();`,
    fill: (t, value) => `${ready(t)}.setValue(${value});`,
    setValue: (t, value) => ['executeJavaScript(', ...SET_VALUE_JS.map((l) => `    ${l}`), `    ${ready(t)}, ${value});`],
    press: (t, keys) => `${t ? ready(t) : 'switchTo().activeElement()'}.sendKeys(${keys});`,
    toggle: (t, on) => {
      const label = labelOf(t);
      return label ? `if (${on ? '!' : ''}${ready(t)}.isSelected()) ${el(label)}.click();` : `${ready(t)}.setSelected(${on});`;
    },
    select: (t, value) => `${ready(t)}.selectOption(${str(value)});`,
    upload: (t, names) => { use('File'); return `${ready(t)}.uploadFile(${names.map((n) => `new File(${str(`src/test/resources/${n}`)})`).join(', ')});`; },
    url: (url) => { use('url'); return `webdriver().shouldHave(${urlBase(url) ? `urlStartingWith(${str(urlBase(url))})` : `url(${str(url)})`});`; },
    hasText: (t, text) => should(t, 'shouldHave', 'exactText', `(${str(text)})`),
    containsText: (t, text) => should(t, 'shouldHave', 'text', `(${str(text)})`),
    value: (t, value) => should(t, 'shouldHave', 'exactValue', `(${value})`),
    checked: (t, on) => should(t, on ? 'shouldBe' : 'shouldNotBe', 'selected'),
    visible: (t) => should(t, 'shouldBe', 'visible'),
  };
}

// ---------- Шаги ----------

function actionCode(d, s, next, use, secretFor) {
  const t = s.target;
  switch (s.action) {
    case 'goto': case 'history': return [
      ...(s.url.includes('***') ? ['// TODO: секретный параметр в адресе скрыт при записи, подставьте его вместо ***'] : []),
      d.open(s.url),
    ];
    case 'reload': return [d.refresh()];
    case 'click': {
      if (next?.action === 'upload') return ['// Клик открывает системное окно выбора файла. В автотесте файл передаём полю напрямую.'];
      if (!s.modifiers?.length) return [d.click(t)];
      use('Keys');
      const hold = (m) => s.modifiers.map((k) => `.${m}(Keys.${KEYS[k]})`).join('');
      return [d.act(`${hold('keyDown').slice(1)}.click(${d.ready(t)})${hold('keyUp')}`)];
    }
    case 'dblclick': return [d.dblclick(t)];
    case 'rightclick': return [d.rightclick(t)];
    case 'fill': {
      if (s.secret) use('secret');
      const value = s.secret ? `secret(${str(secretFor(s))})` : valueCode(s);
      return [d[NOT_TYPED.includes(t.type) ? 'setValue' : 'fill'](t, value)].flat();
    }
    case 'press': {
      const keys = keysCode(s.value);
      if (!keys) return [`// TODO: нажать ${s.value.replace(/\\/g, '\\\\')}`];
      if (keys.includes('Keys.')) use('Keys');
      return Array(s.count || 1).fill(d.press(t?.kind === 'field' ? t : null, keys));
    }
    case 'check': case 'uncheck': return [d.toggle(t, s.action === 'check')];
    case 'select':
      if (s.mask) return ['// TODO: значение списка скрыто при записи, выберите его здесь'];
      if (t.type !== 'select-multiple') return s.values.map((v) => d.select(t, v));
      use('Select');
      return ['{', `    Select select = new Select(${d.ready(t)});`, '    select.deselectAll();',
        ...s.values.map((v) => `    select.selectByVisibleText(${str(v)});`), '}'];
    case 'upload':
      if (!s.values.length) return ['// TODO: убрать выбранный файл'];
      return ['// TODO: положите файл в src/test/resources', d.upload(t, s.values)];
    case 'drag': return [d.act(`dragAndDrop(${d.ready(s.source)}, ${d.ready(t)})`)];
    case 'pin': return ['// TODO: ввести код на экранной клавиатуре'];
    default: return ['// TODO: шаг добавлен вручную'];
  }
}

const valueCode = (item) => {
  if (!item.mask) return str(item.value);
  const p = personal(item);
  return `System.getenv().getOrDefault(${str(p.name)}, ${str(p.value)})`;
};

function checkCode(d, c) {
  const t = c.target;
  // Часть текста скрыта: сверяем только то, что осталось
  if (c.fragment != null) return c.fragment.length > 2 ? d.containsText(t, c.fragment) : d.visible(t);
  switch (c.kind) {
    case 'url': return d.url(c.url);
    case 'message': return d.containsText(t, visibleText(c));
    case 'text': return foundByText(c) ? d.visible(t) : d.hasText(t, visibleText(c));
    case 'value': return d.value(t, valueCode(c));
    case 'checked': return d.checked(t, true);
    case 'unchecked': return d.checked(t, false);
    case 'dialog': case 'visible': return d.visible(t);
    default: return note(`TODO: проверить: ${checkText(c)}`);
  }
}

function scenario(c, d, use, secretFor) {
  const out = [];
  let at = { tab: 1, frame: '[]' };
  // Переключает вкладку и фрейм, только если они сменились
  const enter = (lines, tab, frame = []) => {
    const key = JSON.stringify(frame);
    if (tab !== at.tab) { lines.push(d.tab(tab)); at = { tab, frame: '[]' }; }
    if (key === at.frame) return;
    lines.push(d.top(), ...frame.map(d.frame));
    at.frame = key;
  };

  c.steps.forEach((s, i) => {
    const lines = [];
    if (s.action !== 'manual') enter(lines, s.tab, s.target?.frame);
    lines.push(...actionCode(d, s, c.steps[i + 1], use, secretFor));
    if (s.opensTab && d.opened()) lines.push(d.opened());
    for (const e of s.expected) {
      if (e.kind === 'url') {
        if (e.tab !== at.tab) enter(lines, e.tab);
        lines.push(checkCode(d, e));
        if (at.frame !== '[]') at.frame = null; // страница сменилась, прежнего фрейма уже нет
      } else {
        if (e.target) enter(lines, e.tab, e.target.frame);
        lines.push(checkCode(d, e));
      }
    }
    out.push(note(`${i + 1}. ${stepText(s)}`), ...lines, '');
  });
  out.pop();
  return out;
}

const indent = (lines, n) => lines.map((l) => (l ? ' '.repeat(n) + l : l));
const secretNote = (secrets) => (secrets.length ? [`// Скрытые при записи значения передайте через переменные окружения: ${secrets.join(', ')}`] : []);

const SECRET_HELPER = `
private static String secret(String name) {
    return Objects.requireNonNull(System.getenv(name), "Задайте переменную окружения " + name);
}`;

function collector() {
  const used = new Set();
  return { used, use: (name) => used.add(name) };
}

// ---------- Selenium ----------

const SELENIUM_HELPERS = {
  clickable: `
private WebElement clickable(By by) {
    return wait.until(ExpectedConditions.elementToBeClickable(by));
}`,
  type: `
private void type(By by, String text) {
    WebElement field = clickable(by);
    field.clear();
    field.sendKeys(text);
}`,
  toggle: `
/** Состояние читаем у input, а кликаем по видимому элементу: у нарисованных чекбоксов это label. */
private void setChecked(By input, By toClick, boolean on) {
    if (wait.until(ExpectedConditions.presenceOfElementLocated(input)).isSelected() != on) {
        clickable(toClick).click();
    }
}`,
  newTab: `
private void rememberNewTab() {
    wait.until(d -> !tabs.containsAll(d.getWindowHandles()));
    driver.getWindowHandles().stream().filter(handle -> !tabs.contains(handle)).forEach(tabs::add);
}`,
  file: `
private static String file(String name) {
    return Path.of("src/test/resources", name).toAbsolutePath().toString();
}`,
  shadow: `
/** Ищет элемент внутри открытого Shadow DOM: селектор элемента, затем хосты от внешнего к внутреннему. */
private static By shadow(String css, String... hosts) {
    return new By() {
        @Override
        public List<WebElement> findElements(SearchContext context) {
            SearchContext root = context;
            for (String host : hosts) {
                root = root.findElement(By.cssSelector(host)).getShadowRoot();
            }
            return root.findElements(By.cssSelector(css));
        }

        @Override
        public String toString() {
            return "shadow: " + String.join(" >> ", hosts) + " >> " + css;
        }
    };
}`,
  secret: SECRET_HELPER,
};

export function toSelenium(c) {
  const { used, use } = collector();
  const { secrets, secretFor } = secretNamer();
  const steps = scenario(c, selenium(use), use, secretFor);
  if (used.has('type')) use('clickable');
  if (used.has('toggle')) { use('clickable'); use('conditions'); }
  const text = steps.filter((l) => !l.trim().startsWith('//')).join('\n');
  const tabs = used.has('newTab') || text.includes('tabs.get(');
  const has = (re) => re.test(text);

  const imports = [
    ['org.junit.jupiter.api.AfterEach'], ['org.junit.jupiter.api.BeforeEach'], ['org.junit.jupiter.api.DisplayName'], ['org.junit.jupiter.api.Test'],
    ['org.openqa.selenium.By', has(/\bBy\.|shadow\(/)],
    ['org.openqa.selenium.JavascriptExecutor', has(/\(JavascriptExecutor\)/)],
    ['org.openqa.selenium.Keys', used.has('Keys')],
    ['org.openqa.selenium.SearchContext', used.has('shadow')],
    ['org.openqa.selenium.WebDriver'],
    ['org.openqa.selenium.WebElement', used.has('clickable') || used.has('shadow')],
    ['org.openqa.selenium.chrome.ChromeDriver'],
    ['org.openqa.selenium.interactions.Actions', used.has('Actions')],
    ['org.openqa.selenium.support.ui.ExpectedConditions', used.has('conditions') || used.has('clickable')],
    ['org.openqa.selenium.support.ui.Select', has(/\bnew Select\(/)],
    ['org.openqa.selenium.support.ui.WebDriverWait'],
  ];
  const std = [
    ['java.nio.file.Path', used.has('file')], ['java.time.Duration'], ['java.util.ArrayList', tabs],
    ['java.util.List', tabs || used.has('shadow')], ['java.util.Objects', used.has('secret')],
  ];
  const render = (l) => l.filter(([, on = true]) => on).map(([n]) => `import ${n};`);
  const helpers = Object.entries(SELENIUM_HELPERS).filter(([k]) => used.has(k)).flatMap(([, code]) => code.split('\n'));

  return [
    ...render(imports), '', ...render(std), '',
    ...secretNote(secrets),
    `class ${javaClassName(c)} {`, '',
    '    private WebDriver driver;',
    '    private WebDriverWait wait;',
    ...(tabs ? ['    private final List<String> tabs = new ArrayList<>();'] : []), '',
    '    @BeforeEach', '    void openBrowser() {',
    '        driver = new ChromeDriver();',
    '        wait = new WebDriverWait(driver, Duration.ofSeconds(10));',
    ...(tabs ? ['        tabs.add(driver.getWindowHandle());'] : []),
    '    }', '',
    '    @AfterEach', '    void closeBrowser() {', '        if (driver != null) driver.quit();', '    }', '',
    '    @Test', `    @DisplayName(${str(caseTitle(c))})`, '    void scenario() {',
    ...indent(steps, 8), '    }',
    ...indent(helpers, 4), '}', '',
  ].join('\n');
}

// ---------- Selenide ----------

export function toSelenide(c) {
  const { used, use } = collector();
  const { secrets, secretFor } = secretNamer();
  const steps = scenario(c, selenide(use), use, secretFor);
  const text = steps.filter((l) => !l.trim().startsWith('//')).join('\n');

  const imports = [
    ...(used.has('Keys') ? ['org.openqa.selenium.Keys'] : []),
    ...(used.has('Select') ? ['org.openqa.selenium.support.ui.Select'] : []),
    'org.junit.jupiter.api.DisplayName', 'org.junit.jupiter.api.Test',
  ].sort();
  const std = [...(used.has('File') ? ['java.io.File'] : []), ...(used.has('secret') ? ['java.util.Objects'] : [])];
  const statics = [
    ...[...used].filter((u) => u.startsWith('condition:')).map((u) => `com.codeborne.selenide.Condition.${u.slice(10)}`).sort(),
    ...(used.has('shadowCss') ? ['com.codeborne.selenide.Selectors.shadowCss'] : []),
    'com.codeborne.selenide.Selenide.*',
    ...(/shouldHave\(url\(/.test(text) ? ['com.codeborne.selenide.WebDriverConditions.url'] : []),
    ...(/shouldHave\(urlStartingWith\(/.test(text) ? ['com.codeborne.selenide.WebDriverConditions.urlStartingWith'] : []),
  ];

  return [
    ...imports.map((i) => `import ${i};`), '',
    ...(std.length ? [...std.map((i) => `import ${i};`), ''] : []),
    ...statics.map((i) => `import static ${i};`), '',
    ...secretNote(secrets),
    `class ${javaClassName(c)} {`, '',
    '    @Test', `    @DisplayName(${str(caseTitle(c))})`, '    void scenario() {',
    ...indent(steps, 8), '    }',
    ...(used.has('secret') ? indent(SECRET_HELPER.split('\n'), 4) : []), '}', '',
  ].join('\n');
}
