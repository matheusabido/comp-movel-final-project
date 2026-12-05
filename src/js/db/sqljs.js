// Implementação de SQLite para o navegador (sql.js) com persistência em IndexedDB.
// Usada apenas fora do Cordova: no aparelho o app usa o plugin cordova-sqlite-storage.
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

const IDB_NAME = 'notas-sqljs';
const IDB_KEY = 'notas.db';

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function load() {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction('files').objectStore('files').get(IDB_KEY);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}
async function save(bytes) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put(bytes, IDB_KEY);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

export async function openSqlJs() {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const saved = await load();
  const db = saved ? new SQL.Database(saved) : new SQL.Database();
  let queue = Promise.resolve();
  const persist = () => { queue = queue.then(() => save(db.export())); return queue; };

  function exec(sql, params) {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params.map((p) => (p === undefined ? null : p)));
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return { rows, rowsAffected: db.getRowsModified() };
    } finally {
      stmt.free();
    }
  }
  const isWrite = (sql) => !/^\s*select/i.test(sql);

  return {
    async execute(sql, params) {
      const res = exec(sql, params);
      if (isWrite(sql)) await persist();
      return res;
    },
    async batch(statements) {
      db.exec('BEGIN');
      try {
        for (const [sql, params] of statements) exec(sql, params || []);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      await persist();
    },
  };
}
