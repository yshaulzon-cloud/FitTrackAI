// Minimal RFC 4180 CSV reader for the food-source loaders (no dependency).
// Handles quoted fields, "" escapes, CR/LF line ends, a UTF-8 BOM, and non-UTF-8 files
// through TextDecoder (e.g. 'windows-1255' for Hebrew files; Node ships full ICU).
const fs = require('fs');

function parseCsv(text, { delimiter = ',' } = {}) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field !== '' || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

// Decodes a file. `encoding` is a TextDecoder label; 'auto' picks utf-8 when the bytes are
// valid UTF-8, else windows-1255 (the usual alternative for Israeli government CSVs).
function decodeFile(file, encoding = 'utf-8') {
  const buf = fs.readFileSync(file);
  if (encoding === 'auto') {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { encoding = 'windows-1255'; }
  }
  return new TextDecoder(encoding).decode(buf);
}

// Reads a CSV with a header row into objects keyed by the (trimmed) header names.
function readCsv(file, { encoding = 'utf-8', delimiter = ',' } = {}) {
  const rows = parseCsv(decodeFile(file, encoding), { delimiter });
  const head = rows.shift().map((h) => h.trim());
  return rows
    .filter((r) => !(r.length === 1 && r[0] === ''))
    .map((r) => Object.fromEntries(head.map((h, k) => [h, r[k] === undefined ? '' : r[k]])));
}

module.exports = { parseCsv, decodeFile, readCsv };
