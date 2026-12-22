export const DEFAULTS = {
  purpose: 'case', // case: только тест-кейс, auto: тест-кейс и автотест
  caseFormat: 'txt',
  autoFormat: 'selenide',
  place: 'downloads', // downloads: папка внутри «Загрузок», folder: любая папка, ask: системное окно
  subfolder: 'Тест-кейсы',
  folderName: '',
  askAfterStop: false,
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

// Ссылку на выбранную папку можно хранить только в IndexedDB
function store(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('recorder', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handles');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('handles', mode);
      const request = action(tx.objectStore('handles'));
      tx.oncomplete = () => { open.result.close(); resolve(request.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
export const loadFolder = () => store('readonly', (s) => s.get('folder'));
export const storeFolder = (handle) => store('readwrite', (s) => s.put(handle, 'folder'));
