export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

export function parseCsvText(rawText: string): ParsedCsv {
  const text = (rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!text.trim()) {
    return { headers: [], rows: [] };
  }

  const records: string[][] = [];
  let row: string[] = [];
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
    throw new Error('Malformed CSV: unclosed quoted field');
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  while (records.length > 0 && records[records.length - 1].length === 1 && records[records.length - 1][0] === '') {
    records.pop();
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0];
  const colCount = headers.length;
  const rows = records.slice(1).map((r) => {
    const out = r.slice(0, colCount);
    while (out.length < colCount) out.push('');
    return out;
  });

  return { headers, rows };
}

function escapeCell(value: string): string {
  const str = value ?? '';
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeCsvText(headers: string[], rows: string[][]): string {
  if (!headers.length) return '';
  const colCount = headers.length;
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    const cells: string[] = [];
    for (let i = 0; i < colCount; i++) {
      cells.push(escapeCell(row[i] ?? ''));
    }
    lines.push(cells.join(','));
  }
  return lines.join('\n');
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
