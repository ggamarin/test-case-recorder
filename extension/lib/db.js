// IndexedDB: ссылка на выбранную папку и скриншоты. В storage.local такое не положить.
function store(name, mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('recorder', 2);
    open.onupgradeneeded = () => {
      for (const s of ['handles', 'shots']) if (!open.result.objectStoreNames.contains(s)) open.result.createObjectStore(s);
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      const tx = db.transaction(name, mode);
      const request = action(tx.objectStore(name));
      tx.oncomplete = () => { db.close(); resolve(request?.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

export const loadFolder = () => store('handles', 'readonly', (s) => s.get('folder'));
export const storeFolder = (handle) => store('handles', 'readwrite', (s) => s.put(handle, 'folder'));

export const getShot = (stepId) => store('shots', 'readonly', (s) => s.get(stepId));
export const putShot = (stepId, blob) => store('shots', 'readwrite', (s) => s.put(blob, stepId));
export const shotKeys = () => store('shots', 'readonly', (s) => s.getAllKeys());
export const deleteShots = (ids) => store('shots', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); });
