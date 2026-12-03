// Loader for the German food composition database BLS 4.0 (Bundeslebensmittelschlüssel,
// Max Rubner-Institut, December 2025, CC BY 4.0). Pure: folder of the extracted download -> rows
// in the shared format of lib/row.js. Values are copied exactly as published; see docs/food-sources.md
// section 3 for the definitions (quoted from BLS_4_0_Dokumentation_DE.pdf with page numbers).
//
// File layout (Dokumentation p. 5, section 2.2): column A "BLS Code", B "Lebensmittelbezeichnung"
// (German name), C "Food name" (English name, published by BLS itself), then for each of the 138
// nutrients three columns: value "<CODE> <name> [<unit>/100g]", "<CODE> Datenherkunft" (origin
// category, section 4.2) and "<CODE> Referenz" (source citation). The 418th column, "Hinweis", holds
// a free-text remark on 4 foods. All values are per 100 g edible portion (p. 22, section 7.2).
//
// Cell markers (p. 17, section 4.4): "-" = missing value, "TR" = trace, "<LOQ" / "<LOD" = below the
// limit of quantification / detection. All of them become null here (never 0); TR and <LOQ/<LOD
// are named in the row's notes. A published 0 (e.g. origin "Logische Null") stays 0.
const path = require('path');
const { readXlsx } = require('./lib/xlsx');
const { totalCarbs, makeRow } = require('./lib/row');
const { sourceDir } = require('./lib/sources');

const DATA_FILE = 'BLS_4_0_Daten_2025_DE.xlsx';

const SOURCE = {
  db: 'bls',
  version: '4.0',
  name: 'Bundeslebensmittelschlüssel (BLS) Version 4.0',
  publisher: 'Max Rubner-Institut',
  url: 'https://blsdb.de/download',
  licence: 'CC BY 4.0',
  citation: 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 - Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0',
  file: DATA_FILE,
  // CHO "Kohlenhydrate, verfügbar" = SUGAR + STARCH + OLSAC + POLYL (Dokumentation p. 18, 5.3).
  carbsBasis: 'available',
  // ENERCC is "immer berechnet" with the EU 1169/2011 factors (p. 7, 3.2; p. 18, 5.2).
  kcalBasis: 'bls:ENERCC',
  // FIBT = FIBHMW + FIBLMW (p. 18-19, 5.4). The analytical method is not stated in the PDF;
  // it is from the BLS FAQ (blsdb.de/faq, question 18).
  fiberMethod: 'Codex 2009 (AOAC 991.43/2011.25)',
  // No edible-portion / waste column: values already refer to the edible part (p. 22, 7.2).
  edible: null,
};

// Our field -> BLS component code and the unit its header must carry.
const FIELDS = {
  kcal: ['ENERCC', 'kcal'],
  protein: ['PROT625', 'g'],
  fat: ['FAT', 'g'],
  cho: ['CHO', 'g'],
  fiber: ['FIBT', 'g'],
  sugars: ['SUGAR', 'g'],
  satFat: ['FASAT', 'g'],
  sodium: ['NA', 'mg'], // header "NA Natrium [mg/100g]": already mg, no conversion
  alcohol: ['ALC', 'g'],
  water: ['WATER', 'g'],
  kJ: ['ENERCJ', 'kJ'],
  olsac: ['OLSAC', 'g'],
};
// Components whose origin/reference go into derivedFrom.
const PROVENANCE = ['ENERCC', 'PROT625', 'FAT', 'CHO', 'FIBT'];

// Published non-numeric markers (Dokumentation p. 17, 4.4) other than "-" (missing).
const MARKERS = {
  TR: 'TR (Spuren, trace)',
  '<LOQ': '<LOQ (below limit of quantification)',
  '<LOD': '<LOD (below limit of detection)',
  '<LOD or <LOQ': '<LOD or <LOQ (below limit of detection or quantification)',
};

// Erratum BLS 4.0 (Stand August 2026), section 6 and Anhang 7.7: "Sardelle roh" (T104100) has a
// fat value that is too high; the erratum gives no replacement value (only a 2.3-6.3 g range), so
// nothing is changed, the affected rows only get a note. T104100 plus its 16 derived entries.
const ERRATUM_SARDELLE = new Set(['T104100', 'T104162', 'T104172', 'T104182', 'T104400', 'T104702',
  'T860100', 'W278400', 'X295460', 'X328453', 'X3A7030', 'X702233', 'X740833', 'X740862',
  'X912363', 'X915113', 'X915233']);

function columns(header) {
  const byCode = new Map();
  header.forEach((h, i) => {
    const m = /^(\S+) .*\[([^\]/]+)\/100g\]$/.exec(String(h ?? ''));
    if (!m) return;
    const [, code, unit] = m;
    if (header[i + 1] !== `${code} Datenherkunft` || header[i + 2] !== `${code} Referenz`) {
      throw new Error(`bls: column ${i} "${h}" is not followed by its Datenherkunft/Referenz columns`);
    }
    byCode.set(code, { v: i, o: i + 1, r: i + 2, unit });
  });
  const want = ['BLS Code', 'Lebensmittelbezeichnung', 'Food name'];
  want.forEach((w, i) => { if (header[i] !== w) throw new Error(`bls: column ${i} is "${header[i]}", expected "${w}"`); });
  const col = {};
  for (const [field, [code, unit]] of Object.entries(FIELDS)) {
    const c = byCode.get(code);
    if (!c) throw new Error(`bls: no column for ${code}`);
    if (c.unit !== unit) throw new Error(`bls: ${code} unit is ${c.unit}/100g, expected ${unit}/100g`);
    col[field] = c;
  }
  for (const code of PROVENANCE) if (!byCode.has(code)) throw new Error(`bls: no column for ${code}`);
  return { col, byCode, hinweis: header.indexOf('Hinweis') };
}

// Published cell -> number | null. Notes TR / <LOQ / <LOD; throws on anything unexpected.
function value(raw, label, notes) {
  if (typeof raw === 'number') return raw;
  if (raw === null || raw === undefined) { notes.push(`${label}: empty cell, kept null`); return null; }
  const s = String(raw).trim();
  if (s === '-') return null; // "Fehlender Wert": no data, not zero (Dokumentation p. 17, 4.3)
  if (MARKERS[s]) { notes.push(`${label}: published ${MARKERS[s]}, kept null`); return null; }
  throw new Error(`bls: unexpected value ${JSON.stringify(raw)} for ${label}`);
}

function provenance(r, byCode) {
  const refs = [];
  const parts = PROVENANCE.map((code) => {
    const c = byCode.get(code);
    const origin = String(r[c.o] ?? '-').trim() || '-';
    const ref = String(r[c.r] ?? '-').trim();
    if (!ref || ref === '-') return `${code}:${origin}`;
    let n = refs.indexOf(ref);
    if (n < 0) { refs.push(ref); n = refs.length - 1; }
    return `${code}:${origin}[${n + 1}]`;
  });
  const out = parts.join('; ');
  return refs.length ? `${out} | refs: ${refs.map((x, i) => `[${i + 1}] ${x}`).join(' ')}` : out;
}

function load(dir = sourceDir('bls', '4.0', 'extracted', 'BLS_4_0_2025_DE')) {
  const [sheet] = readXlsx(path.join(dir, DATA_FILE));
  if (!sheet || !sheet.rows.length) throw new Error(`bls: no sheet in ${DATA_FILE}`);
  const { col, byCode, hinweis } = columns(sheet.rows[0]);
  const seen = new Set();
  const out = [];
  for (let i = 1; i < sheet.rows.length; i++) {
    const r = sheet.rows[i];
    if (!r || r.every((c) => c === null || c === undefined || c === '')) continue;
    const id = r[0] === null || r[0] === undefined ? '' : String(r[0]).trim();
    if (!id) throw new Error(`bls: sheet row ${i + 1} has no BLS Code`);
    if (seen.has(id)) throw new Error(`bls: duplicate BLS Code ${id}`);
    seen.add(id);

    const notes = [];
    const v = {};
    for (const [field, c] of Object.entries(col)) v[field] = value(r[c.v], `${field} (${FIELDS[field][0]})`, notes);

    if (v.kcal === null && v.kJ !== null) notes.push(`kcal: ENERCC not published (ENERCJ = ${v.kJ} kJ is); not converted, kcal kept null`);
    const { carbs, note } = totalCarbs(v.cho, v.fiber, 'available');
    if (note) notes.push(note);

    if (v.olsac !== null && v.olsac > 0) {
      notes.push(`erratum BLS 4.0 (Aug 2026) section 3: published ENERCC/ENERCJ count the available oligosaccharides twice (extra OLSAC x 2 kcal, OLSAC here = ${v.olsac} g/100 g); BLS 4.1 will recompute; kcal kept as published`);
    }
    if (ERRATUM_SARDELLE.has(id)) {
      notes.push('erratum BLS 4.0 (Aug 2026) section 6: fat of "Sardelle roh" (T104100, 13.7 g/100 g) is too high and the energy with it; no corrected value published yet (expected range 2.3-6.3 g/100 g); this row is T104100 or derived from it (Anhang 7.7); values kept as published');
    }
    if (hinweis >= 0 && r[hinweis] !== null && r[hinweis] !== undefined && String(r[hinweis]).trim()) {
      notes.push(`BLS Hinweis: ${String(r[hinweis]).trim()}`);
    }

    const nameEn = typeof r[2] === 'string' && r[2].trim() ? r[2].trim() : null;
    out.push(makeRow({
      db: SOURCE.db,
      recordId: id,
      version: SOURCE.version,
      name: typeof r[1] === 'string' ? r[1] : '',
      nameHe: null,
      nameEn,
      group: id[0], // leading letter = Hauptlebensmittelgruppe (Dokumentation p. 6, 2.4)
      per100g: {
        kcal: v.kcal, protein: v.protein, carbs, fiber: v.fiber, sugars: v.sugars,
        fat: v.fat, satFat: v.satFat, sodium: v.sodium, alcohol: v.alcohol, water: v.water,
      },
      carbsBasis: SOURCE.carbsBasis,
      carbsPublished: v.cho,
      kcalBasis: SOURCE.kcalBasis,
      fiberMethod: SOURCE.fiberMethod,
      derivedFrom: provenance(r, byCode),
      edible: null,
      portions: [],
      notes,
    }));
  }
  return out;
}

module.exports = { SOURCE, load };
