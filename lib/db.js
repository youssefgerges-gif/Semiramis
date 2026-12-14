// Database layer. Production = SQL Server (mssql). Local testing = SQLite file with the same tables/data.
// All SQL in the app uses "?" placeholders; they are turned into @p0, @p1 ... for SQL Server.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const driver = process.env.DB_DRIVER || (process.env.DB_SERVER ? 'mssql' : 'sqlite');

const toText = (v) => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v;
};
const clean = (rows) => rows.map((r) => {
  const o = {};
  for (const k of Object.keys(r)) o[k] = toText(r[k]);
  return o;
});

/* ---------------- SQL Server ---------------- */
let mssql, poolPromise;
async function getPool() {
  if (!mssql) mssql = (await import('mssql')).default;
  if (!poolPromise) {
    const { DB_SERVER, DB_NAME, DB_USER, DB_PASSWORD, DB_PORT } = process.env;
    if (!DB_SERVER || !DB_NAME || !DB_USER || !DB_PASSWORD) throw new Error('DB_NOT_CONFIGURED');
    poolPromise = new mssql.ConnectionPool({
      server: DB_SERVER, database: DB_NAME, user: DB_USER, password: DB_PASSWORD,
      port: Number(DB_PORT || 1433),
      options: { encrypt: true, trustServerCertificate: true },
      pool: { max: 4, min: 0, idleTimeoutMillis: 30000 },
      connectionTimeout: 20000, requestTimeout: 30000,
    }).connect().catch((e) => { poolPromise = null; throw e; });
  }
  return poolPromise;
}
const numberParams = (sql) => { let i = 0; return sql.replace(/\?/g, () => '@p' + i++); };
async function mssqlRun(target, sql, params) {
  const req = target.request();
  params.forEach((v, i) => req.input('p' + i, v === undefined ? null : v));
  const r = await req.query(numberParams(sql));
  return { rows: clean(r.recordset || []), changes: (r.rowsAffected && r.rowsAffected[0]) || 0 };
}

/* ---------------- SQLite (testing only) ---------------- */
let sqlite;
async function getSqlite() {
  if (!sqlite) {
    const { DatabaseSync } = await import('node:sqlite');
    const file = process.env.SQLITE_FILE || path.join(here, '..', 'test', 'semiramis.sqlite');
    if (!fs.existsSync(file)) throw new Error('SQLITE_FILE_MISSING ' + file);
    sqlite = new DatabaseSync(file);
    sqlite.exec('PRAGMA foreign_keys=ON');
  }
  return sqlite;
}
async function sqliteRun(sql, params) {
  const db = await getSqlite();
  const st = db.prepare(sql);
  const p = params.map((v) => (v === undefined ? null : v));
  if (/^\s*select/i.test(sql)) return { rows: st.all(...p).map((r) => ({ ...r })), changes: 0 };
  const r = st.run(...p);
  return { rows: [], changes: Number(r.changes) };
}

/* ---------------- public API ---------------- */
export async function query(sql, params = []) {
  if (driver === 'mssql') return (await mssqlRun(await getPool(), sql, params)).rows;
  return (await sqliteRun(sql, params)).rows;
}
export async function run(sql, params = []) {
  if (driver === 'mssql') return (await mssqlRun(await getPool(), sql, params)).changes;
  return (await sqliteRun(sql, params)).changes;
}
// Transaction: the callback gets {query, run}. Anything thrown rolls back.
export async function transaction(fn) {
  if (driver === 'mssql') {
    const pool = await getPool();
    const trx = new mssql.Transaction(pool);
    await trx.begin();
    const t = {
      query: async (s, p = []) => (await mssqlRun(trx, s, p)).rows,
      run: async (s, p = []) => (await mssqlRun(trx, s, p)).changes,
    };
    try { const out = await fn(t); await trx.commit(); return out; }
    catch (e) { try { await trx.rollback(); } catch { /* ignore */ } throw e; }
  }
  const db = await getSqlite();
  db.exec('BEGIN');
  const t = {
    query: async (s, p = []) => (await sqliteRun(s, p)).rows,
    run: async (s, p = []) => (await sqliteRun(s, p)).changes,
  };
  try { const out = await fn(t); db.exec('COMMIT'); return out; }
  catch (e) { try { db.exec('ROLLBACK'); } catch { /* ignore */ } throw e; }
}
export async function nextId(t, table, col) {
  const r = await t.query(`SELECT MAX(${col}) AS m FROM ${table}`);
  return Number(r[0]?.m || 0) + 1;
}

// Turn a driver error into one of our friendly codes.
export function classify(e) {
  const msg = String(e?.message || e);
  const n = e?.number ?? e?.originalError?.info?.number;
  if (n === 547 || /FOREIGN KEY constraint/i.test(msg)) return 'FK';
  if (n === 2627 || n === 2601 || /UNIQUE constraint|PRIMARY KEY constraint|PRIMARY KEY must be unique|Violation of (PRIMARY|UNIQUE)/i.test(msg)) return 'UNIQUE';
  if (n === 515 || /NOT NULL constraint|Cannot insert the value NULL/i.test(msg)) return 'NULL';
  if (/DB_NOT_CONFIGURED/.test(msg)) return 'DB_NOT_CONFIGURED';
  if (n === 18456 || /Login failed/i.test(msg)) return 'DB_LOGIN';
  if (/ETIMEOUT|ESOCKET|ECONNREFUSED|ENOTFOUND|Failed to connect/i.test(msg)) return 'DB_CONNECT';
  return 'OTHER';
}
