import { Router } from 'express';
import { query } from '../db.js';
import { need, wrap, fail } from '../util.js';
import { describe, build, Bad, ROW_CAP, OPS, AGGS } from '../reports.js';

const r = Router();
r.use(need('Manager'));
r.get('/report/subjects', (_req, res) => res.json({ subjects: describe(), ops: OPS, aggs: AGGS, cap: ROW_CAP }));
r.post('/report/run', wrap(async (req, res) => {
  let b;
  try { b = build(req.body); } catch (e) { if (e.bad) fail(400, 'REPORT_SPEC', e.message, e.message); throw e; }
  const rows = await query(b.sql, b.params);
  const data = rows.slice(0, ROW_CAP).map((row) => b.out.map((_, i) => row['c' + i]));
  res.json({ columns: b.out, rows: data, total: rows.length, truncated: rows.length > ROW_CAP });
}));
export default r;
