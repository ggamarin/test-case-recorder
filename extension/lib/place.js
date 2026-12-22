// Выбор места и формата. Общий для настроек и окна сохранения.
import { formatsOf } from './export.js';
import { cleanFolder } from './save.js';
import { loadFolder, storeFolder } from './settings.js';

export const canPickFolder = typeof globalThis.showDirectoryPicker === 'function';

export function describePlace(s) {
  if (s.place === 'ask') return 'место спросит браузер';
  if (s.place === 'folder') return `папка «${s.folderName || 'не выбрана'}»`;
  return ['Загрузки', ...cleanFolder(s.subfolder).split('/').filter(Boolean)].join(' / ');
}

export function fillFormats(select, type, value) {
  select.replaceChildren(...formatsOf(type).map(([id, f]) => new Option(f.label, id, false, id === value)));
}

// root содержит радиокнопки name="place", поле subfolder и кнопку pickFolder
export function bindPlace(root, settings, onChange) {
  const $ = (id) => root.querySelector(`#${id}`);
  const radio = (value) => root.querySelector(`[name="place"][value="${value}"]`);
  let folderName = settings.folderName;
  radio(settings.place).checked = true;
  $('subfolder').value = settings.subfolder;
  $('folderRow').hidden = !canPickFolder;

  const read = () => ({ place: root.querySelector('[name="place"]:checked').value, subfolder: $('subfolder').value, folderName });
  const show = () => { $('folderName').textContent = folderName ? `«${folderName}»` : 'не выбрана'; };
  const pick = async () => {
    try {
      const folder = await showDirectoryPicker({ id: 'cases', mode: 'readwrite' });
      await storeFolder(folder);
      folderName = folder.name;
      radio('folder').checked = true;
    } catch (e) {
      if (e.name !== 'AbortError') throw e;
      if (!folderName) radio('downloads').checked = true;
    }
    show();
    onChange(read());
  };

  $('pickFolder').onclick = pick;
  root.addEventListener('change', async (e) => {
    if (e.target.name === 'place' && e.target.value === 'folder' && !(await loadFolder())) return pick();
    if (e.target.name === 'place') onChange(read());
  });
  $('subfolder').addEventListener('input', () => { radio('downloads').checked = true; onChange(read()); });
  show();
  return read;
}
