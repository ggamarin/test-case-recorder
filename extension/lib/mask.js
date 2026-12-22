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

  // ---------- Имена: словарь, падежи, транслитерация ----------

  const words = (s) => s.trim().split(/\s+/);
  const lower = (s) => s.toLowerCase();

  // Однозначные имена скрываем даже без фамилии
  const FIRST = words(`Александр Алексей Анатолий Андрей Антон Аркадий Арсений Артём Артем Артур Богдан Борис Вадим Валентин Валерий Василий
    Виктор Виталий Владислав Всеволод Вячеслав Геннадий Георгий Глеб Григорий Даниил Данил Данила Денис Дмитрий Евгений Егор Захар Иван
    Игорь Илья Кирилл Константин Леонид Макар Максим Матвей Михаил Никита Николай Олег Павел Павла Пётр Петр Платон Прохор Родион Ростислав
    Руслан Савелий Семён Семен Сергей Станислав Степан Тимофей Тимур Фёдор Федор Филипп Эдуард Юрий Ярослав
    Александра Алина Алиса Алла Анастасия Ангелина Анна Антонина Арина Валентина Валерия Варвара Василиса Вероника Галина Дарья Ева Евгения
    Екатерина Елена Елизавета Жанна Зинаида Зоя Инна Ирина Карина Кира Кристина Ксения Лариса Лидия Людмила Маргарита Марина Мария Наталия
    Наталья Нина Оксана Олеся Ольга Полина Раиса Римма Светлана Софья Тамара Татьяна Ульяна Эльвира Эмма Юлия Агафья Прасковья Пелагея
    Елисей Мирон Демид Гордей Клим Лука Марсель Эмиль Герасим Ефим Лаврентий Самир Аслан Рамазан Тигран Нарек Давид Саид Юсуф Камиль Радик Айдар Арсен Рустем Тагир
    Милана Алёна Алена Мила Злата Таисия Алевтина Нелли Лилия Любава Эльмира Мирослава Ярослава Стефания Аделина Эвелина Камилла Амина Сабина Самира Залина Мадина
    Аделия Альбина Анжела Анжелика Агата Снежана Регина Инга Марта Клавдия Антон Дамир Денислам Наргиз Зарина Гузель Венера Луиза Роксана Виолетта
    Саша Паша Лёша Леша Дима Миша Маша Даша Катя Лена Наташа Таня Оля Аня Юля Настя Ксюша Лиза Серёжа Сережа Женя Костя Вася Петя Коля
    Абдулла Азамат Айгуль Айрат Алия Амир Арман Армен Ахмед Ахмет Ашот Бахтияр Гульнара Гурам Давид Динара Ерлан Заур Ибрагим Ильдар Ильнур
    Лейла Магомед Марат Мухаммед Наиль Нурлан Рамиль Рашид Ринат Рустам Салават Фарид Фатима Шамиль Эльдар
    Олександр Олексій Андрій Сергій Дмитро Микола Василь Петро Михайло Юрій Євген Ігор Тарас Остап Назар Олена Ірина Юлія Тетяна Катерина
    Ганна Світлана Соломія Дарина Іван Наталія Марія Анастасія
    Георги Димитър Димитар Петър Стоян Стефан Йордан Христо Красимир Пламен Мартин Калоян Ивайло Тодор Васил Емил Борислав Любомир Атанас
    Кирил Веселин Цветан Росен Милен Симеон Ивана Гергана Десислава Цветелина Йорданка Силвия Теодора Снежана Ралица Николина
    Dimitri Georgi Eugene Alexander Andrew John James Robert Michael William David Richard Joseph Thomas Charles Christopher Daniel Matthew
    Anthony Steven Paul Joshua Kenneth Kevin Brian George Edward Ronald Timothy Jason Jeffrey Ryan Jacob Gary Nicholas Eric Jonathan Stephen
    Larry Justin Scott Brandon Benjamin Samuel Gregory Patrick Dennis Jerry Tyler Aaron Jose Adam Nathan Henry Douglas Zachary Peter Kyle
    Ethan Walter Noah Jeremy Keith Roger Terry Sean Gerald Harold Dylan Arthur Lawrence Bryan Billy Bruce Gabriel Alan Juan Albert Elijah
    Wayne Vincent Roy Ralph Bobby Russell Philip Mary Patricia Jennifer Linda Elizabeth Barbara Susan Jessica Sarah Karen Lisa Nancy Betty
    Sandra Margaret Ashley Kimberly Emily Donna Michelle Amanda Melissa Deborah Stephanie Rebecca Laura Sharon Cynthia Dorothy Amy Kathleen
    Angela Shirley Emma Brenda Pamela Nicole Samantha Katherine Christine Debra Rachel Carolyn Janet Maria Olivia Heather Helen Catherine
    Diane Julie Joyce Lauren Kelly Christina Ruth Judith Evelyn Hannah Andrea Megan Cheryl Jacqueline Teresa Abigail Martha Sara Gloria
    Janice Kathryn Ann Isabella Judy Julia Alice Denise Frances Danielle Marilyn Natalie Beverly Diana Theresa Doris Mohammed Mohamed Muhammad
    Ahmed Ali Hans Klaus Jürgen Wolfgang Pierre Jacques François Marie Giovanni Giuseppe Luca Carlos Luis Miguel Javier Pablo Pedro Jorge
    Fernando Francisco Antonio Manuel Rafael Sergio Alejandro Diego Mehmet Mustafa Fatma Ayşe Hasan Hüseyin Ivana Jovan Milan Zoran Goran
    Piotr Krzysztof Andrzej Tomasz Paweł Agnieszka Katarzyna Małgorzata Jakub Lukas Sven Lars Björn Anders Ingrid Astrid`);
  // Совпадают с обычными словами и названиями: скрываем только рядом с фамилией
  const MAYBE = words(`Август Вера Виктория Влад Владимир Герман Диана Майя Лада Лев Льва Любовь Марк Надежда Роман Светлана Слава София Света Софья Оскар Роза Яна Ян
    Mark Will Bill Grant Frank Rose Grace Hope Faith Joy April June Jordan Austin Dallas Christian Chase Drew Max Virginia Charlotte Madison
    Amber Sofia Sophia Victoria Ray Dean Page Jean Jack Jim Bob Tom Joe Carol Dawn Crystal Summer Ruby Logan Mason Jesse Angel Marco Wei Chen
    Ming Li Lee Kim`);

  // Основа слова, одинаковая для кириллицы и любой её транслитерации: Юлия = Yulia = Iuliia = Julia
  const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ye', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l',
    м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya', ў: 'u', ә: 'a', ғ: 'g', қ: 'k', ң: 'n', ө: 'o', ұ: 'u', ү: 'u', һ: 'h' };
  const skeletons = new Map();
  function skeleton(word) {
    let s = skeletons.get(word);
    if (s !== undefined) return s;
    s = [...lower(word)].map((c) => CYR[c] ?? c).join('').normalize('NFD').replace(/[^a-z\p{L}]/gu, '')
      .replace(/ł/g, 'l').replace(/shch|sch/g, 'sh').replace(/kh/g, 'h').replace(/zh/g, 'q').replace(/tz|ts|cz/g, 'c').replace(/ph/g, 'f')
      .replace(/x/g, 'ks').replace(/ck/g, 'k').replace(/w/g, 'v').replace(/yo/g, 'e').replace(/[ij]/g, 'y').replace(/ye/g, 'e').replace(/(.)\1+/g, '$1');
    if (skeletons.size > 20000) skeletons.clear();
    skeletons.set(word, s);
    return s;
  }
  const isCyr = (w) => /^\p{Script=Cyrillic}/u.test(w);
  // Варианты без падежного окончания. Окончания отрезаем только у кириллицы.
  const ENDINGS = ['ого', 'ому', 'ыми', 'ими', 'ией', 'ой', 'ей', 'ою', 'ею', 'ом', 'ем', 'ём', 'ым', 'им', 'ую', 'юю', 'ая', 'яя', 'ый', 'ий', 'ия', 'ию', 'ии', ...'аяуюыиіеёойь'];
  const cutEndings = (w) => (isCyr(w) && w.length > 2 ? ENDINGS.filter((e) => lower(w).endsWith(e)).map((e) => lower(w).slice(0, -e.length)) : []);
  const nameKeys = (list) => {
    const full = new Set(list.map(skeleton));
    // У «Максим» основа целиком, у «Мария» без последней буквы
    const stems = new Set(list.filter(isCyr).map((w) => skeleton(/[аяйьоеыи]$/i.test(w) ? w.slice(0, -1) : w)).filter((s) => s.length > 1));
    return { full, stems };
  };
  const inKeys = ({ full, stems }, w) => full.has(skeleton(w)) || cutEndings(w).some((c) => stems.has(skeleton(c)));
  const maybeKeys = nameKeys(MAYBE);
  const firstKeys = nameKeys(FIRST.filter((w) => !maybeKeys.full.has(skeleton(w))));

  const PATRONYMIC = /^(?:.{2,}(?:[оеёиі]вич|йович|ьич|[кмн]ич)(?:а|у|ем|ом|е|і)?|.{2,}(?:[оеё]вн|[иы]чн|[іїи]вн)(?:а|ы|е|у|ой|ою|и|і)|.+(?:оглы|кызы|улы)|.{2,}(?:[oe]vich|[oe]vych|[oe]vna|ichna|ivna|ilyich|mich))$/i;
  const SURNAME = /^(?:.+(?:[оеё]в|[иы]н)(?:а|у|ым|ом|е|ой|ы|ых)?|.+[сц]ьк(?:ий|а|ого|ому|им|ої|ій|у)|.+[сц]к(?:ий|ой|ого|ому|им|ом|ая|ую)|.+(?:енк[оаиу]|чук|юк|як|ян|дзе|швили|ых|их|ец|ко)(?:а|у|ом|ем|е)?|.+(?:[oe]va?|ina?|yna?|sk[iy]y?|skii|skaya|skaia|enko|chuk|yuk|yan|dze|shvili|ovic|off|eff|son|sen|berg|stein|ez))$/i;
  const STRONG_CYR = /^[а-яёіїєґ'’-]{2,}(?:[оеё]в(?:а|у|ой|ым)?|енк[оау]|чук|швили|адзе)$/i;
  const STRONG_LATIN = /^[a-z'’-]{2,}(?:ov|ova|[a-z]ev|eva|sky|skiy|skii|skaya|skaia|enko|chuk|shvili|adze|ović|ovic)$/i;

  // С заглавной буквы пишут не только имена. Такие слова именем не считаем.
  const COMMON = new Set(words(`удалить добавить изменить редактировать сохранить отменить отмена открыть закрыть показать скрыть выбрать найти поиск выйти войти вход
    выход регистрация создать новый новая новое новые отправить обновить скачать загрузить копировать назад далее вперёд вперед готово ещё еще подробнее меню
    главная личный кабинет профиль настройки корзина заказ заказы заказа каталог магазин товар товары статус дата сумма итого всего цена номер телефон почта адрес
    имя фамилия отчество комментарий документ документы паспорт договор договоры счёт счет оплата оплатить доставка город улица страна клиент клиенты пользователь
    пользователи пациент заказчик покупатель получатель отправитель сотрудник сотрудники автор менеджер администратор админ гость врач исполнитель ответственный владелец
    куратор директор обязательно обязательный цвет цвета размер отзыв отзывы здравствуйте привет добро пожаловать добрый день вечер утро доброе дорогой дорогая уважаемый уважаемая спасибо для от на по из при или это
    ваш ваша ваши все нет да россия москва активен активна не указан указано указана обязательное поле страница открыта
    январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь января февраля марта апреля мая июня июля августа сентября октября ноября декабря
    понедельник вторник среда четверг пятница суббота воскресенье
    delete remove add edit change save cancel open close show hide select find search log sign in out up login logout register create new send submit update
    refresh download upload copy back next done more menu home main my account profile settings cart order orders catalog shop store product products status date sum
    total price number phone email mail address name first last middle full comment document documents passport contract invoice payment pay delivery city street country
    client clients customer user users patient recipient sender employee author manager admin administrator guest doctor owner assignee director hello hi dear welcome
    good morning afternoon evening thanks thank you your our the a an and or of for from to by at on with as is all no yes active inactive required field page
    january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday
    mon tue wed thu fri sat sun jan feb mar apr jun jul aug sep oct nov dec
    google chrome firefox microsoft windows apple android telegram bot test case selenium java world times error warning success info api url id history help about contact us
    terms privacy policy black sale free united states york`));
  const commonStems = new Set([...COMMON].filter((w) => isCyr(w) && w.length > 4).flatMap(cutEndings).concat([...COMMON].filter(isCyr)).map(skeleton).filter((x) => x.length > 3));
  const isCommon = (w) => COMMON.has(lower(w)) || (isCyr(w) && w.length > 4 && commonStems.has(skeleton(lower(w).replace(/(?:ов|ев|ами|ями|ах|ях)$/, ''))));

  const ROLE = /(?:клиент|пользовател|пациент|заказчик|покупател|получател|отправител|сотрудник|автор|менеджер|профил|врач|исполнител|ответственн|владел|куратор|контакт|client|customer|user|patient|recipient|sender|employee|author|manager|profile|doctor|owner|assignee|contact|attn|водител|курьер|оператор|преподавател|учител|студент|ученик|reviewer|approver|agent|host|driver|courier|operator|teacher|student|assigned to|(?:created|updated|approved|signed|sent|written|reviewed) by|создал|изменил|принял|утвердил|подписал|от кого|кому|фио|full name|(?:^| )(?:от|by|from|to))[а-яa-z]*$/i;
  const GREETING = /(?:здравствуйте|привет|добро пожаловать|добрый день|добрый вечер|доброе утро|вы вошли как|уважаем(?:ый|ая)|дорог(?:ой|ая)|hello|hi|hey|dear|welcome(?: back)?|logged in as|signed in as|good (?:morning|afternoon|evening)|(?:^| )(?:г-н|г-жа|гн|господин|госпожа|д-р|проф|mr|mrs|ms|miss|dr|prof|sir))$/i;
  const PARTICLE = /^(?:van|von|der|den|de|la|del|da|di|dos|al|el|bin|ibn|ter|фон|де|ван)$/i;

  // Слова подряд, похожие на имя. Возвращает [начало, конец, вид].
  function findNames(s, cfg, pairs) {
    const out = [];
    const tokens = [...s.matchAll(/\p{L}[\p{L}'’ʼ`]*(?:-\p{L}[\p{L}'’ʼ`]*)*/gu)].map((m) => {
      const w = m[0];
      const parts = w.split('-');
      const initial = w.length === 1 && s[m.index + 1] === '.' && /\p{Lu}/u.test(w);
      const b = m.index + w.length + (initial ? 1 : 0);
      const common = isCommon(w);
      const any = (keys) => !common && w.length > 1 && parts.some((p) => p.length > 1 && inKeys(keys, p));
      return { w, a: m.index, b, common, initial, cap: /^\p{Lu}/u.test(w), sure: any(firstKeys), maybe: any(maybeKeys),
        patronymic: w.length > 4 && PATRONYMIC.test(w), surname: !common && w.length > 3 && parts.some((p) => SURNAME.test(p)), known: null };
    });
    for (const t of tokens) t.known = !t.common && cfg.names?.find((n) => t.w.length >= n.min && (n.min > 3 || t.cap) && inKeys(n.keys, t.w))?.kind;

    const gap = (i) => (i > 0 ? s.slice(tokens[i - 1].b, tokens[i].a) : '');
    const joined = (i) => i > 0 && i < tokens.length && (gap(i) === ' ' || (tokens[i - 1].initial && gap(i) === ''));
    const nameLike = (t) => t && !t.common && (t.cap || t.sure || t.patronymic || t.known);
    // Соседи слева и справа, которые могут быть частью того же имени
    const spread = (i, left, right, ok = nameLike) => {
      let a = i;
      let b = i;
      while (left-- > 0 && joined(a) && ok(tokens[a - 1])) a--;
      while (right-- > 0) {
        let n = b + 1;
        while (joined(n) && PARTICLE.test(tokens[n].w)) n++;
        if (!joined(n) || !ok(tokens[n])) break;
        b = n;
      }
      return [a, b];
    };
    const add = ([a, b], kind) => out.push([tokens[a].a, tokens[b].b, kind]);

    tokens.forEach((t, i) => {
      if (t.known) add([i, i], t.known);
      const before = s.slice(Math.max(0, t.a - 30), t.a);
      const label = before.match(/([\p{L} -]+?)(: ?|[,!.] ?| )$/u);
      // «Клиент: …», «Здравствуйте, …»
      if (label && nameLike(t)) {
        if ((label[2][0] !== '.' || /^\s*\S{1,5}$/.test(label[1].split(' ').at(-1))) && GREETING.test(label[1])) add(spread(i, 0, 2), 'person');
        else if (ROLE.test(label[1]) && label[2][0] === ':') add(spread(i, 0, 2), 'person');
        else if (ROLE.test(label[1]) && t.cap && t.surname && label[2] === ' ') add(spread(i, 0, 2), i + 1 < tokens.length && joined(i + 1) && nameLike(tokens[i + 1]) ? 'person' : 'family');
      }
      if (t.patronymic && (joined(i) || joined(i + 1))) {
        const [a, b] = spread(i, 2, 1, (n) => nameLike(n) || (n && !t.cap && n.surname));
        if (a < i || tokens[b].surname) add([a, b], 'person');
      }
      if (t.initial) {
        // «Иванов И. И.», «И. И. Иванов», «Петрова А.»
        const two = joined(i + 1) && tokens[i + 1].initial;
        const word = (n) => n && n.cap && !n.common && n.w.length > 1;
        if (two && joined(i) && word(tokens[i - 1])) add([i - 1, i + 1], 'person');
        if (two && joined(i + 2) && word(tokens[i + 2])) add([i, i + 2], 'person');
        if (joined(i) && word(tokens[i - 1]) && tokens[i - 1].surname) add([i - 1, i], 'person');
        if (joined(i + 1) && word(tokens[i + 1]) && tokens[i + 1].surname) add([i, i + 1], 'person');
      }
      if (t.sure && t.cap) {
        const range = spread(i, 1, 2);
        add(range, range[0] === range[1] ? 'given' : 'person');
        // «Смирнова, Анна»
        if (gap(i) === ', ' && tokens[i - 1].cap && !tokens[i - 1].common && tokens[i - 1].w.length > 1) add([i - 1, range[1]], 'person');
      }
      const near = [i - 1, i + 1].filter((n) => joined(Math.max(n, i)) && tokens[n]);
      // Со строчной буквы или похоже на обычное слово: нужна фамилия рядом
      if ((t.sure && !t.cap) || t.maybe) {
        for (const n of near) if (tokens[n].surname && tokens[n].cap === t.cap) add([Math.min(i, n), Math.max(i, n)], 'person');
      }
      if (t.cap && !t.common && (STRONG_LATIN.test(t.w) || STRONG_CYR.test(t.w))) for (const n of near) if (tokens[n].cap && !tokens[n].common) add([Math.min(i, n), Math.max(i, n)], 'person');
      // В ячейках таблиц любые два слова с заглавной буквы могут быть именем
      if (pairs && t.cap && !t.common && t.w.length > 1 && joined(i + 1) && tokens[i + 1].cap && !tokens[i + 1].common) add(spread(i, 0, 2), 'person');
    });
    return out;
  }

  // ---------- Числа, адреса, секреты ----------

  const digits = (s) => s.replace(/\D/g, '');
  const sum = (d, k) => k.reduce((n, w, i) => n + w * d[i], 0);
  function luhn(s) {
    const d = [...digits(s)].reverse().map(Number);
    return d.reduce((n, x, i) => n + (i % 2 ? (x * 2 > 9 ? x * 2 - 9 : x * 2) : x), 0) % 10 === 0;
  }
  const isInn12 = (s) => {
    const d = [...s].map(Number);
    return sum(d, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11 % 10 === d[10] && sum(d, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11 % 10 === d[11];
  };
  const isSnils = (s) => {
    const d = [...digits(s)].map(Number);
    return d.length === 11 && sum(d, [9, 8, 7, 6, 5, 4, 3, 2, 1]) % 101 % 100 === d[9] * 10 + d[10] && !/^0+$/.test(digits(s));
  };
  const isEgn = (s) => {
    const d = [...s].map(Number);
    const month = (d[2] * 10 + d[3]) % 20;
    const day = d[4] * 10 + d[5];
    return month >= 1 && month <= 12 && day >= 1 && day <= 31 && sum(d, [2, 4, 8, 5, 10, 9, 7, 3, 6]) % 11 % 10 === d[9];
  };
  const isDate = (s) => /^(?:[0-3]?\d[./-][01]?\d[./-](?:19|20)?\d\d|(?:19|20)\d\d[./-][01]?\d[./-][0-3]?\d)(?!\d)/.test(s);

  const L = '(?<![\\p{L}\\p{N}])';
  const R = '(?![\\p{L}\\p{N}])';
  const CAP = "\\p{Lu}[\\p{L}'’-]+";
  const FLAT = '(?:,? ?(?:д(?:ом)?|к(?:орп(?:ус)?)?|стр(?:оение)?|кв(?:артира)?|оф(?:ис)?|подъезд|под|эт(?:аж)?|бл(?:ок)?|вх(?:од)?|ап|d|dom|k|korp|kv|apt|suite|fl)\\.? ?№? ?\\d+[\\p{L}]?(?![\\p{L}\\p{N}]))';
  const HOUSE = `(?:,? ?(?:д(?:ом)?\\.? ?|d\\.? ?|dom ?|№ ?)?\\d+(?:[/-]\\d+)?\\p{L}?(?![\\p{L}\\p{N}])${FLAT}*|${FLAT}+)`;
  const STREET = 'ул(?:\\.|ица|ице|ицы|ицу)?|пр(?:\\.|-т|-кт|осп\\.?|оспект[а-я]*)|пер(?:\\.|еул[а-я]+)|ш(?:\\.|осс[а-я]+)|б(?:-р|ульвар[а-я]*)|бул\\.|наб(?:\\.|ережн[а-я]+)|пл(?:\\.|ощад[а-я]+)|мкр\\.?|проезд[а-я]*|ж\\.? ?к\\.?|вул\\.|ul\\.?|ulitsa|ulica|prospekt|pr-t|pereulok|per\\.|bul\\.';
  const MONTH = '(?:янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\\p{L}]*\\.?';
  const DATE = `(?:\\d{1,2}[./ -]\\d{1,2}[./ -](?:19|20)?\\d{2}|(?:19|20)\\d{2}[./-]\\d{1,2}[./-]\\d{1,2}|\\d{1,2} ${MONTH},? (?:19|20)\\d{2}|${MONTH} \\d{1,2},? (?:19|20)\\d{2}|(?:19|20)\\d{2})`;
  const re = (s, flags = 'giu') => new RegExp(s, flags);

  // Токены и почту ищем до разрезания склеенных слов: заглавные буквы внутри них не означают новое слово
  const WHOLE = [
    ['token', /eyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?|\b[0-9a-f]{32,}\b|\b(?:sk|pk|rk|ghp|gho|ghs|ghu|xox[abeprs]|glpat|npm|hf|ya29|github_pat)[-_.][\w.-]{12,}|\bAIza[\w-]{30,}|\b(?:AKIA|ASIA)[A-Z0-9]{12,}\b/gi],
    ['token', /(?<=\b(?:bearer|basic) )[\w.~+/=-]{12,}/gi],
    ['token', /(?<=\b(?:[\w-]{0,30}token|password|passwd|secret|api[_-]?key|access[_-]?key|session(?:id)?|sid|jwt)["']?\s?[=:]\s?["']?)[^\s"',;&]{6,}/gi, (s) => /\d/.test(s)],
    ['login', /(?<![\p{L}\p{N}._%+-])@[a-z][\w.]{3,}/giu],
    ['email', /(?<![\p{L}\p{N}._%+'-]{64})[\p{L}\p{N}._%+'-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,8}/gu],
  ];
  // Третий элемент: дополнительная проверка найденного
  const PATTERNS = [
    ['account', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/gi, (s) => digits(s).length >= 8],
    ['account', /(?<!\d)[34]0\d{18}(?!\d)/g],
    ['card', /(?<!\d)[2-6]\d{3}(?:[ .-]?\d{2,6}){2,4}(?!\d)/g, (s) => digits(s).length >= 13 && digits(s).length <= 19 && (luhn(s) || /^\d{4}([ .-])\d{4}\1\d{4}\1\d{4}$/.test(s))],
    ['card', /(?<![\d*•])(?:\d{4}[ -]?)?(?:[\d*•xх]{2,4}[*•xх]{2}|[*•]{2,4})(?:[ -]?[*•xх]{4})*[ -]?\d{4}(?!\d)/gi],
    ['snils', /(?<!\d)\d{3}-\d{3}-\d{3}[ -]\d{2}(?!\d)/g],
    ['snils', /(?<!\d)\d{3}[ -]?\d{3}[ -]?\d{3}[ -]?\d{2}(?!\d)/g, isSnils],
    ['inn', re('(?<=(?:ИНН|ЕГН|ІПН|РНОКПП|EGN|SSN|INN|TIN|tax id)[^\\d\\n]{0,5})\\d[\\d-]{8,12}')],
    ['inn', /(?<!\d)\d{12}(?!\d)/g, isInn12],
    ['inn', /(?<!\d)\d{10}(?!\d)/g, isEgn],
    ['inn', /(?<![\d-])\d{3}-\d{2}-\d{4}(?![\d-])/g],
    ['document', re(`(?<=${L}(?:паспорт|passport|загранпаспорт|удостоверени|лична карта|ID card|driver.?s? licen[sc]e|водительск|полис|свидетельств)[^\\d\\n]{0,25}?)(?:[A-ZА-Я]{1,3} ?)?\\d[\\d №-]{4,15}\\d`)],
    ['document', re(`(?<=${L}(?:паспорт|passport|загранпаспорт)[^\n.;]{0,40}?)(?<!\\d)\\d[\\d ]{2,}\\d`)],
    ['document', /(?<!\d)\d{2} ?\d{2} \d{6}(?!\d)/g],
    ['card', re('(?<=(?:карт|card|visa|mastercard|maestro)[^\\d\\n]{0,15}(?:заканчив|оканчив|ending|ends|last)[^\\d\\n]{0,12})\\d{4}(?!\\d)')],
    ['token', re(`(?<=${L}cv[cv]2?[^\\d\\n]{0,3})\\d{3,4}(?!\\d)`)],
    ['token', re('(?<!\\d)\\d(?:[ -]?\\d){3,7}(?= ?(?:[-—–]|is|это) ?[^\\d\\n.]{0,25}(?:код|code|otp|пароль|password))')],
    ['token', re(`(?<=${L}(?:парол[а-я]*|password|passcode)(?: is| это)?:? )(?=\\S*\\d)(?=\\S*\\p{L})[^\\s,;]{5,}`)],
    ['login', re('(?<=(?:вошли как|вошли под|logged in as|signed in as|авторизован как):? )[^\\s,;!]{3,}')],
    ['document', /(?<![\p{L}\p{N}])[АВЕКМНОРСТУХABEKMHOPCTYX]\d{3}[АВЕКМНОРСТУХABEKMHOPCTYX]{2} ?\d{2,3}(?![\p{L}\p{N}])/gu],
    ['phone', /(?<![\d\p{L}])(?:\+|00)\d{1,3}(?:[ ()./-]{0,3}\d){7,12}(?!\d)/gu, (s) => digits(s).length >= 10 && digits(s).length <= 15],
    ['phone', /(?<![\d\p{L}.,])[78](?:[ ()./-]{0,3}\d){10}(?!\d)/gu, (s) => /^8|^7[ (-]*[3-9]/.test(s)],
    ['phone', /(?<![\d\p{L}.,])0\d(?:[ ()/.-]{0,2}\d){7,9}(?!\d)/gu, (s) => !isDate(s) && !/^00/.test(s)],
    ['phone', /(?<![\d\p{L}.,])9\d{2}[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}(?!\d)/gu],
    ['phone', /(?<!\d)(?:\(\d{3}\) ?|\d{3}[ .-])\d{3}[ .-]\d{2}[ .-]?\d{2}(?!\d)/g, (s) => /[().-]/.test(s) || digits(s).length === 10 && / \d{2} \d{2}$/.test(s)],
    ['birth', re(`(?<=(?:рожд|народж|рожден|(?<!\\p{L})род\\.|birth|born|d\\.?o\\.?b)[^\\d\\n]{0,12}?)${DATE}`)],
    ['birth', re(`${DATE}(?= ?(?:г\\.? ?р\\.|года рожд|рожд))`)],
    ['address', re(`${L}(?:${STREET}) (?:\\d+-?(?:я|й|ая|ый) )?(?:(?:реки|им\\.|имени|академика|генерала|маршала|св\\.) ?)?(?:${CAP}|[\\p{L}]+ого|\\d+)(?: ${CAP}){0,2}(?: \\d+)?${HOUSE}?`, 'gu')],
    ['address', re(`${L}${CAP}(?: ${CAP})? (?:${STREET})${HOUSE}`, 'gu')],
    ['address', re(`${L}\\d+\\p{L}? (?:${CAP} ){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Boulevard|Blvd|Square|Court|Way|Place)${R}\\.?`, 'gu')],
    ['address', re(`${L}(?:${CAP} ){1,2}(?:[Ss]treet|[Aa]venue|[Rr]oad|[Ll]ane)${HOUSE}`, 'gu')],
    // «Код 4821», но не «код ошибки 500»
    ['token', re(`(?<=${L}(?:код|пин|пин-код|pin|otp|code|passcode)(?![^\\d\\n]{0,15}(?:ошиб|error|товар|статус|status|product))[^\\d\\n]{0,15}?)(?<!(?:error|status|product|http) (?:code|код)[^\\d]{0,8})\\d(?:[ -]?\\d){3,7}(?!\\d)`)],
  ];

  // «Телефон: …»: вид данных понятен из подписи
  const VALUE = {
    digits: /^[^\n,;]*?\d[\p{L}\d ()+./№-]*/u, name: /^\p{L}[\p{L}'’.-]*(?: \p{L}[\p{L}'’.-]*){0,3}/u, one: /^[^\s,;]+/, line: /^[^\n;]+/,
  };
  function findLabelled(s, cfg) {
    const out = [];
    for (const m of s.matchAll(/(?<=^|[\n.;,|(] ?)([^\n:;,|()]{2,40}): ?(?=\S)/g)) {
      const kind = fieldKind({ type: '', attrs: [], labels: [m[1]] }, cfg);
      if (!kind) continue;
      const start = m.index + m[0].length;
      const rest = s.slice(start);
      let v = '';
      if (['person', 'given', 'family', 'middle', 'holder'].includes(kind)) {
        v = rest.match(VALUE.name)?.[0] || '';
        while (v && isCommon(v.split(' ').at(-1))) v = v.split(' ').slice(0, -1).join(' ');
        if (v && (isCommon(v.split(' ')[0]) || !/^\p{Lu}/u.test(v))) v = '';
      } else if (kind === 'address') v = /^[^\n;]*(?:\d|\p{Lu})/u.test(rest) ? rest.match(VALUE.line)[0] : '';
      else if (kind === 'text') v = rest.match(VALUE.line)[0];
      else if (kind === 'secret' || kind === 'login') {
        v = rest.match(VALUE.one)[0];
        // «Пароль: обязательное поле» — подсказка, а не значение
        if (!/[\d_@.-]/.test(v) && (/^\S+ \p{L}/u.test(rest) || isCommon(v)) && !/[a-z][A-Z]/.test(v)) v = '';
      } else if (kind !== 'email') v = rest.match(VALUE.digits)?.[0].trimEnd() || '';
      if (v) out.push([start, start + v.length, kind === 'secret' ? 'token' : kind]);
    }
    return out;
  }

  // ---------- Единый поиск: им пользуются и тексты шагов, и скриншоты ----------

  const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const NAME_KINDS = ['person', 'holder', 'given', 'family', 'middle'];
  const NUMBER_KINDS = ['phone', 'document', 'snils', 'inn', 'account', 'card', 'token'];

  // Введённые раньше значения: имена ищем с падежами и транслитом, номера с любыми разделителями
  const prepared = new WeakMap();
  function prepare(cfg) {
    const known = cfg.known;
    if (!known?.length) return { rules: [], names: [] };
    if (prepared.has(known)) return prepared.get(known);
    const names = [];
    const rules = [];
    for (const { value, kind } of known) {
      const v = normalize(value).text.trim();
      if (!v) continue;
      if (NAME_KINDS.includes(kind) && !/\s/.test(v)) names.push({ kind, min: Math.min(v.length, 4), keys: nameKeys([v]) });
      const d = digits(v);
      if (NUMBER_KINDS.includes(kind) && d.length >= 4 && !/\p{L}/u.test(v)) rules.push([kind, new RegExp(`(?<!\\d)${[...d].join('[ ()./-]{0,3}')}(?!\\d)`, 'g')]);
      else rules.push([kind, new RegExp(`${L}${quote(v)}${R}`, v.length > 3 ? 'giu' : 'gu')]);
    }
    const result = { rules, names };
    prepared.set(known, result);
    return result;
  }

  const INVISIBLE = /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
  // Неразрывные пробелы, мягкие переносы и разные тире не должны прятать данные от поиска. at: место каждого символа в исходном тексте.
  function normalize(source) {
    if (/^[\x20-\x7e\u0400-\u045f«»№₽…]*$/.test(source) && !source.includes('  ')) return { text: source, at: null };
    let text = '';
    const at = [];
    for (let i = 0; i < source.length; i++) {
      let c = source[i];
      if (INVISIBLE.test(c)) continue;
      if (/\p{M}/u.test(c)) {
        const joinedChar = text && (text.at(-1) + c).normalize('NFC');
        if (joinedChar?.length === 1) text = text.slice(0, -1) + joinedChar;
        continue;
      }
      if (c === '\n') { if (text.endsWith(' ')) { text = text.slice(0, -1); at.pop(); } } else if (/\s/.test(c)) c = ' ';
      else if (/[\u2010-\u2015\u2212]/.test(c)) c = '-';
      else if (/[\uff01-\uff5e]/.test(c)) c = String.fromCharCode(c.charCodeAt(0) - 0xfee0);
      if (c === ' ' && /[ \n]$/.test(text)) continue;
      text += c;
      at.push(i);
    }
    return { text, at };
  }

  // Соседние элементы страницы часто склеены без пробела: «КураторБелов», «Телефон+7 912…»
  const GLUE = /(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{L})(?=\+\d)|(?<=\p{Ll})(?=\d)/gu;

  function detect(source, cfg = {}, pairs = !!cfg.strict) {
    if (source.length < 2 || !/[\p{L}\d]/u.test(source)) return [];
    const { text, at } = normalize(source);
    const known = prepare(cfg);
    const names = { names: known.names };
    const found = [];
    const apply = (s, rules, back) => {
      const hasDigit = /\d/.test(s);
      for (const [kind, rx, ok] of rules) {
        if (!hasDigit && NUMBER_KINDS.includes(kind) && kind !== 'token') continue;
        for (const m of s.matchAll(rx)) if (m[0] && (!ok || ok(m[0]))) found.push([back(m.index), back(m.index + m[0].length - 1) + 1, kind]);
      }
    };
    const search = (s, back) => {
      apply(s, [...known.rules, ...PATTERNS], back);
      // Имя могло перенестись на другую строку
      for (const v of s.includes('\n') ? [s, s.replace(/\n/g, ' ')] : [s]) for (const [a, b, kind] of findNames(v, names, pairs)) found.push([back(a), back(b - 1) + 1, kind]);
      for (const [a, b, kind] of findLabelled(s, cfg)) found.push([back(a), back(b - 1) + 1, kind]);
    };
    const same = (i) => i;
    apply(text, WHOLE, same);
    for (const m of text.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
      const start = m[0].indexOf('/', 8);
      if (start > 0 && url(m[0], { ...cfg, strict: false }) !== m[0] && new URL(m[0]).href === m[0]) found.push([m.index + start + 1, m.index + m[0].length, 'token']);
    }
    search(text, same);
    const whole = found.filter(([, , kind]) => kind === 'email' || kind === 'token');
    const cuts = [...text.matchAll(GLUE)].map((m) => m.index).filter((c) => !whole.some(([a, b]) => c > a && c < b));
    if (cuts.length) {
      const from = [];
      let cut = '';
      let next = 0;
      for (let i = 0; i < text.length; i++) {
        if (cuts[next] === i) { cut += ' '; from.push(i); next++; }
        cut += text[i];
        from.push(i);
      }
      search(cut, (i) => from[i]);
    }

    // Пересекающиеся находки сливаем, вид берём у самой длинной
    found.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    const merged = [];
    for (const [a, b, kind] of found) {
      const last = merged.at(-1);
      if (last && a < last.b) {
        last.b = Math.max(last.b, b);
        if (b - a > last.size) { last.kind = kind; last.size = b - a; }
      } else merged.push({ a, b, kind, size: b - a });
    }
    return merged.map(({ a, b, kind }) => ({ a: at ? at[a] : a, b: at ? at[b - 1] + 1 : b, kind }));
  }

  // Возвращает обезличенный текст, признак находки и самый длинный кусок без личных данных
  function scan(input, cfg = {}, pairs = !!cfg.strict) {
    // Невидимые символы направления письма могут исказить вид текста и кода, поэтому выбрасываем их всегда
    const source = String(input ?? '').replace(/[\u202a-\u202e\u2066-\u2069]/g, '');
    const found = detect(source, cfg, pairs);
    if (!found.length) return { hit: false, text: source, fragment: null };
    let text = '';
    let end = 0;
    const clear = [];
    for (const { a, b, kind } of found) {
      clear.push(source.slice(end, a));
      text += source.slice(end, a) + render(kind, cfg);
      end = b;
    }
    clear.push(source.slice(end));
    return {
      hit: true,
      text: text + source.slice(end),
      fragment: clear.flatMap((p) => p.split('\n')).map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).sort((x, y) => y.length - x.length)[0] || '',
    };
  }

  // Где именно в тексте личные данные: [начало, конец]
  const ranges = (text, cfg = {}, pairs = false) => detect(text, cfg, pairs || !!cfg.strict).map(({ a, b }) => [a, b]);
  // Строка таблицы или списка
  const row = (s, cfg) => scan(s, cfg, true).text;
  // В идентификаторах слова разделены дефисами и подчёркиваниями: user-ivan-petrov
  const slug = (s, cfg) => {
    const v = String(s ?? '');
    return !!v && (scan(v, cfg).hit || (/[-_.+]/.test(v) && scan(v.replace(/[-_.+]+/g, ' '), cfg).hit));
  };

  // ---------- Что вводят в поле ----------

  const AUTOCOMPLETE = {
    email: 'email', tel: 'phone', 'tel-national': 'phone', 'tel-local': 'phone', username: 'login', nickname: 'login', name: 'person',
    'given-name': 'given', 'family-name': 'family', 'additional-name': 'middle', bday: 'birth', 'bday-day': 'birth', 'bday-month': 'birth',
    'bday-year': 'birth', 'street-address': 'address', 'address-line1': 'address', 'address-line2': 'address', 'address-line3': 'address',
    'postal-code': 'zip', 'cc-name': 'holder',
  };
  const NOT_PERSON = /file|project|product|company|item|group|team|host|domain|category|task|назван|товар|проект|компани|групп|файл|папк|категори|задач/;
  const NOT_NAME = /\b(id|type|count|status|company|number|code|segment)\b|номер|код|тип|статус|компани|количеств|список|групп|отзыв|скидк|реквизит/;
  const FIELDS = [
    ['zip', /\bzip\b|postal|post ?code|почтов\S* (индекс|код)|пощенски код|^индекс$/],
    ['email', /e ?mail|почт[аыуе]|пошт[аиу]|имейл|емейл|мейл|мэйл|pochta|электронн\S* адрес/],
    ['phone', /phone|mobile|\btel\b|telefon|телефон|мобильн|мобилен|whats ?app|viber|^(тел|моб)$/],
    ['snils', /снилс|snils|social security/],
    ['inn', /(^|[^а-яё])(инн|егн|іпн)([^а-яё]|$)|рнокпп|\binn\b|tax ?id|\bssn\b|\begn\b/],
    ['document', /паспорт|passport|pasport|серия и номер|(номер|серия) (документа|полиса)|document ?(number|no)\b|водительск\S* удостоверен|driver s? ?licen|driver ?licen|лична карта|полис|госномер|license plate/],
    ['birth', /(дата|день|год|место) рожд|рожден\S* (дата|ден)|дата народж|birth|\bbday\b|\bdob\b|data rozhd/],
    ['account', /\biban\b|расч[её]тн\S* сч|р\/с|account ?(number|no)\b|номер сч[её]та|банков\S* сметка/],
    ['holder', /holder|имя на карте|держател/],
    ['family', /last ?name|sur ?name|family ?name|\bl ?name\b|familiya|familia|nachname|фамил|прізвищ/],
    ['middle', /middle ?name|patronymic|otchestvo|отчеств|презиме|по батькові/],
    ['login', /login|логин|user ?name|имя пользовател|потребителско име|ім.?я користувач|никнейм|nick ?name|telegram|телеграм|skype|instagram|\bvk\b|соцсет/],
    ['person', /full ?name|(^|[^а-яё])фио([^а-яё]|$)|ф\. ?и\. ?о|contact ?name|получател|recipient/],
    ['person', /менеджер|сотрудник|клиент|покупател|заказчик|пациент|врач|исполнител|ответственн|куратор|владел|\b(manager|employee|client|customer|patient|doctor|assignee|owner)\b/, NOT_NAME],
    ['given', /first ?name|given ?name|\bf ?name\b|vorname|prenom|\bimya\b/],
    ['given', /(^|[^а-яёіїє])(имя|име|ім.?я)([^а-яёіїє]|$)/, NOT_PERSON],
    ['person', /(^| )(your )?name( |$)/, NOT_PERSON],
    ['address', /address|адрес|adres|улица|вулиця|street|ulitsa|квартир|apartment|домофон|(^| )(дом|подъезд)( |$)/, /\b(url|ip|web|mac)\b|сайт|страниц|сервер/],
    ['text', /национальн|nationality|вероисповед|religion|диагноз|diagnos|зарплат|salary|(^| )(доход|income)( |$)|медицинск|медкарт/],
  ];
  const SECRET = /passw|\bpwd\b|secret|token|one time|\botp\b|\bpin\b|\bcvv|\bcvc|\bcsc\b|cc ?num|cc exp|cc csc|\bpan\b|card ?num|expir|passcode|passphrase|mnemonic|seed phrase|private ?key|api ?key|access ?key|verification code|confirm\S* code|security (code|answer)|sms ?code|\b(2fa|mfa|totp)\b|^code$|^код$|parol|парол|секрет|кодов\S* слов|контрольн\S* (слов|вопрос)|ключ (доступа|api)|(^|[^а-яё])пин([^а-яё]|$)|номер карты|срок действия|код из (смс|sms|письма)|код подтвержд/;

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

  // ---------- Адреса страниц ----------

  const SECRET_PARAM = /token|passw|pwd|secret|session|signature|assertion|saml|credential|api_?key|^(code|sig|sign|auth|key|otp|pin|cvv|cvc|sid|sess|jwt|ticket|state|nonce|hash|access|refresh|invite|jsessionid|phpsessid)$/i;
  const decodeOnce = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
  const decode = (s) => { const d = decodeOnce(s); return /%[0-9a-f]{2}/i.test(d) ? decodeOnce(d) : d; };
  // Длинная смесь букв разного регистра и цифр: ссылка для сброса пароля, ключ доступа
  const isRandom = (s) => s.length >= 16 && /^[\w.~-]+$/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s);

  function url(raw, cfg = {}) {
    let u;
    try { u = new URL(raw); } catch { return scan(raw, cfg).text; }
    if (u.username || u.password) { u.username = ''; u.password = ''; }
    const personal = (value) => { const v = decode(value); return isRandom(v) || slug(v, cfg); };
    const params = (query) => query.replace(/[^?&#]+/g, (pair) => {
      const i = pair.indexOf('=');
      if (i < 0) return personal(pair) ? '***' : pair;
      const key = decode(pair.slice(0, i));
      const v = pair.slice(i + 1);
      if (personal(pair.slice(0, i))) return '***';
      return v && (cfg.strict || SECRET_PARAM.test(key) || fieldKind({ attrs: [key], labels: [] }, cfg) || personal(v)) ? `${pair.slice(0, i)}=***` : pair;
    });
    // Имя пользователя в пути к файлу на диске
    const home = u.protocol === 'file:' ? (p) => p.replace(/(\/(?:home|users)\/)[^/]+/i, '$1***') : (p) => p;
    const path = (p) => home(p).split('/').map((part) => {
      const [name, ...matrix] = part.split(';');
      return [name && name !== '***' && personal(name) ? '***' : name, ...matrix.map(params)].join(';');
    }).join('/');
    const [base] = u.href.split(/[?#]/);
    const start = base.length - (u.pathname === '/' && !base.endsWith('/') ? 0 : u.pathname.length);
    const [hashPath, hashQuery] = u.hash.split(/\?(.*)/s);
    const hash = hashPath.includes('=') ? `#${params(hashPath.slice(1))}` : path(hashPath);
    return base.slice(0, start) + path(base.slice(start)) + params(u.search) + hash + (hashQuery ? `?${params(hashQuery)}` : '');
  }

  // ---------- Что запомнить из введённого ----------

  const MONTHS = [words('января февраля марта апреля мая июня июля августа сентября октября ноября декабря'), words('January February March April May June July August September October November December')];
  const PLAIN_LOGIN = /^(?:admin|administrator|test|tester|user|info|mail|support|hello|root|guest|demo|sales|qa|contact|office|noreply|no-reply)\d*$/i;

  // Дату на странице могут показать в любом виде
  function dateForms(v) {
    const m = v.match(/^(\d{4})-(\d\d)-(\d\d)$/) || v.match(/^(\d\d?)[./-](\d\d?)[./-](\d{4})$/);
    if (!m) return [v];
    const [y, mo, d] = m[1].length === 4 ? [m[1], +m[2], +m[3]] : [m[3], +m[2], +m[1]];
    const two = (n) => String(n).padStart(2, '0');
    const forms = [v, `${y}-${two(mo)}-${two(d)}`];
    for (const sep of ['.', '/', '-']) for (const [a, b] of [[d, mo], [mo, d]]) forms.push(`${two(a)}${sep}${two(b)}${sep}${y}`, `${a}${sep}${b}${sep}${y}`);
    if (MONTHS[0][mo - 1]) forms.push(`${d} ${MONTHS[0][mo - 1]} ${y}`, `${d} ${MONTHS[1][mo - 1]} ${y}`, `${MONTHS[1][mo - 1]} ${d}, ${y}`);
    return forms;
  }

  // Из значения личного поля делает слова, которые надо скрывать и дальше, например в «Здравствуйте, Анна»
  function toKnown(value, kind) {
    const v = value.trim();
    const all = [{ value: v, kind }];
    if (kind === 'email') { const login = v.split('@')[0]; if (login !== v && !PLAIN_LOGIN.test(login)) all.push({ value: login, kind: 'login' }); }
    if (kind === 'birth') all.push(...dateForms(v).map((d) => ({ value: d, kind })));
    if (['person', 'holder'].includes(kind)) all.push(...v.split(/\s+/).map((w) => ({ value: w, kind: 'given' })));
    const min = NAME_KINDS.includes(kind) ? 2 : ['login', 'text', 'zip', 'token'].includes(kind) ? 4 : 3;
    const seen = new Set();
    return all.filter((k) => k.value.length >= min && k.value.length <= 200 && !isCommon(k.value) && !seen.has(k.value) && seen.add(k.value));
  }

  globalThis.__tcMask = { ranges, row, slug, KINDS, fake, render, scan, fieldKind, url, toKnown };
})();
