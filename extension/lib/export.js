import { stepText, checkText, timingText, caseTitle, secretNamer, personal } from './format.js';
import { toSelenium, toSelenide, javaClassName } from './java.js';
import { toSelenidePages, toSeleniumPages, joinFiles } from './pages.js';

// shots: { [id шага]: { bytes, width, height, path } }. Есть только при сохранении в файл.
const rows = (c, shots = {}) => c.steps.map((s, i) => ({
  n: i + 1,
  shot: shots[s.id],
  timings: s.expected.map((e) => e.timing).filter(Boolean),
  step: stepText(s).trim(),
  expected: s.expected.map((e) => checkText(e).trim()).filter(Boolean),
}));

// ---------- TXT ----------

export function toText(c, shots) {
  const title = caseTitle(c);
  const out = [title, '='.repeat(Math.min(title.length, 80)), ''];
  if (c.priority) out.push(`Приоритет: ${c.priority}`, '');
  if (c.preconditions.trim()) out.push('Предусловия:', ...c.preconditions.trim().split(/\r?\n/), '');
  out.push('Шаги:', '');
  for (const r of rows(c, shots)) {
    const pad = ' '.repeat(String(r.n).length + 2);
    const wrap = (s) => s.replace(/\r?\n/g, `\n${pad}`);
    out.push(`${r.n}. ${wrap(r.step)}`);
    if (r.expected.length === 1) out.push(`${pad}Ожидаемый результат: ${wrap(r.expected[0])}`);
    if (r.expected.length > 1) out.push(`${pad}Ожидаемый результат:`, ...r.expected.map((e) => `${pad}- ${wrap(e)}`));
    out.push(...r.timings.map((t) => `${pad}${timingText(t)}`));
    if (r.shot) out.push(`${pad}Скриншот: ${r.shot.path}`);
    out.push('');
  }
  return out.join('\n').trimEnd().replace(/\n/g, '\r\n') + '\r\n';
}

// ---------- RTF: открывается в Word, WordPad, LibreOffice и TextEdit ----------

export function toRtf(c, shots) {
  const esc = (s) => String(s).replace(/[\\{}]/g, '\\$&').replace(/\r?\n/g, '\\line ').replace(/\t/g, '\\tab ')
    .replace(/[^\x00-\x7f]/g, (ch) => `\\u${ch.charCodeAt(0) << 16 >> 16}?`);
  const columns = [600, 5400, 9638];
  const row = (cells, head = false, edges = columns) => {
    const border = ['t', 'l', 'b', 'r'].map((s) => `\\clbrdr${s}\\brdrs\\brdrw10`).join('');
    return `\\trowd\\trgaph100${head ? '\\trhdr' : ''}\\trkeep${edges.map((x) => `${border}\\cellx${x}`).join('')}\n` +
      cells.map((t) => `\\pard\\intbl\\sb60\\sa60${head ? '\\b' : ''} ${t}${head ? '\\b0' : ''}\\cell`).join('\n') + '\\row\n';
  };
  // Размеры в твипах: 1440 на дюйм
  const picture = ({ bytes, width, height }) => {
    const w = Math.min(9300, width * 15);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `{\\pict\\jpegblip\\picw${width}\\pich${height}\\picwgoal${w}\\pichgoal${Math.round(w * height / width)}\n${hex.replace(/.{128}/g, '$&\n')}}`;
  };
  const para = (text, style = '') => `\\pard\\sa160${style} ${text}\\par\n`;
  return '{\\rtf1\\ansi\\ansicpg1251\\uc1\\deff0{\\fonttbl{\\f0\\fswiss\\fcharset204 Arial;}}\n' +
    '\\paperw11906\\paperh16838\\margl1134\\margr1134\\margt1134\\margb1134\\f0\\fs22\n' +
    para(`{\\b\\fs32 ${esc(caseTitle(c))}}`) +
    (c.priority ? para(`{\\b ${esc('Приоритет:')}} ${esc(c.priority)}`) : '') +
    (c.preconditions.trim() ? para(`{\\b ${esc('Предусловия')}}\\line ${esc(c.preconditions.trim())}`) : '') +
    row(['№', 'Шаг', 'Ожидаемый результат'].map(esc), true) +
    rows(c, shots).map((r) => row([r.n, esc(r.step), [...r.expected, ...r.timings.map(timingText)].map(esc).join('\\line ')]) +
      (r.shot ? row([picture(r.shot)], false, [9638]) : '')).join('') +
    '\\pard\\par}\n';
}

// ---------- Markdown ----------

export function toMarkdown(c, shots) {
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/([|*`[\]])/g, '\\$1').replace(/\r?\n/g, '<br>');
  const out = [`# ${esc(caseTitle(c))}`, ''];
  if (c.priority) out.push(`**Приоритет:** ${c.priority}`, '');
  if (c.preconditions.trim()) out.push('**Предусловия**', '', ...c.preconditions.trim().split(/\r?\n/).map((l) => esc(l) + '  '), '');
  out.push('| № | Шаг | Ожидаемый результат |', '| --- | --- | --- |');
  const list = rows(c, shots);
  for (const r of list) out.push(`| ${r.n} | ${esc(r.step)} | ${[...r.expected, ...r.timings.map(timingText)].map(esc).join('<br>')} |`);
  if (list.some((r) => r.shot)) out.push('', '## Скриншоты');
  for (const r of list) if (r.shot) out.push('', `**Шаг ${r.n}.** ${esc(r.step)}`, '', `![Шаг ${r.n}](<${r.shot.path}>)`);
  return out.join('\n') + '\n';
}

// ---------- CSV: разделитель «;», чтобы Excel с русской локалью открывал без настройки ----------

export function toCsv(c, shots) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // текст со страницы не должен стать формулой
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const list = rows(c, shots);
  const timed = list.some((r) => r.timings.length);
  const shown = list.some((r) => r.shot);
  const table = [['Название', 'Приоритет', 'Предусловия', '№', 'Шаг', 'Ожидаемый результат',
    ...(timed ? ['Загрузка, мс', 'Первый байт, мс', 'DOM, мс', 'LCP, мс'] : []), ...(shown ? ['Скриншот'] : [])]];
  list.forEach((r, i) => table.push([
    ...(i ? ['', '', ''] : [caseTitle(c), c.priority, c.preconditions.trim()]), r.n, r.step, r.expected.join('\n'),
    ...(timed ? ['load', 'ttfb', 'dom', 'lcp'].map((k) => r.timings.at(-1)?.[k] ?? '') : []), ...(shown ? [r.shot?.path || ''] : []),
  ]));
  return '\ufeff' + table.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

// ---------- JSON ----------

export function toJson(c, shots = {}) {
  return JSON.stringify({
    title: caseTitle(c),
    priority: c.priority || null,
    preconditions: c.preconditions.trim() || null,
    createdAt: new Date(c.createdAt).toISOString(),
    steps: c.steps.map((s, i) => ({
      number: i + 1,
      text: stepText(s),
      action: s.action,
      url: s.url,
      value: s.secret ? undefined : s.value ?? s.values,
      secret: s.secret || undefined,
      masked: s.mask || undefined,
      locator: s.target?.locator,
      css: s.target?.css,
      frame: s.target?.frame.length ? s.target.frame : undefined,
      tab: s.tab,
      expected: s.expected.map((e) => ({ text: checkText(e), kind: e.kind, locator: e.target?.locator, url: e.url, timingMs: e.timing })),
      screenshot: shots[s.id]?.path,
    })),
  }, null, 2) + '\n';
}

// ---------- Playwright ----------

const str = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')
  .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}'`;

function locatorCode(page, target) {
  const frames = target.frame.map((f) => `.frameLocator(${str(f)})`).join('');
  const l = target.locator;
  const tail = {
    testid: () => (l.attr === 'data-testid' ? `getByTestId(${str(l.value)})` : `locator(${str(`[${l.attr}=${JSON.stringify(l.value)}]`)})`),
    role: () => (l.name ? `getByRole(${str(l.role)}, { name: ${str(l.name)}, exact: true })` : `getByRole(${str(l.role)})`),
    label: () => `getByLabel(${str(l.value)}, { exact: true })`,
    placeholder: () => `getByPlaceholder(${str(l.value)}, { exact: true })`,
    text: () => `getByText(${str(l.value)}, { exact: true })`,
    css: () => `locator(${str(l.value)})`,
  }[l.by]();
  return `${page}${frames}.${tail}`;
}

const pageVar = (tab) => (tab > 1 ? `page${tab}` : 'page');

function urlCode(url) {
  if (!url.includes('?') && !url.includes('***')) return str(url);
  const base = url.split(/\?|\*\*\*/)[0].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  return `/^${base}/`; // параметры запроса часто меняются, сверяем адрес без них
}

function actionCode(s, secretName) {
  const page = pageVar(s.tab);
  const el = s.target ? locatorCode(page, s.target) : null;
  switch (s.action) {
    case 'goto': case 'history': return [
      ...(s.url.includes('***') ? ['// TODO: секретный параметр в адресе скрыт при записи, подставьте его вместо ***'] : []),
      `await ${page}.goto(${str(s.url)});`,
    ];
    case 'reload': return [`await ${page}.reload();`];
    case 'click': {
      const mods = s.modifiers?.length ? `{ modifiers: [${s.modifiers.map(str).join(', ')}] }` : '';
      return [`await ${el}.click(${mods});`];
    }
    case 'dblclick': return [`await ${el}.dblclick();`];
    case 'rightclick': return [`await ${el}.click({ button: 'right' });`];
    case 'fill': return [`await ${el}.fill(${s.secret ? `process.env.${secretName} ?? ''` : valueCode(s)});`];
    case 'press': {
      const line = `await ${el ? `${el}.press(` : `${page}.keyboard.press(`}${str(s.value)});`;
      return Array(s.count || 1).fill(line);
    }
    case 'check': return [`await ${el}.check();`];
    case 'uncheck': return [`await ${el}.uncheck();`];
    case 'select': if (s.mask) return ['// TODO: значение списка скрыто при записи, выберите его здесь'];
      return [`await ${el}.selectOption([${s.values.map((v) => `{ label: ${str(v)} }`).join(', ')}]);`];
    case 'upload': return ['// TODO: укажите путь к файлам', `await ${el}.setInputFiles([${s.values.map(str).join(', ')}]);`];
    case 'drag': return [`await ${locatorCode(page, s.source)}.dragTo(${el});`];
    case 'pin': return ['// TODO: ввести код на экранной клавиатуре'];
    default: return ['// TODO: шаг добавлен вручную'];
  }
}

const valueCode = (item) => {
  if (!item.mask) return str(item.value);
  const p = personal(item);
  return `process.env.${p.name} ?? ${str(p.value)}`;
};

function checkCode(c) {
  const page = pageVar(c.tab);
  const el = c.target ? `expect(${locatorCode(page, c.target)})` : '';
  const byText = c.target && (c.target.locator.by === 'text' || c.target.locator.name);
  // Часть текста скрыта: сверяем только то, что осталось
  if (c.fragment != null) return c.fragment.length > 2 ? `await ${el}.toContainText(${str(c.fragment)});` : `await ${el}.toBeVisible();`;
  switch (c.kind) {
    case 'url': return `await expect(${page}).toHaveURL(${urlCode(c.url)});`;
    case 'message': return `await ${el}.toContainText(${str(c.value.replace(/…$/, ''))});`;
    case 'text': return byText ? `await ${el}.toBeVisible();` : `await ${el}.toHaveText(${str(c.value)});`;
    case 'value': return `await ${el}.toHaveValue(${valueCode(c)});`;
    case 'checked': return `await ${el}.toBeChecked();`;
    case 'unchecked': return `await ${el}.not.toBeChecked();`;
    case 'dialog': case 'visible': return `await ${el}.toBeVisible();`;
    default: return `// TODO: проверить: ${checkText(c).replace(/\s+/g, ' ')}`;
  }
}

export function toPlaywright(c) {
  const tabs = [...new Set(c.steps.map((s) => s.opensTab).filter(Boolean))];
  const { secrets, secretFor } = secretNamer();

  const body = [];
  c.steps.forEach((s, i) => {
    const lines = actionCode(s, s.secret ? secretFor(s) : '');
    if (s.opensTab) {
      const v = pageVar(s.opensTab);
      lines.unshift(`const opened = ${pageVar(s.tab)}.context().waitForEvent('page');`);
      lines.push(`${v} = await opened;`);
    }
    lines.push(...s.expected.map(checkCode));
    body.push(`  await test.step(${str(`${i + 1}. ${stepText(s).replace(/\s+/g, ' ')}`)}, async () => {`,
      ...lines.map((l) => `    ${l}`), '  });', '');
  });
  body.pop();

  return [
    `import { test, expect${tabs.length ? ', type Page' : ''} } from '@playwright/test';`, '',
    ...(secrets.length ? [`// Скрытые при записи значения передайте через переменные: ${secrets.join(', ')}`] : []),
    `test(${str(caseTitle(c))}, async ({ page }) => {`,
    ...tabs.map((t) => `  let ${pageVar(t)}!: Page;`),
    ...body,
    '});', '',
  ].join('\n');
}

// files вместо одного файла даёт несколько: [{ name, text }], первый из них главный. Они лягут в отдельную папку.
const pages = (label, files) => ({
  type: 'auto', label, ext: 'java', mime: 'text/x-java-source', fileName: javaClassName, files, build: (c, shots, options) => joinFiles(files(c, options)),
});

export const FORMATS = {
  txt: { type: 'case', label: 'TXT', ext: 'txt', mime: 'text/plain', build: toText },
  rtf: { type: 'case', label: 'RTF (Word)', ext: 'rtf', mime: 'application/rtf', embeds: true, build: toRtf },
  md: { type: 'case', label: 'Markdown', ext: 'md', mime: 'text/markdown', build: toMarkdown },
  csv: { type: 'case', label: 'CSV (Excel, TMS)', ext: 'csv', mime: 'text/csv', build: toCsv },
  json: { type: 'case', label: 'JSON', ext: 'json', mime: 'application/json', build: toJson },
  selenide: { type: 'auto', label: 'Selenide (Java)', ext: 'java', mime: 'text/x-java-source', build: toSelenide, fileName: javaClassName },
  selenium: { type: 'auto', label: 'Selenium (Java)', ext: 'java', mime: 'text/x-java-source', build: toSelenium, fileName: javaClassName },
  selenidePages: pages('Selenide + Page Object (Java)', toSelenidePages),
  seleniumPages: pages('Selenium + Page Object (Java)', toSeleniumPages),
  // С типом text/plain Chrome переименует .spec.ts в .spec.txt
  playwright: { type: 'auto', label: 'Playwright (TypeScript)', ext: 'spec.ts', mime: 'application/octet-stream', build: toPlaywright },
};
export const formatsOf = (type) => Object.entries(FORMATS).filter(([, f]) => f.type === type);
