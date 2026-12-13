const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB cap per app-scoped CSV file
const MAX_ROWS = 5000;
const MAX_COLS = 100;

/**
 * Sanitize a user-provided CSV name so it stays strictly an app-scoped label
 * (no path separators, traversal segments, or control characters).
 */
export function sanitizeCsvName(rawName) {
  if (typeof rawName !== 'string') return '';
  let name = rawName.replace(/[\x00-\x1F\x7F]/g, '').trim();
  // Strip any path-like prefixes if someone pasted a path
  name = name.replace(/^.*[/\\]/, '').replace(/\.\./g, '').trim();
  if (!name) return '';
  if (!/\.csv$/i.test(name)) {
    name = `${name}.csv`;
  }
  return name.slice(0, 120);
}

/**
 * Parse RFC 4180 CSV text into { headers, rows }.
 * Throws an Error with `status = 400` on unclosed quotes or size limit violations.
 */
export function parseCsv(rawText) {
  if (rawText === null || rawText === undefined) {
    return { headers: [], rows: [] };
  }
  if (typeof rawText !== 'string') {
    const err = new Error('CSV content must be a string');
    err.status = 400;
    throw err;
  }
  if (Buffer.byteLength(rawText, 'utf8') > MAX_CSV_BYTES) {
    const err = new Error('CSV content exceeds the 2 MB application limit');
    err.status = 400;
    throw err;
  }

  // Strip UTF-8 BOM and normalize line endings
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!text.trim()) {
    return { headers: [], rows: [] };
  }

  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    const err = new Error('Malformed CSV: unclosed quoted field');
    err.status = 400;
    throw err;
  }

  // Push trailing record if there is content or a trailing comma
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  // Drop trailing completely empty line if present
  while (records.length > 0 && records[records.length - 1].length === 1 && records[records.length - 1][0] === '') {
    records.pop();
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].map((h) => String(h ?? ''));
  if (headers.length > MAX_COLS) {
    const err = new Error(`CSV exceeds maximum of ${MAX_COLS} columns`);
    err.status = 400;
    throw err;
  }

  const dataRows = records.slice(1);
  if (dataRows.length > MAX_ROWS) {
    const err = new Error(`CSV exceeds maximum of ${MAX_ROWS} rows`);
    err.status = 400;
    throw err;
  }

  const colCount = headers.length;
  const rows = dataRows.map((r) => {
    const normalized = r.slice(0, colCount).map((cell) => String(cell ?? ''));
    while (normalized.length < colCount) normalized.push('');
    return normalized;
  });

  return { headers, rows };
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serialize { headers, rows } into canonical RFC 4180 CSV text.
 */
export function serializeCsv(headers, rows = []) {
  if (!Array.isArray(headers) || headers.length === 0) {
    return '';
  }
  const colCount = headers.length;
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    const cells = [];
    for (let i = 0; i < colCount; i++) {
      cells.push(escapeCsvCell(Array.isArray(row) ? row[i] : ''));
    }
    lines.push(cells.join(','));
  }
  return lines.join('\n');
}

/**
 * Normalize either structured { headers, rows } or raw { content } into canonical CSV state.
 */
export function normalizeCsvPayload({ headers, rows, content }) {
  if (Array.isArray(headers)) {
    if (headers.length > MAX_COLS) {
      const err = new Error(`CSV exceeds maximum of ${MAX_COLS} columns`);
      err.status = 400;
      throw err;
    }
    const cleanHeaders = headers.map((h) => String(h ?? ''));
    const safeRows = Array.isArray(rows) ? rows : [];
    if (safeRows.length > MAX_ROWS) {
      const err = new Error(`CSV exceeds maximum of ${MAX_ROWS} rows`);
      err.status = 400;
      throw err;
    }
    const cleanRows = safeRows.map((r) => {
      const arr = Array.isArray(r) ? r : [];
      const out = [];
      for (let i = 0; i < cleanHeaders.length; i++) {
        out.push(arr[i] === null || arr[i] === undefined ? '' : String(arr[i]));
      }
      return out;
    });
    const serialized = serializeCsv(cleanHeaders, cleanRows);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_CSV_BYTES) {
      const err = new Error('CSV content exceeds the 2 MB application limit');
      err.status = 400;
      throw err;
    }
    return {
      headers: cleanHeaders,
      rows: cleanRows,
      content: serialized,
      rowCount: cleanRows.length,
      colCount: cleanHeaders.length
    };
  }

  const parsed = parseCsv(content ?? '');
  const serialized = serializeCsv(parsed.headers, parsed.rows);
  return {
    headers: parsed.headers,
    rows: parsed.rows,
    content: serialized,
    rowCount: parsed.rows.length,
    colCount: parsed.headers.length
  };
}
