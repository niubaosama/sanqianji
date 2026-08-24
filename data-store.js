(() => {
  const DB_NAME = 'sanqianji-v02';
  const STORE = 'items';
  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function getAll() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  async function put(item) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => reject(tx.error);
    });
  }
  async function remove(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }
  function merge(base, records, type) {
    const typed = (records || []).filter(x => x.type === type);
    const deleted = new Set(typed.filter(x => x.__deleted).map(x => String(x.id)));
    const overrides = new Map(typed.filter(x => x.__override && !x.__deleted).map(x => [String(x.id), x]));
    const seeds = (base || []).filter(x => !deleted.has(String(x.id))).map(x => {
      const o = overrides.get(String(x.id));
      if (!o) return x;
      const { type: _type, __override, __deleted, ...clean } = o;
      return { ...x, ...clean };
    });
    const additions = typed.filter(x => !x.__override && !x.__deleted);
    return [...seeds, ...additions];
  }
  window.SANQIAN_STORE = { getAll, put, remove, merge };
})();
