const ShellCache = (() => {
  const DB_NAME = 'gua-shell-cache-v1';
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('bundles')) {
            db.createObjectStore('bundles', { keyPath: 'tripId' });
          }
          if (!db.objectStoreNames.contains('rpc')) {
            const rpcStore = db.createObjectStore('rpc', { keyPath: 'key' });
            rpcStore.createIndex('tripId', 'tripId', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_err) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function runTx(storeName, mode, operation) {
    return openDb().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const req = operation(store);
          if (!req) {
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(null);
            return;
          }
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => resolve(null);
        } catch (_err) {
          resolve(null);
        }
      });
    });
  }

  function getBundle(tripId) {
    if (!tripId) return Promise.resolve(null);
    return runTx('bundles', 'readonly', (store) => store.get(tripId));
  }

  function saveBundle(tripId, data) {
    if (!tripId || !data?.html) return Promise.resolve(null);
    return runTx('bundles', 'readwrite', (store) => store.put({
      tripId,
      title: data.title || '',
      html: data.html,
      updatedAt: data.updatedAt || '',
      cachedAt: Date.now(),
    }));
  }

  function rpcKey(tripId, fn, args) {
    return `${tripId}|${fn}|${JSON.stringify(args || [])}`;
  }

  function getRpc(key) {
    if (!key) return Promise.resolve(null);
    return runTx('rpc', 'readonly', (store) => store.get(key));
  }

  function saveRpc(key, tripId, result) {
    if (!key || !tripId) return Promise.resolve(null);
    return runTx('rpc', 'readwrite', (store) => store.put({
      key,
      tripId,
      result,
      cachedAt: Date.now(),
    }));
  }

  function clearTripRpc(tripId) {
    if (!tripId) return Promise.resolve(null);
    return openDb().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction('rpc', 'readwrite');
          const store = tx.objectStore('rpc');
          const index = store.index('tripId');
          const req = index.openCursor(IDBKeyRange.only(tripId));
          req.onsuccess = () => {
            const cursor = req.result;
            if (cursor) {
              cursor.delete();
              cursor.continue();
            }
          };
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(null);
        } catch (_err) {
          resolve(null);
        }
      });
    });
  }

  async function deleteTrip(tripId) {
    if (!tripId) return;
    await runTx('bundles', 'readwrite', (store) => store.delete(tripId));
    await clearTripRpc(tripId);
  }

  return {
    getBundle,
    saveBundle,
    rpcKey,
    getRpc,
    saveRpc,
    clearTripRpc,
    deleteTrip,
  };
})();
