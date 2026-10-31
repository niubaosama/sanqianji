(() => {
  const DB_NAME = 'sanqianji-v02';
  let connection;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sanqian-data-v1') : null;
  function notify(kind) {
    document.dispatchEvent(new CustomEvent('sanqian-data-change', { detail: { kind, external: false } }));
    channel?.postMessage({ kind });
  }
  if (channel) channel.onmessage = e => document.dispatchEvent(new CustomEvent('sanqian-data-change', { detail: { ...e.data, external: true } }));
  function openDb() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      let blocked = false;
      req.onupgradeneeded = () => {
        for (const name of ['items', 'drafts', 'recovery']) {
          if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' });
        }
      };
      req.onblocked = () => { blocked = true; connection = null; reject(new Error('请刷新其他已打开的三千集页面后重试，旧数据仍保留。')); };
      req.onerror = () => { connection = null; reject(req.error); };
      req.onsuccess = () => {
        const db = req.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); connection = null; };
        resolve(db);
      };
    });
    return connection;
  }
  async function read(store, key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = key === undefined ? tx.objectStore(store).getAll() : tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error('读取被中止，请重试。'));
    });
  }
  async function write(store, action, value) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store)[action](value);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error('保存被中止，原数据仍保留。'));
      tx.onerror = () => reject(tx.error);
    });
    notify(store === 'drafts' ? 'draft' : 'content');
    return value;
  }
  async function snapshot() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['items', 'drafts'], 'readonly');
      const items = tx.objectStore('items').getAll(), drafts = tx.objectStore('drafts').getAll();
      tx.oncomplete = () => resolve({ records: items.result, drafts: drafts.result });
      tx.onabort = () => reject(tx.error || new Error('无法读取完整备份数据。'));
      tx.onerror = () => reject(tx.error);
    });
  }
  // 保存恢复前的状态、替换内容及草稿在同一事务内完成，失败整体回滚。
  async function replaceAll(records, drafts, previousPreferences) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['items', 'drafts', 'recovery'], 'readwrite');
      const items = tx.objectStore('items'), draftStore = tx.objectStore('drafts');
      const oldItems = items.getAll(), oldDrafts = draftStore.getAll();
      let remaining = 2;
      let failure;
      const ready = () => {
        if (--remaining) return;
        try {
        tx.objectStore('recovery').put({ id: 'before-restore', records: oldItems.result, drafts: oldDrafts.result, preferences: previousPreferences, createdAt: new Date().toISOString() });
        items.clear(); draftStore.clear();
        records.forEach(item => items.put(item));
        drafts.forEach(draft => draftStore.put(draft));
        } catch (error) { failure = error; tx.abort(); }
      };
      oldItems.onsuccess = ready; oldDrafts.onsuccess = ready;
      tx.oncomplete = resolve;
      tx.onabort = () => reject(failure || tx.error || new Error('恢复被中止，原内容已自动保留。'));
      tx.onerror = () => reject(tx.error);
    });
    notify('restore');
  }
  function merge(base, records, type) {
    const typed = records.filter(x => x.type === type);
    const byId = new Map(typed.map(x => [String(x.id), x]));
    const seedIds = new Set(base.map(x => String(x.id)));
    const seeds = base.filter(x => !byId.get(String(x.id))?.__deleted).map(x => {
      const record = byId.get(String(x.id));
      if (!record?.__override) return x;
      const { type: ignored, __override, __deleted, ...clean } = record;
      return { ...x, ...clean };
    });
    return [...seeds, ...typed.filter(x => !x.__deleted && !seedIds.has(String(x.id)))];
  }
  async function saveContent(item, draftId, expected) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['items', 'drafts'], 'readwrite');
      let failure;
      const save = () => {
        try { tx.objectStore('items').put(item); tx.objectStore('drafts').delete(draftId); }
        catch (error) { failure = error; tx.abort(); }
      };
      if (expected) {
        const current = tx.objectStore('items').get(item.id);
        current.onsuccess = () => {
          const stored = current.result;
          if ((!stored && !expected.seed) || stored?.__deleted || (stored?.updatedAt || '') !== expected.updatedAt) {
            failure = new Error('原内容已在其他页面修改或删除，草稿仍保留。请重新打开草稿另存。'); tx.abort();
          } else save();
        };
      } else save();
      tx.oncomplete = resolve;
      tx.onabort = () => reject(failure || tx.error || new Error('保存被中止，内容与草稿都保持原状态。'));
      tx.onerror = () => reject(tx.error);
    });
    notify('content');
  }
  window.SANQIAN_STORE = {
    getAll: () => read('items'), put: item => write('items', 'put', item), remove: id => write('items', 'delete', id), merge,
    getDraft: (id = 'composer:new') => read('drafts', id), getDrafts: () => read('drafts'), saveDraft: draft => write('drafts', 'put', draft),
    clearDraft: (id = 'composer:new') => write('drafts', 'delete', id), saveContent, snapshot, replaceAll,
    getRecovery: () => read('recovery', 'before-restore')
  };
})();
