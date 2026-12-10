export const SAMPLE_DATA = {
  sales: [
    { date: '2026-12-08', location: '04', item: 'Chicken thigh', sold_qty: 128, recipe_qty: 0.25, unit: 'kg' },
    { date: '2026-12-08', location: '02', item: 'Mozzarella', sold_qty: 60, recipe_qty: 0.3, unit: 'kg' },
    { date: '2026-12-08', location: '01', item: 'Roma tomatoes', sold_qty: 280, recipe_qty: 0.09, unit: 'kg' },
    { date: '2026-12-08', location: '03', item: 'Cooking oil', sold_qty: 95, recipe_qty: 0.095, unit: 'L' },
    { date: '2026-12-08', location: '04', item: 'Parmesan', sold_qty: 80, recipe_qty: 0.08, unit: 'kg' },
  ],
  stock: [
    { date: '2026-12-08', location: '04', item: 'Chicken thigh', opening_qty: 14, closing_qty: 1.5, unit: 'kg' },
    { date: '2026-12-08', location: '02', item: 'Mozzarella', opening_qty: 7, closing_qty: 3.5, unit: 'kg' },
    { date: '2026-12-08', location: '01', item: 'Roma tomatoes', opening_qty: 8, closing_qty: 1.3, unit: 'kg' },
    { date: '2026-12-08', location: '03', item: 'Cooking oil', opening_qty: 4, closing_qty: 0.4, unit: 'L' },
    { date: '2026-12-08', location: '04', item: 'Parmesan', opening_qty: 3.5, closing_qty: 2, unit: 'kg' },
  ],
  deliveries: [
    { date: '2026-12-08', location: '04', item: 'Chicken thigh', received_qty: 24, invoice_qty: 22, unit: 'kg' },
    { date: '2026-12-08', location: '02', item: 'Mozzarella', received_qty: 12, invoice_qty: 12, unit: 'kg' },
    { date: '2026-12-08', location: '01', item: 'Roma tomatoes', received_qty: 21, invoice_qty: 21, unit: 'kg' },
    { date: '2026-12-08', location: '03', item: 'Cooking oil', received_qty: 7.5, invoice_qty: 7.5, unit: 'L' },
    { date: '2026-12-08', location: '04', item: 'Parmesan', received_qty: 6, invoice_qty: 6, unit: 'kg' },
  ],
};

export const CSV_TEMPLATES = {
  sales: 'date,location,item,sold_qty,recipe_qty,unit\n2026-12-08,04,Chicken thigh,128,0.25,kg\n',
  stock: 'date,location,item,opening_qty,closing_qty,unit\n2026-12-08,04,Chicken thigh,14,1.5,kg\n',
  deliveries: 'date,location,item,received_qty,invoice_qty,unit\n2026-12-08,04,Chicken thigh,24,22,kg\n',
};

const normalize = value => String(value ?? '').trim().toLowerCase().replace(/^location\s+/, '');
const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const itemKey = row => [normalize(row.date), normalize(row.location), normalize(row.item)].join('::');
export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_BYTES = 512 * 1024;
const MAX_QUANTITY = 1_000_000_000;

export function calculateExceptions(data, threshold = 8) {
  const rows = new Map();
  const getRow = source => {
    const key = itemKey(source);
    if (!rows.has(key)) {
      rows.set(key, {
        id: key,
        date: String(source.date ?? '').trim(),
        location: String(source.location ?? '').trim(),
        item: String(source.item ?? '').trim(),
        sales: [], stock: null, deliveries: [], units: new Set(),
      });
    }
    return rows.get(key);
  };

  data.sales.forEach(row => {
    const match = getRow(row);
    match.sales.push(row);
    match.units.add(normalize(row.unit));
  });
  data.stock.forEach(row => {
    const match = getRow(row);
    match.stock = match.stock ? {
      ...row,
      opening_qty: number(match.stock.opening_qty) + number(row.opening_qty),
      closing_qty: number(match.stock.closing_qty) + number(row.closing_qty),
    } : row;
    match.units.add(normalize(row.unit));
  });
  data.deliveries.forEach(row => {
    const match = getRow(row);
    match.deliveries.push(row);
    match.units.add(normalize(row.unit));
  });

  return [...rows.values()].map(row => {
    const salesQty = row.sales.reduce((sum, sale) => sum + number(sale.sold_qty), 0);
    const expected = row.sales.reduce((sum, sale) => sum + number(sale.sold_qty) * number(sale.recipe_qty), 0);
    const delivered = row.deliveries.reduce((sum, delivery) => sum + number(delivery.received_qty), 0);
    const invoice = row.deliveries.reduce((sum, delivery) => sum + number(delivery.invoice_qty), 0);
    const unitMismatch = row.units.size > 1;
    const actual = row.stock ? number(row.stock.opening_qty) + delivered - number(row.stock.closing_qty) : null;
    const variance = actual === null || unitMismatch ? null : actual - expected;
    const variancePct = actual === null || unitMismatch ? null : expected === 0 ? (actual === 0 ? 0 : 100) : variance / expected * 100;
    const receiptMismatch = row.deliveries.length > 0 && Math.abs(delivered - invoice) > 0.5;
    const missing = [];
    if (!row.sales.length) missing.push('sales');
    if (!row.stock) missing.push('stock count');
    if (!row.deliveries.length) missing.push('delivery record');
    const reasons = [];
    if (missing.length) reasons.push(`Missing ${missing.join(' and ')} record${missing.length > 1 ? 's' : ''}`);
    if (unitMismatch) reasons.push('Units do not match across records');
    if (variancePct !== null && Math.abs(variancePct) >= threshold) reasons.push(`Usage differs from sales estimate by ${Math.abs(variancePct).toFixed(1)}%`);
    if (receiptMismatch) reasons.push(`Received quantity differs from invoiced quantity by ${Math.abs(delivered - invoice).toFixed(1)} ${row.stock?.unit ?? row.sales[0]?.unit ?? ''}`.trim());
    return {
      ...row,
      units: [...row.units],
      expected,
      salesQty,
      recipeQty: salesQty ? expected / salesQty : 0,
      actual,
      delivered,
      invoice,
      variance,
      variancePct,
      receiptMismatch,
      missing,
      unitMismatch,
      reasons,
      flagged: reasons.length > 0,
      unit: row.stock?.unit ?? row.sales[0]?.unit ?? row.deliveries[0]?.unit ?? '',
      salesRows: row.sales.length,
      deliveryRows: row.deliveries.length,
      stockRow: row.stock,
    };
  }).filter(row => row.flagged).sort((a, b) => Math.abs(b.variancePct ?? 100) - Math.abs(a.variancePct ?? 100));
}

export function parseCsv(text, sourceType) {
  if (typeof text !== 'string' || text.length > MAX_IMPORT_BYTES || text.includes('\0')) throw new Error('This CSV is too large or is not plain text.');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      row.push(field.trim()); field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some(Boolean)) {
        rows.push(row);
        if (rows.length > MAX_IMPORT_ROWS + 1) throw new Error(`A CSV can contain at most ${MAX_IMPORT_ROWS} data rows.`);
      }
      row = []; field = '';
    } else field += char;
  }
  row.push(field.trim());
  if (row.some(Boolean)) {
    rows.push(row);
    if (rows.length > MAX_IMPORT_ROWS + 1) throw new Error(`A CSV can contain at most ${MAX_IMPORT_ROWS} data rows.`);
  }
  if (quoted) throw new Error('This CSV has an unclosed quotation mark.');
  if (rows.length < 2) throw new Error('Add a header row and at least one data row.');

  const headers = rows[0].map(header => header.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  const required = {
    sales: ['date', 'location', 'item', 'sold_qty', 'recipe_qty', 'unit'],
    stock: ['date', 'location', 'item', 'opening_qty', 'closing_qty', 'unit'],
    deliveries: ['date', 'location', 'item', 'received_qty', 'invoice_qty', 'unit'],
  }[sourceType];
  if (!required) throw new Error('Choose a supported CSV type.');
  if (new Set(headers).size !== headers.length || headers.length !== required.length || required.some(header => !headers.includes(header))) {
    throw new Error(`Use exactly these columns: ${required.join(', ')}.`);
  }

  const parsed = rows.slice(1).map((values, index) => {
    if (values.length !== headers.length) throw new Error(`Row ${index + 2}: the number of values does not match the header.`);
    const record = Object.fromEntries(headers.map((header, column) => [header, values[column] ?? '']));
    for (const fieldName of ['date', 'location', 'item', 'unit']) {
      if (!String(record[fieldName] ?? '').trim()) throw new Error(`Row ${index + 2}: ${fieldName} is required.`);
    }
    const parsedDate = new Date(`${record.date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date) || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== record.date) {
      throw new Error(`Row ${index + 2}: date must be a valid YYYY-MM-DD date.`);
    }
    for (const [fieldName, max] of [['location', 100], ['item', 120], ['unit', 20]]) {
      if (record[fieldName].length > max) throw new Error(`Row ${index + 2}: ${fieldName} is too long.`);
    }
    for (const fieldName of required.filter(header => !['date', 'location', 'item', 'unit'].includes(header))) {
      if (record[fieldName] === '' || !Number.isFinite(Number(record[fieldName])) || Number(record[fieldName]) < 0 || Number(record[fieldName]) > MAX_QUANTITY) {
        throw new Error(`Row ${index + 2}: ${fieldName} must be between 0 and ${MAX_QUANTITY}.`);
      }
      record[fieldName] = Number(record[fieldName]);
    }
    return Object.fromEntries(required.map(header => [header, record[header]]));
  });
  return parsed;
}

export function exceptionsToCsv(exceptions) {
  const headers = ['date', 'location', 'item', 'expected_use', 'recorded_use', 'variance', 'variance_percent', 'unit', 'reasons', 'review_status'];
  const escape = value => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const lines = exceptions.map(row => [row.date, row.location, row.item, row.expected ?? '', row.actual ?? '', row.variance ?? '', row.variancePct?.toFixed(1) ?? '', row.unit, row.reasons.join('; '), row.reviewed ? 'reviewed' : 'open'].map(escape).join(','));
  return [headers.join(','), ...lines].join('\r\n');
}
