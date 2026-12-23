import { loadSettings, saveSettings } from './lib/settings.js';
import { bindPlace, fillFormats } from './lib/place.js';
import { FORMATS } from './lib/export.js';

const $ = (id) => document.getElementById(id);
const settings = await loadSettings();

// Сохраняем по очереди, чтобы быстрые правки не затирали друг друга
let queue = Promise.resolve();
const save = (patch) => {
  queue = queue.then(() => saveSettings(patch)).then(
    () => { $('saved').textContent = 'Сохранено.'; },
    (e) => { $('saved').textContent = `Не удалось сохранить: ${e.message}`; },
  );
};

fillFormats($('caseFormat'), 'case', settings.caseFormat);
fillFormats($('autoFormat'), 'auto', settings.autoFormat);
for (const id of ['caseFormat', 'autoFormat']) $(id).onchange = () => { save({ [id]: $(id).value }); showAuto(); };

for (const name of ['purpose', 'maskStyle']) {
  for (const radio of document.getElementsByName(name)) {
    radio.checked = radio.value === settings[name];
    radio.addEventListener('change', () => { save({ [name]: radio.value }); showAuto(); });
  }
}
function showAuto() {
  const auto = document.querySelector('[name="purpose"]:checked').value === 'auto';
  $('autoRow').hidden = !auto;
  $('allureRow').hidden = !auto || !FORMATS[$('autoFormat').value].files;
}
showAuto();

for (const id of ['askAfterStop', 'strict', 'shots', 'timing', 'allure']) {
  $(id).checked = settings[id];
  $(id).onchange = () => save({ [id]: $(id).checked });
}
$('hiddenFields').value = settings.hiddenFields;
$('hiddenFields').oninput = () => save({ hiddenFields: $('hiddenFields').value });
bindPlace($('placeBox'), settings, save);
document.querySelector('form').onsubmit = (e) => e.preventDefault();
