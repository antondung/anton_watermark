// Each project owns its media IDs. Keep the original 'project' key for existing drafts.
const database = new Promise((resolve, reject) => {
  const open = indexedDB.open('gxtt-video', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('draft');
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});

export async function listDrafts() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const get = db.transaction('draft').objectStore('draft').get('catalog');
    get.onsuccess = () => resolve(get.result || []);
    get.onerror = () => reject(get.error);
  });
}

export async function loadDraft(id) {
  id ??= (await listDrafts())[0]?.id ?? 'project';
  const db = await database;
  return new Promise((resolve, reject) => {
    const store = db.transaction('draft').objectStore('draft');
    const get = store.get(id);
    get.onerror = () => reject(get.error);
    get.onsuccess = () => {
      const draft = get.result;
      if (!draft) return resolve(null);
      const files = draft.ids.map((id) => store.get(id));
      store.transaction.oncomplete = () =>
        resolve({ id, project: draft.project, files: files.map((f, i) => [draft.ids[i], f.result]) });
      store.transaction.onabort = () => reject(store.transaction.error);
    };
  });
}

export async function saveDraft(project, media, id = 'project') {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('draft', 'readwrite');
    const store = tx.objectStore('draft');
    const previous = store.get(id);
    const catalog = store.get('catalog');
    const files = new Map(media);
    store.put({ project, ids: [...files.keys()] }, id);
    const entry = { id, name: project.name, time: Date.now() };
    catalog.onsuccess = () =>
      store.put([entry, ...(catalog.result || []).filter((item) => item.id !== id)], 'catalog');
    previous.onsuccess = () => {
      const stored = new Set(previous.result?.ids);
      for (const [id, m] of files) if (!stored.has(id)) store.put(m.file, id);
      for (const id of stored) if (!files.has(id)) store.delete(id);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function deleteDraft(id) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('draft', 'readwrite');
    const store = tx.objectStore('draft');
    const catalog = store.get('catalog');
    catalog.onsuccess = () => {
      if (!catalog.result?.some((entry) => entry.id === id)) return;
      const draft = store.get(id);
      draft.onsuccess = () => {
        for (const key of draft.result?.ids || []) store.delete(key);
        store.delete(id);
        store.put(
          catalog.result.filter((entry) => entry.id !== id),
          'catalog',
        );
      };
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
