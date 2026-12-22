// Превращает записанные шаги в человеческий текст.
import './mask.js';

const cut = (s, n = 200) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isStub = (s) => /^\[[^\][]+\]$/.test(s);
const q = (s) => (isStub(oneLine(s)) ? oneLine(s) : `«${cut(oneLine(s))}»`);

const CLICK = {
  button: 'Нажать кнопку', summary: 'Раскрыть блок', link: 'Перейти по ссылке', tab: 'Перейти на вкладку',
  menuitem: 'Выбрать пункт меню', menuitemcheckbox: 'Выбрать пункт меню', menuitemradio: 'Выбрать пункт меню',
  option: 'Выбрать вариант', treeitem: 'Выбрать пункт', checkbox: 'Нажать чекбокс', radio: 'Выбрать вариант',
  switch: 'Нажать переключатель', field: 'Кликнуть в поле', combobox: 'Открыть список', image: 'Нажать на картинку',
};
const NOUN = {
  button: 'кнопка', link: 'ссылка', tab: 'вкладка', field: 'поле', select: 'список', image: 'картинка',
  heading: 'заголовок', checkbox: 'чекбокс', radio: 'вариант', dialog: 'окно',
};

const nameOf = (t) => {
  const name = t?.name ? q(t.name) : t?.css ? `[${t.css}]` : '';
  return t?.context ? `${name} в строке ${q(t.context)}` : name;
};

export const keyLabel = (combo) => combo.split('+').map((k) => ({
  Control: 'Ctrl', Meta: 'Cmd', Escape: 'Esc', Space: 'Пробел',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
}[k] || k.replace(/^(Key|Digit)(?=.$)/, ''))).join('+');

function autoStepText(s) {
  const t = s.target;
  const name = nameOf(t);
  switch (s.action) {
    case 'goto': return `Открыть страницу ${s.url}`;
    case 'reload': return 'Обновить страницу';
    case 'history': return `Вернуться на страницу ${s.url} кнопкой браузера`;
    case 'click': {
      const mods = s.modifiers?.length ? ` с зажатой ${keyLabel(s.modifiers.join('+'))}` : '';
      return `${CLICK[t.kind] || 'Кликнуть по элементу'} ${name}${mods}`;
    }
    case 'dblclick': return `Дважды кликнуть по элементу ${name}`;
    case 'rightclick': return `Кликнуть правой кнопкой мыши по элементу ${name}`;
    case 'fill':
      if (s.draft && !s.value && !s.secret) return `Ввод в поле ${name}…`;
      if (s.secret) return `Ввести значение в поле ${name} (в записи скрыто)`;
      return s.value ? `Ввести ${q(s.value)} в поле ${name}` : `Очистить поле ${name}`;
    case 'press': {
      const times = s.count > 1 ? ` ${s.count} ${s.count % 10 > 1 && s.count % 10 < 5 && (s.count < 10 || s.count > 20) ? 'раза' : 'раз'}` : '';
      return `Нажать ${keyLabel(s.value)}${times}${t?.kind === 'field' ? ` в поле ${name}` : ''}`;
    }
    case 'pin': return 'Ввести код на экранной клавиатуре (в записи скрыто)';
    case 'check': return t.kind === 'radio' ? `Выбрать вариант ${name}` : `Отметить чекбокс ${name}`;
    case 'uncheck': return `Снять отметку с чекбокса ${name}`;
    case 'select': return s.values.length ? `Выбрать ${s.values.map(q).join(', ')} в списке ${name}` : `Снять выбор в списке ${name}`;
    case 'upload': return s.values.length ? `Загрузить ${s.values.map(q).join(', ')} в поле ${name}` : `Убрать файл из поля ${name}`;
    case 'drag': return `Перетащить ${nameOf(s.source)} на ${name}`;
    default: return '';
  }
}

export function stepText(step) {
  if (step.text != null) return step.text;
  const text = autoStepText(step);
  return step.tab > 1 && text ? `${text} (вкладка браузера ${step.tab})` : text;
}

function autoCheckText(c) {
  const what = `${NOUN[c.target?.kind] || 'элемент'} ${nameOf(c.target)}`;
  switch (c.kind) {
    case 'url': {
      const where = c.title ? `${q(c.title)} (${c.url})` : c.url;
      return c.tab > 1 ? `Во вкладке браузера ${c.tab} открылась страница ${where}` : `Открылась страница ${where}`;
    }
    case 'message': return `Появилось сообщение ${q(c.name)}`;
    case 'dialog': return `Открылось окно ${q(c.name)}`;
    case 'text': return `Отображается текст ${q(c.name)}`;
    case 'value': return c.name ? `В поле ${nameOf(c.target)} значение ${q(c.name)}` : `Поле ${nameOf(c.target)} пустое`;
    case 'checked': return `Отмечено: ${what}`;
    case 'unchecked': return `Не отмечено: ${what}`;
    case 'visible': return `Отображается ${what}`;
    default: return '';
  }
}

const seconds = (ms) => `${(ms / 1000).toFixed(2).replace('.', ',')} с`;

export function timingText({ load, ttfb, dom, lcp }) {
  const parts = [`первый байт ${seconds(ttfb)}`, `DOM ${seconds(dom)}`, ...(lcp ? [`LCP ${seconds(lcp)}`] : [])];
  return `Загрузка ${seconds(load)} (${parts.join(', ')})`;
}

export const checkText = (check) => check.text ?? autoCheckText(check);
export const caseTitle = (c) => oneLine(c.title) || 'Тест-кейс без названия';

const envName = (target, fallback) =>
  `TEST_${(target.field.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || fallback).toUpperCase()}`;

// Обезличенное значение: в автотесте его можно заменить настоящим через переменную окружения
export const personal = (item) => ({ name: envName(item.target, item.mask), value: globalThis.__tcMask.fake(item.mask, item.target.type) });

// Имена переменных окружения вместо скрытых значений.
// У каждого скрытого ввода своя: в одно поле могли ввести и неверный, и верный пароль.
export function secretNamer() {
  const secrets = [];
  const secretFor = (step) => {
    const base = envName(step.target, 'SECRET');
    let name = base;
    for (let i = 2; secrets.includes(name); i++) name = `${base}_${i}`;
    secrets.push(name);
    return name;
  };
  return { secrets, secretFor };
}
