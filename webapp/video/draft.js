// One transactional IndexedDB draft. Store source files once, separately from edit history.
const database = new Promise((resolve, reject) => {
  const open = indexedDB.open('gxtt-video', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('draft');
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});

export async function loadDraft() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const store = db.transaction('draft').objectStore('draft');
    const get = store.get('project');
    get.onerror = () => reject(get.error);
    get.onsuccess = () => {
      const draft = get.result;
      if (!draft) return resolve(null);
      const files = draft.ids.map((id) => store.get(id));
      store.transaction.oncomplete = () =>
        resolve({ project: draft.project, files: files.map((f, i) => [draft.ids[i], f.result]) });
      store.transaction.onabort = () => reject(store.transaction.error);
    };
  });
}

export async function saveDraft(project, media) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('draft', 'readwrite');
    const store = tx.objectStore('draft');
    const keys = store.getAllKeys();
    const files = new Map(media);
    store.put({ project, ids: [...files.keys()] }, 'project');
    keys.onsuccess = () => {
      const stored = new Set(keys.result);
      for (const [id, m] of files) if (!stored.has(id)) store.put(m.file, id);
      for (const id of stored) if (id !== 'project' && !files.has(id)) store.delete(id);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
