import { loadFolder } from './lib/db.js';
import { loadSettings, saveSettings } from './lib/settings.js';
import { buildFiles, defaultName, plan, saveFiles } from './lib/save.js';
import { bindPlace, describePlace, fillFormats } from './lib/place.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const key = `case:${query.get('case')}`;
const settings = await loadSettings();
const testCase = (await chrome.storage.local.get(key))[key];

$('reason').textContent = testCase ? query.get('reason') || '' : 'Тест-кейс не найден: возможно, его уже удалили.';
$('form').querySelector('[type=submit]').disabled = !testCase;
$('name').value = testCase ? defaultName(testCase) : '';
fillFormats($('caseFormat'), 'case', settings.caseFormat);
fillFormats($('autoFormat'), 'auto', settings.autoFormat);
$('withAuto').checked = settings.purpose === 'auto';
$('askAfterStop').checked = settings.askAfterStop;
$('askAfterStop').onchange = () => saveSettings({ askAfterStop: $('askAfterStop').checked });

const place = bindPlace($('placeBox'), settings, preview);
const chosen = () => [testCase, [$('caseFormat').value, ...($('withAuto').checked ? [$('autoFormat').value] : [])], $('name').value, place().place];

function preview() {
  $('autoRow').hidden = !$('withAuto').checked;
  if (!testCase) return;
  const where = place();
  $('paths').replaceChildren(...plan(...chosen()).files.map((name) => {
    const li = document.createElement('li');
    li.textContent = where.place === 'ask' ? `${name} (${describePlace(where)})` : `${describePlace(where)} / ${name}`;
    return li;
  }));
}

$('form').addEventListener('input', preview);
$('form').addEventListener('change', preview);
$('cancel').onclick = () => window.close();
$('form').onsubmit = async (e) => {
  e.preventDefault();
  const button = e.submitter;
  button.disabled = true;
  try {
    const where = place();
    if (where.place === 'folder') await (await loadFolder())?.requestPermission({ mode: 'readwrite' });
    const saved = await saveFiles(await buildFiles(...chosen(), settings), where);
    await chrome.storage.session.set({ lastSave: { at: Date.now(), saved } });
    window.close();
  } catch (err) {
    $('reason').textContent = err.message;
    button.disabled = false;
  }
};
preview();
$('name').select();
