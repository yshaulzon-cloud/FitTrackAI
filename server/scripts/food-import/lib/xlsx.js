// Minimal XLSX reader for the food-source loaders (no dependency): a ZIP central-directory
// reader + zlib inflate, then the workbook, shared-strings and sheet XML. Values only:
// no styles, formulas are read as their cached value. Enough for the BLS, CoFID and AFCD files.
const fs = require('fs');
const zlib = require('zlib');

function unzipEntries(buf) {
  // End of central directory record: signature 0x06054b50, within the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('xlsx: not a zip file (no end of central directory)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('xlsx: bad central directory');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    entries.set(name, { method, compSize, localOff });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const read = (name) => {
    const e = entries.get(name);
    if (!e) return null;
    const lp = e.localOff;
    if (buf.readUInt32LE(lp) !== 0x04034b50) throw new Error(`xlsx: bad local header for ${name}`);
    const start = lp + 30 + buf.readUInt16LE(lp + 26) + buf.readUInt16LE(lp + 28);
    const data = buf.subarray(start, start + e.compSize);
    if (e.method === 0) return data;
    if (e.method === 8) return zlib.inflateRawSync(data);
    throw new Error(`xlsx: unsupported compression ${e.method} for ${name}`);
  };
  return { names: [...entries.keys()], read };
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e];
  });
}

// Text of a <si> / <is> element: all <t> runs concatenated (rich text has several).
function textOf(xml) {
  let out = '';
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g;
  let m;
  while ((m = re.exec(xml))) out += m[1] ? unescapeXml(m[1]) : '';
  return out;
}

function colIndex(ref) {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

// Returns [{ name, rows }] where rows is an array of arrays of cell values (string | number | boolean | null).
// Empty cells are null. Numbers stay numbers, exactly as stored in the file.
function readXlsx(file, { sheets: only } = {}) {
  const zip = unzipEntries(fs.readFileSync(file));
  const txt = (n) => { const b = zip.read(n); return b ? b.toString('utf8') : null; };

  const shared = [];
  const sst = txt('xl/sharedStrings.xml');
  if (sst) { const re = /<si>([\s\S]*?)<\/si>/g; let m; while ((m = re.exec(sst))) shared.push(textOf(m[1])); }

  const rels = new Map();
  const relXml = txt('xl/_rels/workbook.xml.rels') || '';
  for (const m of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]+)"/.exec(m[0]); const target = /Target="([^"]+)"/.exec(m[0]);
    if (id && target) rels.set(id[1], target[1].replace(/^\/?(xl\/)?/, 'xl/'));
  }
  const wb = txt('xl/workbook.xml') || '';
  const list = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({
    name: unescapeXml(/name="([^"]*)"/.exec(m[0])[1]),
    target: rels.get(/r:id="([^"]+)"/.exec(m[0])[1]),
  }));

  const out = [];
  for (const s of list) {
    if (only && !only.includes(s.name)) continue;
    const xml = txt(s.target);
    if (xml === null) throw new Error(`xlsx: missing sheet part ${s.target}`);
    const rows = [];
    for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
      const attrs = rm[1] || rm[3] || '';
      const rNum = /\br="(\d+)"/.exec(attrs);
      const rowIdx = rNum ? Number(rNum[1]) - 1 : rows.length;
      const row = [];
      for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = cm[1];
        const ref = /\br="([A-Z]+)\d+"/.exec(a);
        const t = /\bt="([^"]+)"/.exec(a);
        const body = cm[2] || '';
        const v = /<v>([\s\S]*?)<\/v>/.exec(body);
        let val = null;
        const type = t ? t[1] : 'n';
        if (type === 's') val = v ? shared[Number(v[1])] : null;
        else if (type === 'inlineStr') val = textOf(body);
        else if (type === 'str') val = v ? unescapeXml(v[1]) : null;
        else if (type === 'b') val = v ? v[1] === '1' : null;
        else if (type === 'e') val = v ? `#ERR:${unescapeXml(v[1])}` : null;
        else val = v ? Number(v[1]) : null;
        row[ref ? colIndex(ref[1]) : row.length] = val;
      }
      for (let k = 0; k < row.length; k++) if (row[k] === undefined) row[k] = null;
      rows[rowIdx] = row;
    }
    for (let k = 0; k < rows.length; k++) if (rows[k] === undefined) rows[k] = [];
    out.push({ name: s.name, rows });
  }
  return out;
}

module.exports = { readXlsx, unzipEntries };
