import assert from 'node:assert/strict';
import { exceptionsToCsv, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, parseCsv } from '../src/sample-data.js';

const header = 'date,location,item,sold_qty,recipe_qty,unit';
const valid = `${header}\n2026-12-08,04,Chicken thigh,128,0.25,kg\n`;

assert.equal(parseCsv(valid, 'sales').length, 1);
assert.throws(() => parseCsv('x'.repeat(MAX_IMPORT_BYTES + 1), 'sales'), /too large/);
assert.throws(() => parseCsv(`${header}\n2026-02-30,04,item,1,1,kg`, 'sales'), /valid YYYY-MM-DD/);
assert.throws(() => parseCsv(`${header}\n2026-12-08,04,item,-1,1,kg`, 'sales'), /between 0/);
assert.throws(() => parseCsv(`${header}\n2026-12-08,04,item,1000000001,1,kg`, 'sales'), /between 0/);
assert.throws(() => parseCsv(`${header},sold_qty\n2026-12-08,04,item,1,1,kg,1`, 'sales'), /exactly these columns/);
assert.throws(() => parseCsv(`${header}\n2026-12-08,04,item,1`, 'sales'), /number of values/);
assert.throws(() => parseCsv(`${header}\n${Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => '2026-12-08,04,item,1,1,kg').join('\n')}`, 'sales'), /at most/);

const csv = exceptionsToCsv([{ date: '2026-12-08', location: '04', item: '=HYPERLINK("https://bad.invalid")', expected: 1, actual: 2, variance: 1, variancePct: 100, unit: 'kg', reasons: [], reviewed: false }]);
assert.match(csv, /,"'=HYPERLINK/);

console.log('Input validation checks passed.');
