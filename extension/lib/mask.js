// Обезличивание. Обычный скрипт, а не модуль: его загружают и content.js, и background.js.
(() => {
  // stub: заглушка для текста, fake: вымышленные данные, с которыми автотест может работать
  const KINDS = {
    email: { stub: 'email', fake: 'user@example.com' },
    phone: { stub: 'телефон', fake: '+7 999 000-00-00' },
    login: { stub: 'логин', fake: 'test_user' },
    given: { stub: 'имя', fake: 'Иван' },
    family: { stub: 'фамилия', fake: 'Иванов' },
    middle: { stub: 'отчество', fake: 'Иванович' },
    person: { stub: 'ФИО', fake: 'Иванов Иван Иванович' },
    holder: { stub: 'держатель карты', fake: 'IVAN IVANOV' },
    birth: { stub: 'дата рождения', fake: '01.01.1990' },
    address: { stub: 'адрес', fake: 'ул. Тестовая, д. 1' },
    zip: { stub: 'индекс', fake: '101000' },
    document: { stub: 'номер документа', fake: '0000 000000' },
    snils: { stub: 'СНИЛС', fake: '000-000-000 00' },
    inn: { stub: 'ИНН', fake: '0000000000' },
    account: { stub: 'номер счёта', fake: '00000000000000000000' },
    card: { stub: 'номер карты', fake: '0000 0000 0000 0000' },
    token: { stub: 'токен', fake: '***' },
    text: { stub: 'текст', fake: 'тестовый текст' },
  };
  const BY_TYPE = {
    date: (k) => (k === 'birth' ? '1990-01-01' : '2025-01-01'), month: () => '2025-01', week: () => '2025-W01',
    time: () => '12:00', 'datetime-local': () => '2025-01-01T12:00', number: (k) => (k === 'text' ? '1' : '1000000000'),
    url: () => 'https://example.com', email: () => 'user@example.com', tel: () => '+79990000000',
  };

  const fake = (kind, type = '') => BY_TYPE[type]?.(kind) || KINDS[kind].fake;
  const render = (kind, cfg = {}, type = '') => (cfg.style === 'stub' ? `[${KINDS[kind].stub}]` : fake(kind, type));

  // ---------- Поиск личных данных в произвольном тексте ----------

  const digits = (s) => s.replace(/\D/g, '');
  function luhn(s) {
    const d = [...digits(s)].reverse().map(Number);
    return d.reduce((sum, n, i) => sum + (i % 2 ? (n * 2 > 9 ? n * 2 - 9 : n * 2) : n), 0) % 10 === 0;
  }
  const N = '[А-ЯЁ][а-яё]+(?:-[А-ЯЁ][а-яё]+)?';
  const P = '[А-ЯЁ][а-яё]*(?:вич|льич|ьмич|[кмн]ич|вна|чна|оглы|кызы)';
  const FIRST = `(?:${('Александр Алексей Анатолий Андрей Антон Аркадий Арсений Артём Артем Артур Богдан Борис Вадим Валентин Валерий Василий Виктор Виталий Владимир Владислав Вячеслав Геннадий Георгий Глеб Григорий Даниил Данил Денис Дмитрий Евгений Егор Иван Игорь Илья Кирилл Константин Лев Леонид Максим Марк Матвей Михаил Никита Николай Олег Павел Пётр Петр Роман Руслан Семён Семен Сергей Станислав Степан Тимофей Тимур Фёдор Федор Юрий Ярослав ' +
    'Александра Алина Алиса Алла Анастасия Ангелина Анна Антонина Арина Валентина Валерия Варвара Вера Вероника Виктория Галина Дарья Диана Евгения Екатерина Елена Елизавета Жанна Зинаида Зоя Инна Ирина Карина Кира Кристина Ксения Лариса Лидия Любовь Людмила Маргарита Марина Мария Надежда Наталия Наталья Нина Оксана Ольга Полина Раиса Светлана София Софья Тамара Татьяна Ульяна Юлия Яна').split(' ').join('|')})`;
  const LAST = '[А-ЯЁ][а-яё]*(?:[оеё]ва?|[иы]на?|[сц]к(?:ий|ая)|енко|чук|юк|ых|их)(?:-[А-ЯЁ][а-яё]+)?';
  const L = '(?<![\\p{L}\\p{N}])';
  const R = '(?![\\p{L}\\p{N}])';
  const W = "\\p{Lu}[\\p{L}'’-]+";
  const PATTERNS = [
    ['token', /eyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?|\b[0-9a-f]{32,}\b|\b(?:sk|pk|ghp|gho|xox[abp])[-_][\w-]{16,}/gi],
    ['email', /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu],
    ['account', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b|(?<!\d)[34]0\d{18}(?!\d)/g],
    ['card', /(?<!\d)[2-6]\d{3}(?:[ -]?\d{2,6}){2,4}(?!\d)/g, (s) => digits(s).length >= 15 && digits(s).length <= 19 && luhn(s)],
    ['card', /(?:\*{4}|•{4}|x{4})[ -]?\d{4}(?!\d)/gi],
    ['snils', /(?<!\d)\d{3}-\d{3}-\d{3}[ -]\d{2}(?!\d)/g],
    ['phone', /(?<![\d\p{L}])(?:\+\d{1,3}|8)[\s(-]*\d{2,4}(?:[\s)-]*\d{2,4}){2,4}(?!\d)/gu,
      (s) => (s[0] === '+' ? digits(s).length >= 10 && digits(s).length <= 15 : digits(s).length === 11)],
    ['phone', /(?<!\d)(?:\(\d{3}\)|\d{3})[ -]\d{3}-\d{2}-?\d{2}(?!\d)/g],
    ['document', /(?<!\d)\d{2} ?\d{2} \d{6}(?!\d)/g],
    ['inn', /(?<=(?:ИНН|ЕГН|EGN|SSN)\D{0,3})\d[\d-]{8,12}/gi],
    ['person', new RegExp(`${L}(?:${N} ${N} ${P}(?: ${LAST})?|${N} ${P}(?: ${N})?|${N} [А-ЯЁ]\\. ?[А-ЯЁ]\\.|[А-ЯЁ]\\. ?[А-ЯЁ]\\. ?${N})${R}`, 'gu')],
    ['person', new RegExp(`${L}(?:${FIRST} ${LAST}|${LAST} ${FIRST})${R}`, 'gu')],
    ['family', new RegExp(`(?<=(?:Клиент|Пользователь|Пациент|Заказчик|Покупатель|Получатель|Сотрудник|Автор|Менеджер|Профиль)[а-я]*[:,]? )${LAST}${R}`, 'gu')],
    ['person', new RegExp(`(?<=(?:Здравствуйте|Привет|Добро пожаловать|Добрый день|Добрый вечер|Доброе утро|Вы вошли как|Hello|Hi|Welcome|Welcome back|Logged in as|Signed in as)[,!:]? )${W}(?: ${W}){0,2}`, 'gu')],
  ];

  const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Соседние элементы страницы часто склеены без пробела: «КураторБелов», «Телефон+7 912…»
  const GLUE = /(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{L})(?=\+\d)|(?<=\p{Ll})(?=\d)/gu;
  const knownRules = (cfg) => (cfg.known || []).map(({ value, kind }) => [kind, new RegExp(`${L}${quote(value)}${R}`, 'giu')]);

  // Возвращает обезличенный текст, признак находки и самый длинный кусок без личных данных
  function scan(input, cfg = {}) {
    const source = String(input ?? '');
    const apply = (s, rules) => {
      let size = 0;
      for (const [kind, re, ok] of rules) {
        s = s.replace(re, (m) => {
          if (ok && !ok(m)) return m;
          size += m.length;
          return `\u0001${kind}\u0001`;
        });
      }
      return { s, size };
    };
    // Токены и почту ищем до разрезания: заглавные буквы внутри них не означают новое слово
    const known = knownRules(cfg);
    const base = apply(source, [...known, ...PATTERNS.slice(0, 2)]).s;
    const cut = base.replace(GLUE, ' ');
    let best = apply(base, PATTERNS.slice(2));
    if (cut !== base) {
      const other = apply(cut, [...known, ...PATTERNS.slice(2)]);
      if (other.size > best.size) best = other;
    }
    const { s } = best;
    const hit = s.includes('\u0001');
    return {
      hit,
      text: hit ? s.replace(/\u0001(\w+)\u0001/g, (_, k) => render(k, cfg)) : s,
      fragment: hit ? s.split(/\u0001\w+\u0001|\n/).map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
        .filter((p) => source.includes(p)).sort((x, y) => y.length - x.length)[0] || '' : null,
    };
  }

  // Где именно в тексте личные данные: [начало, конец]. pairs: считать именами и пары слов с заглавной буквы
  function ranges(text, cfg = {}, pairs = false) {
    const out = [];
    const rules = [...knownRules(cfg), ...PATTERNS];
    const find = (s, list, at = (i) => i) => {
      for (const [, re, ok] of list) for (const m of s.matchAll(re)) if (m[0] && (!ok || ok(m[0]))) out.push([at(m.index), at(m.index + m[0].length)]);
    };
    find(text, pairs ? [...rules, ['person', PAIR]] : rules);
    const cuts = [...text.matchAll(GLUE)].map((m, i) => m.index + i); // места вставленных пробелов в новой строке
    if (cuts.length) find(text.replace(GLUE, ' '), rules, (i) => i - cuts.filter((c) => c < i).length);
    return out;
  }

  // ---------- Что вводят в поле ----------

  const AUTOCOMPLETE = {
    email: 'email', tel: 'phone', 'tel-national': 'phone', 'tel-local': 'phone', username: 'login', nickname: 'login', name: 'person',
    'given-name': 'given', 'family-name': 'family', 'additional-name': 'middle', bday: 'birth', 'bday-day': 'birth', 'bday-month': 'birth',
    'bday-year': 'birth', 'street-address': 'address', 'address-line1': 'address', 'address-line2': 'address', 'address-line3': 'address',
    'postal-code': 'zip', 'cc-name': 'holder',
  };
  const NOT_PERSON = /file|project|product|company|item|group|team|host|domain|category|task|назван|товар|проект|компани|групп|файл|папк|категори|задач/;
  const FIELDS = [
    ['zip', /\bzip\b|postal|post ?code|почтов\S* индекс|^индекс$/],
    ['email', /e ?mail|почт[аыуе]|электронн\S* адрес/],
    ['phone', /phone|mobile|\btel\b|телефон|мобильн/],
    ['snils', /снилс|snils/],
    ['inn', /(^|[^а-яё])инн([^а-яё]|$)|\binn\b|tax ?id|\bssn\b|\begn\b|(^|[^а-яё])егн([^а-яё]|$)/],
    ['document', /паспорт|passport|серия и номер|(номер|серия) документа|document ?(number|no)\b|водительск\S* удостоверен|driver ?licen/],
    ['birth', /дата рожд|день рожд|год рожд|birth|\bbday\b|\bdob\b/],
    ['account', /\biban\b|расч[её]тн\S* сч|р\/с|account ?(number|no)\b|номер сч[её]та/],
    ['holder', /holder|имя на карте|держател/],
    ['family', /last ?name|sur ?name|family ?name|фамили/],
    ['middle', /middle ?name|patronymic|отчеств/],
    ['login', /login|логин|user ?name|имя пользовател|никнейм|nick ?name/],
    ['person', /full ?name|(^|[^а-яё])фио([^а-яё]|$)|ф\. ?и\. ?о|contact ?name|получател|recipient/],
    ['given', /first ?name|given ?name/],
    ['given', /(^|[^а-яё])имя([^а-яё]|$)/, NOT_PERSON],
    ['person', /(^| )(your )?name( |$)/, NOT_PERSON],
    ['address', /address|адрес|улица|street|квартир|apartment/, /\b(url|ip|web|mac)\b|сайт|страниц|сервер/],
  ];
  const SECRET = /passw|\bpwd\b|secret|token|one time|\botp\b|\bpin\b|\bcvv|\bcvc|\bcsc\b|cc number|cc exp|cc csc|card ?number|expir|парол|секрет|(^|[^а-яё])пин([^а-яё]|$)|номер карты|срок действия|код из (смс|sms|письма)|код подтвержд/;

  const normal = (s) => (s || '').replace(/([a-zа-яё])([A-ZА-ЯЁ])/g, '$1 $2').replace(/[_\-.[\]*:]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

  // hints: { type, autocomplete, attrs: [name, id], labels: [подпись, placeholder, …] }
  function fieldKind(hints, cfg = {}) {
    const all = [...hints.attrs, ...hints.labels].map(normal).filter(Boolean);
    if (hints.type === 'password' || SECRET.test(normal(hints.autocomplete)) || all.some((h) => SECRET.test(h))) return 'secret';
    const custom = (cfg.hiddenFields || []).map(normal).filter(Boolean);
    if (custom.some((c) => all.some((h) => h.includes(c)))) return 'text';
    const auto = (hints.autocomplete || '').toLowerCase().split(/\s+/).map((t) => AUTOCOMPLETE[t]).find(Boolean);
    if (auto) return auto;
    if (hints.type === 'email') return 'email';
    if (hints.type === 'tel') return 'phone';
    for (const [kind, re, except] of FIELDS) {
      if (all.some((h) => re.test(h)) && !(except && all.some((h) => except.test(h)))) return kind;
    }
    return null;
  }

  // ---------- Адреса ----------

  const SECRET_PARAM = /token|passw|pwd|secret|session|signature|api_?key|^(code|sig|auth|key|otp|pin|cvv|cvc)$/i;
  const decode = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };

  function url(raw, cfg = {}) {
    let u;
    try { u = new URL(raw); } catch { return raw; }
    if (u.username || u.password) { u.username = ''; u.password = ''; }
    const personal = (value) => scan(decode(value), cfg).hit;
    const params = (query) => query.replace(/([^?&#=]+)=([^&#]*)/g, (all, k, v) => {
      const key = decode(k);
      return v && (SECRET_PARAM.test(key) || fieldKind({ attrs: [key], labels: [] }, cfg) || personal(v)) ? `${k}=***` : all;
    });
    const path = (p) => p.split('/').map((part) => (part && personal(part) ? '***' : part)).join('/');
    const [base] = u.href.split(/[?#]/);
    const start = base.length - (u.pathname === '/' && !base.endsWith('/') ? 0 : u.pathname.length);
    const [hashPath, hashQuery] = u.hash.split(/\?(.*)/s);
    const hash = hashPath.includes('=') ? params(hashPath) : path(hashPath);
    return base.slice(0, start) + path(base.slice(start)) + params(u.search) + hash + (hashQuery ? `?${params(hashQuery)}` : '');
  }

  // Из значения личного поля делает слова, которые надо скрывать и дальше, например в «Здравствуйте, Анна»
  function toKnown(value, kind) {
    const v = value.trim();
    if (['email', 'phone', 'zip', 'birth'].includes(kind)) return [];
    const words = ['person', 'holder'].includes(kind) ? v.split(/\s+/) : [];
    return [...new Set([v, ...words])].filter((w) => w.length >= (['login', 'text'].includes(kind) ? 4 : 3))
      .map((w) => ({ value: w, kind: w === v ? kind : 'given' }));
  }

  // Строка таблицы или списка: любые два слова подряд с заглавной буквы могут быть именем
  const PAIR = new RegExp(`${L}${W}(?: ${W})+${R}`, 'gu');
  const row = (s, cfg) => { const t = scan(s, cfg); return t.hit ? t.text : s.replace(PAIR, render('person', cfg)); };

  globalThis.__tcMask = { ranges, row, KINDS, fake, render, scan, fieldKind, url, toKnown };
})();
