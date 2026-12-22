// Собирает файлы тест-кейса и кладёт их туда, куда указано в настройках.
import { FORMATS } from './export.js';
import { loadFolder } from './settings.js';

const cleanName = (s) => s.replace(/[\u0000-\u001f\\/:*?"<>|~]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 80);
export const cleanFolder = (s) => s.split(/[\\/]+/).map(cleanName).filter(Boolean).join('/');

const two = (n) => String(n).padStart(2, '0');
export function defaultName(c) {
  const d = new Date(c.createdAt);
  return cleanName(c.title || '') ||
    `Тест-кейс ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}`;
}

export function buildFiles(c, formats, name) {
  return formats.map((id) => {
    const f = FORMATS[id];
    const base = f.fileName?.(c) || cleanName(name || '') || defaultName(c);
    return { base, ext: f.ext, name: `${base}.${f.ext}`, mime: f.mime, text: f.build(c) };
  });
}

export const wantedFormats = (s) => (s.purpose === 'auto' ? [s.caseFormat, s.autoFormat] : [s.caseFormat]);

export class SaveError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function toUrl(file) {
  if (typeof URL.createObjectURL === 'function') return URL.createObjectURL(new Blob([file.text], { type: `${file.mime};charset=utf-8` }));
  let bytes = '';
  for (const b of new TextEncoder().encode(file.text)) bytes += String.fromCharCode(b);
  return `data:${file.mime};charset=utf-8;base64,${btoa(bytes)}`; // в service worker нет blob-ссылок
}

function finished(id) {
  return new Promise((resolve, reject) => {
    const check = async () => {
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === 'complete') done(() => resolve(item.filename));
      else if (item?.state === 'interrupted') {
        done(() => reject(item.error === 'USER_CANCELED'
          ? new SaveError('cancelled', 'Сохранение отменено.') : new SaveError('failed', `Браузер не сохранил файл: ${item.error}.`)));
      }
    };
    const onChange = (d) => d.id === id && check();
    const done = (fn) => { chrome.downloads.onChanged.removeListener(onChange); fn(); };
    chrome.downloads.onChanged.addListener(onChange);
    check();
  });
}

async function viaDownloads(file, { place, subfolder }) {
  const folder = place === 'downloads' ? cleanFolder(subfolder) : '';
  const url = toUrl(file);
  try {
    const id = await chrome.downloads.download({
      url, filename: folder ? `${folder}/${file.name}` : file.name, saveAs: place === 'ask', conflictAction: 'uniquify',
    }).catch((e) => { throw /cancel/i.test(e.message) ? new SaveError('cancelled', 'Сохранение отменено.') : new SaveError('failed', `Браузер не сохранил файл: ${e.message}`); });
    return { id, path: await finished(id) };
  } finally {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  }
}

async function viaFolder(file, folder) {
  for (let i = 0; ; i++) {
    const name = i ? `${file.base} (${i}).${file.ext}` : file.name;
    const exists = await folder.getFileHandle(name).then(() => true, (e) => { if (e.name === 'NotFoundError') return false; throw e; });
    if (exists) continue;
    const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await out.write(file.text);
    await out.close();
    return { path: `${folder.name}/${name}` };
  }
}

export async function saveFiles(files, options) {
  const saved = [];
  if (options.place === 'folder') {
    const folder = await loadFolder();
    if (!folder) throw new SaveError('folder', 'Папка не выбрана.');
    if ((await folder.queryPermission({ mode: 'readwrite' })) !== 'granted') throw new SaveError('folder', 'Браузер просит заново разрешить доступ к папке.');
    try {
      for (const f of files) saved.push(await viaFolder(f, folder));
    } catch (e) {
      throw new SaveError('folder', `Не удалось записать в папку «${folder.name}»: ${e.message}`);
    }
  } else {
    for (const f of files) saved.push(await viaDownloads(f, options));
  }
  return saved;
}
