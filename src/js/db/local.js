// Acesso ao SQLite local.
// - No aparelho: plugin cordova-sqlite-storage (arquivo notas.db no armazenamento do app).
// - No navegador (dev / testes e2e): sql.js (SQLite compilado para WASM) persistido no IndexedDB.
import { MIGRATIONS } from './schema.js';

let impl = null;

function cordovaImpl() {
  const db = window.sqlitePlugin.openDatabase({ name: 'notas.db', location: 'default' });
  const execute = (sql, params) => new Promise((resolve, reject) => {
    db.executeSql(sql, params, (rs) => {
      const rows = [];
      for (let i = 0; i < rs.rows.length; i++) rows.push(rs.rows.item(i));
      resolve({ rows, rowsAffected: rs.rowsAffected });
    }, reject);
  });
  return {
    execute,
    batch: (statements) => new Promise((resolve, reject) => db.sqlBatch(statements, resolve, reject)),
  };
}

export async function openDatabase() {
  if (impl) return;
  if (window.sqlitePlugin) impl = cordovaImpl();
  else impl = await (await import('./sqljs.js')).openSqlJs();
  await migrate();
}

async function migrate() {
  await impl.execute('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)', []);
  const { rows } = await impl.execute('SELECT version FROM schema_version', []);
  let version = rows[0]?.version ?? 0;
  if (!rows.length) await impl.execute('INSERT INTO schema_version (version) VALUES (0)', []);
  for (; version < MIGRATIONS.length; version++) {
    await impl.batch([...MIGRATIONS[version], ['UPDATE schema_version SET version = ?', [version + 1]]]);
  }
}

/** SELECT -> array de objetos */
export async function all(sql, params = []) {
  return (await impl.execute(sql, params)).rows;
}
export async function get(sql, params = []) {
  return (await all(sql, params))[0] || null;
}
/** INSERT/UPDATE/DELETE */
export async function run(sql, params = []) {
  return impl.execute(sql, params);
}
/** Várias instruções em uma transação: [[sql, params], ...] */
export async function batch(statements) {
  return impl.batch(statements.map((s) => (Array.isArray(s) ? s : [s, []])));
}
