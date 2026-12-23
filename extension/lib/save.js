// Собирает файлы тест-кейса и кладёт их туда, куда указано в настройках.
import { FORMATS } from './export.js';
import { getShot, loadFolder } from './db.js';
import { zip } from './zip.js';

const cleanName = (s) => s.replace(/[\u0000-\u001f\\/:*?"<>|~]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 80);
export const cleanFolder = (s) => s.split(/[\\/]+/).map(cleanName).filter(Boolean).join('/');

const two = (n) => String(n).padStart(2, '0');
export function defaultName(c) {
  const d = new Date(c.createdAt);
  return cleanName(c.title || '') ||
    `Тест-кейс ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}`;
}

const isDocument = (id) => FORMATS[id].type === 'case';
const stampOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`;

const folderName = (f, stamp = '') => `${f.base.replace(/Test$/, '')} Page Object ${stamp}`.trim();

// Что получится на выходе. RTF хранит скриншоты внутри, остальным форматам нужна папка рядом.
// Когда место спрашивает система, всё кладём в один архив, иначе окно выскочит на каждый снимок.
export function plan(c, formats, name, place) {
  const base = (id) => FORMATS[id].fileName?.(c) || cleanName(name || '') || defaultName(c);
  const list = formats.map((id) => ({ id, base: base(id), ext: FORMATS[id].ext }));
  const loose = c.steps.some((s) => s.shot) && formats.some((id) => isDocument(id) && !FORMATS[id].embeds);
  const zipped = place === 'ask' && (loose || formats.some((id) => FORMATS[id].files));
  if (zipped) return { list, loose, zipped, files: [`${base(formats[0])}.zip`] };
  return { list, loose, zipped, files: [...list.map((f) => (FORMATS[f.id].files ? `папка «${folderName(f)}»` : `${f.base}.${f.ext}`)), ...(loose ? ['папка со скриншотами'] : [])] };
}

export async function buildFiles(c, formats, name, place, options) {
  const { list, loose, zipped } = plan(c, formats, name, place);
  const shots = {};
  const stamp = stampOf(new Date());
  const folder = `${list[0].base} скриншоты ${stamp}`;
  if (formats.some(isDocument)) {
    for (const [i, s] of c.steps.entries()) {
      const blob = s.shot && await getShot(s.id);
      if (blob) shots[s.id] = { ...s.shot, bytes: new Uint8Array(await blob.arrayBuffer()), path: `${folder}/шаг-${two(i + 1)}.jpg` };
    }
  }
  const files = list.flatMap((f) => {
    const { mime, build, files: many } = FORMATS[f.id];
    if (!many) return [{ ...f, name: `${f.base}.${f.ext}`, mime, bytes: encode(build(c, shots, options)) }];
    // Имена классов менять нельзя, поэтому у каждого сохранения своя папка: браузер не допишет к файлу « (1)»
    return many(c, options).map((x, i) => ({ name: `${folderName(f, stamp)}/${x.name}`, mime, bytes: encode(x.text), extra: i > 0 }));
  });
  const images = loose ? Object.values(shots).map((s) => ({ name: s.path, mime: 'image/jpeg', bytes: s.bytes, extra: true })) : [];
  if (!zipped) return [...files, ...images];
  return [{ base: list[0].base, ext: 'zip', name: `${list[0].base}.zip`, mime: 'application/zip', bytes: zip([...files, ...images]) }];
}

const encode = (text) => new TextEncoder().encode(text);

export const wantedFormats = (s) => (s.purpose === 'auto' ? [s.caseFormat, s.autoFormat] : [s.caseFormat]);

export class SaveError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function toUrl({ bytes, mime }) {
  const type = /^text|json/.test(mime) ? `${mime};charset=utf-8` : mime;
  if (typeof URL.createObjectURL === 'function') return URL.createObjectURL(new Blob([bytes], { type }));
  // В service worker нет blob-ссылок
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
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
    const path = await finished(id);
    if (file.extra) await chrome.downloads.erase({ id }); // десятки снимков не должны забивать список загрузок
    return { id, path };
  } finally {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  }
}

async function write(folder, name, bytes) {
  const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await out.write(bytes);
  await out.close();
}

async function viaFolder(file, folder) {
  if (file.name.includes('/')) {
    const [dir, name] = file.name.split('/');
    await write(await folder.getDirectoryHandle(dir, { create: true }), name, file.bytes);
    return { path: `${folder.name}/${file.name}` };
  }
  for (let i = 0; ; i++) {
    const name = i ? `${file.base} (${i}).${file.ext}` : file.name;
    const exists = await folder.getFileHandle(name).then(() => true, (e) => { if (e.name === 'NotFoundError') return false; throw e; });
    if (exists) continue;
    await write(folder, name, file.bytes);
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
  return saved.filter((_, i) => !files[i].extra);
}
