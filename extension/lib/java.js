// Автотесты на Java: Selenium WebDriver и Selenide, оба под JUnit 5.
import { stepText, checkText, caseTitle, secretNamer, personal } from './format.js';

export const str = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;
// Обратный слэш удваиваем: компилятор Java разбирает \uXXXX даже в комментариях
export const note = (s) => `// ${String(s).replace(/\s+/g, ' ').trim().replace(/\\/g, '\\\\')}`;
// input[name="x"] → input[name='x'], чтобы не экранировать кавычки в Java
const css = (s) => str(s.replace(/="([^"'\\]*)"\]/g, "='$1']"));

const TRANSLIT = Object.fromEntries('а-a б-b в-v г-g д-d е-e ё-e ж-zh з-z и-i й-y к-k л-l м-m н-n о-o п-p р-r с-s т-t у-u ф-f х-kh ц-ts ч-ch ш-sh щ-sch ъ- ы-y ь- э-e ю-yu я-ya'
  .split(' ').map((p) => p.split('-')));
// Слова латиницей: из них складываются имена классов, полей и методов
export const latinWords = (s) => s.toLowerCase().replace(/[а-яё]/g, (l) => TRANSLIT[l]).match(/[a-z0-9]+/g) || [];

export function javaClassName(c) {
  const d = c.createdAt && new Date(c.createdAt);
  const stamp = d ? `recorded ${[d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join('')}` : 'recorded';
  const words = latinWords(c.title.trim() || stamp);
  const name = (words.length ? words : ['recorded']).map((w) => w[0].toUpperCase() + w.slice(1)).join('').slice(0, 60);
  return `${/^\d/.test(name) ? 'Case' : ''}${name.replace(/Test$/, '')}Test`;
}

// ---------- Локаторы ----------

const ANCHOR = /^(#\S+|[\w-]*(\[[\w-]+="(?:[^"\\]|\\.)*"\])+)$/;

// Порядок: data-testid, id или name, роль без имени, XPath по тексту, CSS-путь
export function find(t) {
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

export const KEYS = {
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
// Диалект превращает действие в строки кода. Значения приходят готовыми выражениями Java.
// ref даёт локатору имя: Page Object подставляет вместо него поле класса, обычный тест оставляет сам локатор.

const inline = (f, code) => code;
export const urlBase = (url) => (/\?|\*\*\*/.test(url) ? url.split(/\?|\*\*\*/)[0] : null);
const visibleText = (c) => (c.visible || c.name || '').replace(/…$/, '').trim();
// Проверять текст у элемента, найденного по этому же тексту, незачем
const foundByText = (c) => find(c.target).by === 'xpath' && /normalize-space\(\)=/.test(find(c.target).value);

export function selenium(use, ref = inline) {
  const code = (f) => {
    if (f.by === 'shadow') { use('shadow'); return `shadow(${[f.css, ...f.hosts].map(css).join(', ')})`; }
    return f.by === 'xpath' ? `By.xpath(${str(f.value)})` : `By.cssSelector(${css(f.value)})`;
  };
  const by = (t, f = find(t)) => ref(f, code(f), t);
  const ready = (t) => { use('clickable'); return `clickable(${by(t)})`; };
  const present = (t) => { use('conditions'); return `wait.until(ExpectedConditions.presenceOfElementLocated(${by(t)}))`; };
  const until = (code) => { use('conditions'); return `wait.until(ExpectedConditions.${code});`; };
  const act = (code) => { use('Actions'); return `new Actions(driver).${code}.perform();`; };
  return {
    ready, act,
    open: (url, value = str(url)) => `driver.get(${value});`,
    refresh: () => 'driver.navigate().refresh();',
    top: () => 'driver.switchTo().defaultContent();',
    frame: (f) => until(`frameToBeAvailableAndSwitchToIt(By.cssSelector(${css(f)}))`),
    tab: (n) => `driver.switchTo().window(tabs.get(${n - 1}));`,
    opened: () => { use('newTab'); return 'rememberNewTab();'; },
    click: (t) => `${ready(t)}.click();`,
    dblclick: (t) => act(`doubleClick(${ready(t)})`),
    rightclick: (t) => act(`contextClick(${ready(t)})`),
    fill: (t, value) => { use('type'); return `type(${by(t)}, ${value});`; },
    setValue: (t, value) => [`((JavascriptExecutor) driver).executeScript(`, ...SET_VALUE_JS.map((l) => `    ${l}`), `    ${present(t)}, ${value});`],
    press: (t, keys) => { if (keys.includes('Keys.')) use('Keys'); return `${t ? ready(t) : 'driver.switchTo().activeElement()'}.sendKeys(${keys});`; },
    toggle: (t, on) => {
      use('toggle');
      return `setChecked(${by(t)}, ${by(t, labelOf(t) || find(t))}, ${on});`;
    },
    select: (t, value) => `new Select(${ready(t)}).selectByVisibleText(${value});`,
    file: (name) => { use('file'); return `file(${str(name)})`; },
    upload: (t, files) => `${present(t)}.sendKeys(${files.join(' + "\\n" + ')});`,
    url: (url, value = str(urlBase(url) || url)) => until(`${urlBase(url) ? 'urlContains' : 'urlToBe'}(${value})`),
    hasText: (t, text) => until(`textToBe(${by(t)}, ${text})`),
    containsText: (t, text) => until(`textToBePresentInElementLocated(${by(t)}, ${text})`),
    value: (t, value) => until(`domPropertyToBe(${present(t)}, "value", ${value})`),
    checked: (t, on) => until(`elementSelectionStateToBe(${by(t)}, ${on})`),
    visible: (t) => until(`visibilityOfElementLocated(${by(t)})`),
  };
}

export function selenide(use, ref = inline) {
  const code = (f) => {
    if (f.by === 'shadow') { use('shadowCss'); return `$(shadowCss(${[f.css, ...f.hosts].map(css).join(', ')}))`; }
    return f.by === 'xpath' ? `$x(${str(f.value)})` : `$(${css(f.value)})`;
  };
  const el = (t, f = find(t)) => ref(f, code(f), t);
  const ready = (t) => el(t);
  const should = (t, how, condition, arg = '') => { use(`condition:${condition}`); return `${ready(t)}.${how}(${condition}${arg});`; };
  return {
    ready,
    act: (code) => `actions().${code}.perform();`,
    open: (url, value = str(url)) => `open(${value});`,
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
    press: (t, keys) => { if (keys.includes('Keys.')) use('Keys'); return `${t ? ready(t) : 'switchTo().activeElement()'}.sendKeys(${keys});`; },
    toggle: (t, on) => {
      const label = labelOf(t);
      return label ? `if (${on ? '!' : ''}${ready(t)}.isSelected()) ${el(t, label)}.click();` : `${ready(t)}.setSelected(${on});`;
    },
    select: (t, value) => `${ready(t)}.selectOption(${value});`,
    file: (name) => { use('File'); return `new File(${str(`src/test/resources/${name}`)})`; },
    upload: (t, files) => `${ready(t)}.uploadFile(${files.join(', ')});`,
    url: (url, value = str(urlBase(url) || url)) => `webdriver().shouldHave(${urlBase(url) ? 'urlStartingWith' : 'url'}(${value}));`,
    hasText: (t, text) => should(t, 'shouldHave', 'exactText', `(${text})`),
    containsText: (t, text) => should(t, 'shouldHave', 'text', `(${text})`),
    value: (t, value) => should(t, 'shouldHave', 'exactValue', `(${value})`),
    checked: (t, on) => should(t, on ? 'shouldBe' : 'shouldNotBe', 'selected'),
    visible: (t) => should(t, 'shouldBe', 'visible'),
  };
}

// Действия, которые одинаково собираются из простых
export const compound = (d, use) => ({
  modClick: (t, modifiers) => {
    use('Keys');
    const hold = (m) => modifiers.map((k) => `.${m}(Keys.${KEYS[k]})`).join('');
    return d.act(`${hold('keyDown').slice(1)}.click(${d.ready(t)})${hold('keyUp')}`);
  },
  drag: (from, t) => d.act(`dragAndDrop(${d.ready(from)}, ${d.ready(t)})`),
  // calls: строки, которые выбирают значения
  selectMany: (t, calls) => { use('Select'); return [`Select select = new Select(${d.ready(t)});`, 'select.deselectAll();', ...calls]; },
});

function plain(dialect, use) {
  const d = dialect(use);
  const more = compound(d, use);
  return {
    ...d, ...more,
    selectMany: (t, values) => ['{', ...indent(more.selectMany(t, values.map((v) => `select.selectByVisibleText(${v});`)), 4), '}'],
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
      return [s.modifiers?.length ? d.modClick(t, s.modifiers) : d.click(t)];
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
      return Array(s.count || 1).fill(d.press(t?.kind === 'field' ? t : null, keys, s.value));
    }
    case 'check': case 'uncheck': return [d.toggle(t, s.action === 'check')];
    case 'select':
      if (s.mask) return ['// TODO: значение списка скрыто при записи, выберите его здесь'];
      if (t.type !== 'select-multiple') return s.values.map((v) => d.select(t, str(v)));
      return d.selectMany(t, s.values.map(str));
    case 'upload':
      if (!s.values.length) return ['// TODO: убрать выбранный файл'];
      return ['// TODO: положите файл в src/test/resources', d.upload(t, s.values.map(d.file))];
    case 'drag': return [d.drag(s.source, t)];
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
  if (c.fragment != null) return c.fragment.length > 2 ? d.containsText(t, str(c.fragment)) : d.visible(t);
  switch (c.kind) {
    case 'url': return d.url(c.url);
    case 'message': return d.containsText(t, str(visibleText(c)));
    case 'text': return foundByText(c) ? d.visible(t) : d.hasText(t, str(visibleText(c)));
    case 'value': return d.value(t, valueCode(c));
    case 'checked': return d.checked(t, true);
    case 'unchecked': return d.checked(t, false);
    case 'dialog': case 'visible': return d.visible(t);
    default: return note(`TODO: проверить: ${checkText(c)}`);
  }
}

export function scenario(c, d, use, secretFor) {
  const out = [];
  let at = { tab: 1, frame: '[]' };
  // Переключает вкладку и фрейм, только если они сменились
  const enter = (lines, tab, frame = []) => {
    const key = JSON.stringify(frame);
    if (tab !== at.tab) { lines.push(d.tab(tab)); at = { tab, frame: '[]' }; }
    if (d.ownFrames || key === at.frame) return;
    lines.push(d.top(), ...frame.map(d.frame));
    at.frame = key;
  };

  c.steps.forEach((s, i) => {
    const lines = [];
    d.about?.(s);
    if (s.action !== 'manual') enter(lines, s.tab, s.target?.frame);
    lines.push(...actionCode(d, s, c.steps[i + 1], use, secretFor));
    if (s.opensTab && d.opened()) lines.push(d.opened());
    for (const e of s.expected) {
      d.about?.(e);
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

export const indent = (lines, n) => lines.map((l) => (l ? ' '.repeat(n) + l : l));
export const secretNote = (secrets) => (secrets.length ? [`// Скрытые при записи значения передайте через переменные окружения: ${secrets.join(', ')}`] : []);

export const SECRET_HELPER = `
private static String secret(String name) {
    return Objects.requireNonNull(System.getenv(name), "Задайте переменную окружения " + name);
}`;

export function collector() {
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

const importLines = (l) => l.filter(([, on = true]) => on).map(([n]) => `import ${n};`);
const codeOnly = (lines) => lines.filter((l) => !l.trim().startsWith('//')).join('\n');

// Импорты и вспомогательные методы, которые нужны этому коду
export function seleniumParts(lines, used, { test, tabs } = {}) {
  const use = (name) => used.add(name);
  if (used.has('type')) use('clickable');
  if (used.has('toggle')) { use('clickable'); use('conditions'); }
  const text = codeOnly(lines);
  const has = (re) => re.test(text);
  const waits = test ? !!test.waits : used.has('conditions') || used.has('clickable');
  const imports = importLines([
    ['org.junit.jupiter.api.AfterEach', !!test], ['org.junit.jupiter.api.BeforeEach', !!test], ['org.junit.jupiter.api.DisplayName', !!test], ['org.junit.jupiter.api.Test', !!test],
    ['org.openqa.selenium.By', has(/\bBy\.|shadow\(/)],
    ['org.openqa.selenium.JavascriptExecutor', has(/\(JavascriptExecutor\)/)],
    ['org.openqa.selenium.Keys', used.has('Keys')],
    ['org.openqa.selenium.SearchContext', used.has('shadow')],
    ['org.openqa.selenium.WebDriver'],
    ['org.openqa.selenium.WebElement', used.has('clickable') || used.has('shadow')],
    ['org.openqa.selenium.chrome.ChromeDriver', !!test],
    ['org.openqa.selenium.interactions.Actions', used.has('Actions')],
    ['org.openqa.selenium.support.ui.ExpectedConditions', used.has('conditions') || used.has('clickable')],
    ['org.openqa.selenium.support.ui.Select', has(/\bnew Select\(/)],
    ['org.openqa.selenium.support.ui.WebDriverWait', waits],
  ]);
  const std = importLines([
    ['java.nio.file.Path', used.has('file')], ['java.time.Duration', waits], ['java.util.ArrayList', !!tabs],
    ['java.util.List', !!tabs || used.has('shadow')], ['java.util.Objects', used.has('secret')],
  ]);
  const helpers = Object.entries(SELENIUM_HELPERS).filter(([k]) => used.has(k)).flatMap(([, code]) => code.split('\n'));
  return { imports, std, helpers, waits };
}

export function seleniumTest(c, steps, used, secrets, waits = true) {
  const tabs = used.has('newTab') || codeOnly(steps).includes('tabs.get(');
  const { imports, std, helpers } = seleniumParts(steps, used, { test: { waits }, tabs });
  return [
    ...imports, '', ...(std.length ? [...std, ''] : []),
    ...secretNote(secrets),
    `class ${javaClassName(c)} {`, '',
    '    private WebDriver driver;',
    ...(waits ? ['    private WebDriverWait wait;'] : []),
    ...(tabs ? ['    private final List<String> tabs = new ArrayList<>();'] : []), '',
    '    @BeforeEach', '    void openBrowser() {',
    '        driver = new ChromeDriver();',
    ...(waits ? ['        wait = new WebDriverWait(driver, Duration.ofSeconds(10));'] : []),
    ...(tabs ? ['        tabs.add(driver.getWindowHandle());'] : []),
    '    }', '',
    '    @AfterEach', '    void closeBrowser() {', '        if (driver != null) driver.quit();', '    }', '',
    '    @Test', `    @DisplayName(${str(caseTitle(c))})`, '    void scenario() {',
    ...indent(steps, 8), '    }',
    ...indent(helpers, 4), '}', '',
  ].join('\n');
}

export function toSelenium(c) {
  const { used, use } = collector();
  const { secrets, secretFor } = secretNamer();
  const steps = scenario(c, plain(selenium, use), use, secretFor);
  return seleniumTest(c, steps, used, secrets);
}

// ---------- Selenide ----------

export function selenideParts(lines, used, { test, tabs } = {}) {
  const text = codeOnly(lines);
  const imports = [
    ...(used.has('Keys') ? ['org.openqa.selenium.Keys'] : []),
    ...(used.has('Select') ? ['org.openqa.selenium.support.ui.Select'] : []),
    ...(used.has('element') ? ['com.codeborne.selenide.SelenideElement'] : []),
    ...(tabs ? ['org.junit.jupiter.api.AfterEach'] : []),
    ...(test ? ['org.junit.jupiter.api.DisplayName', 'org.junit.jupiter.api.Test'] : []),
  ].sort();
  const std = [...(used.has('File') ? ['java.io.File'] : []), ...(used.has('secret') ? ['java.util.Objects'] : [])];
  const statics = [
    ...[...used].filter((u) => u.startsWith('condition:')).map((u) => `com.codeborne.selenide.Condition.${u.slice(10)}`).sort(),
    ...(used.has('shadowCss') ? ['com.codeborne.selenide.Selectors.shadowCss'] : []),
    ...(/(?<![\w.])(\$x?|open|refresh|actions|switchTo|webdriver|executeJavaScript)\(/.test(text) ? ['com.codeborne.selenide.Selenide.*'] : []),
    ...(/shouldHave\(url\(/.test(text) ? ['com.codeborne.selenide.WebDriverConditions.url'] : []),
    ...(/shouldHave\(urlStartingWith\(/.test(text) ? ['com.codeborne.selenide.WebDriverConditions.urlStartingWith'] : []),
  ];
  return { imports: imports.map((i) => `import ${i};`), std: std.map((i) => `import ${i};`), statics: statics.map((i) => `import static ${i};`) };
}

export function selenideTest(c, steps, used, secrets) {
  // Браузер у Selenide общий для всех тестов: лишняя вкладка сбила бы их нумерацию в следующем
  const tabs = /switchTo\(\)\.window\(/.test(codeOnly(steps));
  const { imports, std, statics } = selenideParts(steps, used, { test: true, tabs });
  return [
    ...imports, '',
    ...(std.length ? [...std, ''] : []),
    ...(statics.length ? [...statics, ''] : []),
    ...secretNote(secrets),
    `class ${javaClassName(c)} {`, '',
    ...(tabs ? ['    @AfterEach', '    void closeBrowser() {', '        closeWebDriver();', '    }', ''] : []),
    '    @Test', `    @DisplayName(${str(caseTitle(c))})`, '    void scenario() {',
    ...indent(steps, 8), '    }',
    ...(used.has('secret') ? indent(SECRET_HELPER.split('\n'), 4) : []), '}', '',
  ].join('\n');
}

export function toSelenide(c) {
  const { used, use } = collector();
  const { secrets, secretFor } = secretNamer();
  const steps = scenario(c, plain(selenide, use), use, secretFor);
  return selenideTest(c, steps, used, secrets);
}
