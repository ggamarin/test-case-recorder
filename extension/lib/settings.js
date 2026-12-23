export const DEFAULTS = {
  purpose: 'case', // case: только тест-кейс, auto: тест-кейс и автотест
  caseFormat: 'txt',
  autoFormat: 'selenide',
  allure: false, // @Step у методов Page Object
  place: 'downloads', // downloads: папка внутри «Загрузок», folder: любая папка, ask: системное окно
  subfolder: 'Тест-кейсы',
  folderName: '',
  askAfterStop: false,
  shots: true,
  timing: true,
  maskStyle: 'fake', // fake: вымышленные данные, stub: заглушки вида [email]
  strict: false,
  hiddenFields: '',
};

export async function loadSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get('settings')).settings };
}

export async function saveSettings(patch) {
  await chrome.storage.local.set({ settings: { ...(await loadSettings()), ...patch } });
}

export const maskConfig = (s, known = []) => ({
  style: s.maskStyle, strict: s.strict, hiddenFields: s.hiddenFields.split('\n').map((l) => l.trim()).filter(Boolean), known,
});
