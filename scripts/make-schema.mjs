// Reads the CREATE TABLE statements of db/Semiramis_Online_DB.sql and writes lib/schema.json
import fs from 'node:fs';
const sql = fs.readFileSync(new URL('../db/Semiramis_Online_DB.sql', import.meta.url), 'utf8');
const tables = {};
const re = /CREATE TABLE (\w+)\s*\(([\s\S]*?)\)\s*(?=CREATE TABLE|\/\*|$)/g;
let m;
while ((m = re.exec(sql))) {
  const name = m[1];
  const body = m[2];
  // split on commas that are not inside parentheses
  const parts = []; let depth = 0, cur = '';
  for (const ch of body) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  const t = { name, columns: [], pk: [], unique: [], fks: [] };
  for (const p of parts) {
    let x;
    if ((x = /^PRIMARY KEY\s*\(([^)]*)\)/i.exec(p))) t.pk = x[1].split(',').map(s => s.trim());
    else if ((x = /^UNIQUE\s*\(([^)]*)\)/i.exec(p))) t.unique.push(x[1].split(',').map(s => s.trim()));
    else if ((x = /^FOREIGN KEY\s*\((\w+)\)\s*REFERENCES\s*(\w+)\s*\((\w+)\)/i.exec(p))) t.fks.push({ col: x[1], table: x[2], refCol: x[3] });
    else if ((x = /^(\w+)\s+(INT|CHAR|VARCHAR|DECIMAL|DATE)(?:\(([^)]*)\))?(\s+NOT NULL)?/i.exec(p)))
      t.columns.push({ name: x[1], type: x[2].toUpperCase(), size: x[3] || null, notNull: !!x[4] });
    else throw new Error('cannot parse: ' + p);
  }
  for (const c of t.columns) c.pk = t.pk.includes(c.name);
  tables[name] = t;
}
if (Object.keys(tables).length !== 24) throw new Error('expected 24 tables, got ' + Object.keys(tables).length);
fs.writeFileSync(new URL('../lib/schema.json', import.meta.url), JSON.stringify(tables, null, 1));
console.log('tables:', Object.keys(tables).length, 'columns:', Object.values(tables).reduce((a, t) => a + t.columns.length, 0));
