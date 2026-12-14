// Builds test/semiramis.sqlite from the SQL Server script (same tables, same data) for local testing.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
const sql = fs.readFileSync(fileURLToPath(new URL('../db/Semiramis_Online_DB.sql', import.meta.url)), 'utf8')
  .replace(/^DROP TABLE .*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^(CREATE TABLE|INSERT INTO)/gm, ';$1').replace(/^SELECT 'CURRENCIES'/m, ';SELECT \'CURRENCIES\'');
const file = fileURLToPath(new URL('../test/semiramis.sqlite', import.meta.url));
fs.rmSync(file, { force: true });
const db = new DatabaseSync(file);
db.exec('PRAGMA foreign_keys=ON');
db.exec(sql);
console.log(db.prepare('SELECT COUNT(*) n FROM EMPLOYEES').get());
db.close();