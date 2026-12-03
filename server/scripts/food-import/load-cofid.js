// Pure loader for the UK Composition of Foods Integrated Dataset 2021 (CoFID, McCance and
// Widdowson's). (path of CoFID_2021.xlsx) -> array of rows in the shared format of lib/row.js.
// Every value is copied as published. The only transformations are the documented ones below,
// and each one is written into the row's `notes`. Page numbers refer to the CoFID 2021 user guide.
//
// Sheets used (the guide, p.7: "data values for a specific food code will occur in the same row
// in each of the worksheets"; the loader checks code and name match row by row):
//   1.2 Factors     Food Code, Food Name, Group, Main data references, Edible proportion (EDPOR, p.9)
//   1.3 Proximates  WATER, PROT, FAT, CHO, KCALS, TOTSUG, ALCO, ENGFIB, AOACFIB, SATFOD (p.10-11)
//   1.4 Inorganics  NA (sodium, mg, p.12 and Appendix C p.34)
// Saturated fat is SATFOD ("Satd FA /100g fd") on the Proximates sheet, the total the guide
// describes on p.11. The fatty-acid sheets 1.7-1.12 hold individual fatty acids only.
//
// Markers (p.7): "A trace value for a nutrient is represented by Tr." -> 0, with a note.
// "Where a nutrient is present in significant quantities, but there is no reliable information on
// the amount, the value is represented by N." -> null, with a note. A blank cell -> null (the
// guide does not define blanks). Any other text in a used column throws, so a new marker cannot
// slip in silently.
//
// Numbers: most cells are text ("2.9"), read with Number(). 211 foods have cells stored as Excel
// numbers. Those are read at Excel's own 15 significant digits, which only removes binary float
// artefacts (1.7999999999999998 -> 1.8, in 2 foods). Each such change is noted on the row. A few
// stored numbers carry more decimals than Excel displays (14-384: KCALS 34.077, shown as 34);
// they are kept as stored, not rounded to the display format.
const { readXlsx } = require('./lib/xlsx');
const { totalCarbs, makeRow } = require('./lib/row');
const { sourceDir } = require('./lib/sources');

const SOURCE = {
  db: 'cofid',
  version: '2021',
  title: "McCance and Widdowson's The Composition of Foods Integrated Dataset 2021 (CoFID)",
  publisher: 'Public Health England',
  licence: 'Open Government Licence v3.0',
  file: ['cofid', '2021', 'dataset', 'CoFID_2021.xlsx'],
  guide: ['cofid', '2021', 'user-guide', 'CoFID_2021_user_guide.pdf'],
  sheets: { factors: '1.2 Factors', proximates: '1.3 Proximates', inorganics: '1.4 Inorganics' },
};

const GUIDE = 'CoFID 2021 user guide';

// The identity columns, A-G, the same on every sheet (row 1 of the sheet holds these headings).
const ID_HEAD = ['Food Code', 'Food Name', 'Description', 'Group', 'Previous', 'Main data references', 'Footnote'];
const COL = { code: 0, name: 1, group: 3, refs: 5 };

// Nutrient columns, found by the code in the sheet's second heading row (Factors has no code
// row, so EDPOR is found by its heading text).
const PROX = { water: 'WATER', protein: 'PROT', fat: 'FAT', cho: 'CHO', kcal: 'KCALS', sugars: 'TOTSUG',
  alcohol: 'ALCO', engfib: 'ENGFIB', aoacfib: 'AOACFIB', satFat: 'SATFOD' };
const INORG = { sodium: 'NA' };
const EDPOR_HEAD = 'Edible proportion';

const FIRST_DATA_ROW = 3; // rows 1-3 of each sheet are headings (p.7)

function findCol(row, label, sheet) {
  const j = row.findIndex((v) => typeof v === 'string' && v.trim() === label);
  if (j < 0) throw new Error(`cofid: column ${label} not found on sheet ${sheet}`);
  return j;
}

// Reads one published cell. Returns { value, marker, raw } where marker is 'Tr', 'N', 'blank',
// 'float' (an Excel number whose stored digits went past 15 significant digits) or null.
function readCell(v, where) {
  if (v === null || v === undefined) return { value: null, marker: 'blank' };
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`cofid ${where}: non-finite number ${v}`);
    const excel = Number(v.toPrecision(15));
    return excel === v ? { value: v, marker: null } : { value: excel, marker: 'float', raw: v };
  }
  const s = String(v).trim();
  if (s === '') return { value: null, marker: 'blank' };
  if (s === 'Tr') return { value: 0, marker: 'Tr' };
  if (s === 'N') return { value: null, marker: 'N' };
  if (/^\d+(\.\d+)?$/.test(s)) return { value: Number(s), marker: null };
  throw new Error(`cofid ${where}: unexpected value ${JSON.stringify(v)}`);
}

function load(file = sourceDir(...SOURCE.file)) {
  const names = Object.values(SOURCE.sheets);
  const wb = readXlsx(file, { sheets: names });
  const sheet = {};
  for (const n of names) {
    const s = wb.find((x) => x.name === n);
    if (!s) throw new Error(`cofid: sheet "${n}" not found in ${file}`);
    sheet[n] = s.rows;
  }
  const F = sheet[SOURCE.sheets.factors];
  const P = sheet[SOURCE.sheets.proximates];
  const I = sheet[SOURCE.sheets.inorganics];

  // Heading checks: the identity columns must be where the loader expects them. Inorganics has
  // " " instead of "Food Code" in A1, so column A is checked by heading on the other two sheets.
  for (const [n, rows] of [[SOURCE.sheets.factors, F], [SOURCE.sheets.proximates, P], [SOURCE.sheets.inorganics, I]]) {
    ID_HEAD.forEach((h, j) => {
      if (j === 0 && n === SOURCE.sheets.inorganics) return;
      if (String(rows[0][j] ?? '').trim() !== h) throw new Error(`cofid: sheet ${n} column ${j + 1} is ${JSON.stringify(rows[0][j])}, expected ${h}`);
    });
  }
  const pc = Object.fromEntries(Object.entries(PROX).map(([k, code]) => [k, findCol(P[1], code, SOURCE.sheets.proximates)]));
  const ic = Object.fromEntries(Object.entries(INORG).map(([k, code]) => [k, findCol(I[1], code, SOURCE.sheets.inorganics)]));
  const edCol = findCol(F[0], EDPOR_HEAD, SOURCE.sheets.factors);
  const sgCol = findCol(F[0], 'Specific gravity', SOURCE.sheets.factors);

  // Data rows: every row from row 4 on with a Food Code.
  const idx = [];
  for (let i = FIRST_DATA_ROW; i < P.length; i++) {
    const code = P[i] && P[i][COL.code];
    if (code === null || code === undefined || String(code).trim() === '') continue;
    if (!/^\d{2}-\d{3,4}$/.test(String(code).trim())) throw new Error(`cofid: row ${i + 1}: unexpected Food Code ${JSON.stringify(code)}`);
    for (const [n, rows] of [[SOURCE.sheets.factors, F], [SOURCE.sheets.inorganics, I]]) {
      const r = rows[i] || [];
      if (r[COL.code] !== code || r[COL.name] !== P[i][COL.name]) {
        throw new Error(`cofid: row ${i + 1}: ${n} has ${JSON.stringify([r[COL.code], r[COL.name]])}, Proximates has ${JSON.stringify([code, P[i][COL.name]])}`);
      }
    }
    idx.push(i);
  }

  // The guide says each food has a unique code (p.8), but the 2021 file repeats one (13-669).
  // The first occurrence keeps the code; later ones get "#2", "#3"; both rows say so in notes.
  const rowsOfCode = new Map();
  for (const i of idx) {
    const c = String(P[i][COL.code]).trim();
    if (!rowsOfCode.has(c)) rowsOfCode.set(c, []);
    rowsOfCode.get(c).push(i);
  }

  const out = [];
  for (const i of idx) {
    const code = String(P[i][COL.code]).trim();
    const name = P[i][COL.name];
    const group = F[i][COL.group] === null ? null : String(F[i][COL.group]).trim();
    const notes = [];
    const trace = [];
    const notDetermined = [];
    const floats = [];

    const cell = (rows, j, label) => {
      const c = readCell(rows[i][j], `${code} ${label}`);
      if (c.marker === 'float') floats.push(`${label} stored as ${c.raw}, read as ${c.value}`);
      return c;
    };
    const take = (field, c, label) => {
      if (c.marker === 'Tr') trace.push(`${field} (${label})`);
      if (c.marker === 'N') notDetermined.push(`${field} (${label})`);
      return c.value;
    };

    const per100g = {
      kcal: take('kcal', cell(P, pc.kcal, 'KCALS'), 'KCALS'),
      protein: take('protein', cell(P, pc.protein, 'PROT'), 'PROT'),
      carbs: null,
      fiber: null,
      sugars: take('sugars', cell(P, pc.sugars, 'TOTSUG'), 'TOTSUG'),
      fat: take('fat', cell(P, pc.fat, 'FAT'), 'FAT'),
      satFat: take('satFat', cell(P, pc.satFat, 'SATFOD'), 'SATFOD'),
      sodium: take('sodium', cell(I, ic.sodium, 'NA'), 'NA'),
      alcohol: take('alcohol', cell(P, pc.alcohol, 'ALCO'), 'ALCO'),
      water: take('water', cell(P, pc.water, 'WATER'), 'WATER'),
    };

    // Fibre: AOAC fibre when published (a number or Tr), else NSP (Englyst), else null.
    const aoac = cell(P, pc.aoacfib, 'AOACFIB');
    const nsp = cell(P, pc.engfib, 'ENGFIB');
    let fiberMethod = null;
    if (aoac.value !== null) {
      per100g.fiber = take('fiber', aoac, 'AOACFIB');
      fiberMethod = 'AOAC';
      notes.push('fiber = AOACFIB (AOAC fibre)');
    } else if (nsp.value !== null) {
      per100g.fiber = take('fiber', nsp, 'ENGFIB');
      fiberMethod = 'NSP (Englyst)';
      notes.push(`fiber = ENGFIB (non-starch polysaccharide, Englyst), because AOACFIB is ${aoac.marker === 'N' ? 'N' : 'blank'}`);
    } else {
      const marks = [aoac, nsp].map((c, k) => `${k ? 'ENGFIB' : 'AOACFIB'} ${c.marker === 'N' ? 'N' : 'blank'}`).join(', ');
      if (aoac.marker === 'N' || nsp.marker === 'N') notDetermined.push(`fiber (${marks})`);
      else notes.push(`fiber: not published (${marks})`);
    }

    // Carbohydrate: CHO as published, available carbohydrate in monosaccharide equivalents.
    const carbsPublished = take('carbsPublished', cell(P, pc.cho, 'CHO'), 'CHO');
    if (carbsPublished !== null) {
      notes.push(`carbsPublished = CHO exactly as published: available carbohydrate expressed as monosaccharide equivalents (${GUIDE} p.10); not divided by 1.05 (p.16)`);
    }
    const tc = totalCarbs(carbsPublished, per100g.fiber, 'available');
    per100g.carbs = tc.carbs;
    if (tc.note) notes.push(tc.note);

    const ed = cell(F, edCol, 'EDPOR');
    const edible = take('edible', ed, 'EDPOR');
    if (edible !== null && edible > 1) throw new Error(`cofid ${code}: edible proportion ${edible} > 1`);

    if (trace.length) notes.push(`trace (Tr) treated as 0: ${trace.join(', ')}`);
    if (notDetermined.length) {
      notes.push(`N (present in significant quantities, no reliable information on the amount; ${GUIDE} p.7) -> null: ${notDetermined.join(', ')}`);
    }
    for (const f of floats) notes.push(`Excel number read at 15 significant digits: ${f}`);

    // Alcoholic beverages (group Q*, Appendix B p.26) are published per 100 ml (p.7).
    if (group && /^Q/.test(group)) {
      const sg = readCell(F[i][sgCol], `${code} SPECGRAV`);
      notes.push(`alcoholic beverage: values are per 100 ml as published (${GUIDE} p.7), not per 100 g; not converted (specific gravity in Factors: ${sg.value === null ? 'not published' : sg.value})`);
    }
    // Foods "weighed with" their waste are given per 100 g including the inedible part (p.9).
    if (/weighed with/i.test(name)) {
      notes.push(`values are per 100 g of the food weighed with its inedible part ("weighed with" in the name; ${GUIDE} p.9), not per 100 g of edible portion; edible proportion EDPOR = ${edible === null ? 'N' : edible}`);
    }

    let recordId = code;
    const same = rowsOfCode.get(code);
    if (same.length > 1) {
      const k = same.indexOf(i);
      if (k > 0) recordId = `${code}#${k + 1}`;
      const others = same.filter((x) => x !== i).map((x) => `"${P[x][COL.name]}" (sheet row ${x + 1})`).join(', ');
      notes.push(`duplicate Food Code in the published file: ${code} is also used by ${others}; this row is sheet row ${i + 1}${k > 0 ? `, so recordId is ${recordId}` : ', the first occurrence, so it keeps the code'}`);
    }

    const refs = F[i][COL.refs];
    out.push(makeRow({
      db: SOURCE.db,
      recordId,
      version: SOURCE.version,
      name,
      nameHe: null,
      nameEn: name,
      group,
      per100g,
      carbsBasis: 'available',
      carbsPublished,
      kcalBasis: 'cofid:KCALS',
      fiberMethod,
      derivedFrom: refs === null || refs === undefined ? null : String(refs),
      edible,
      portions: [],
      notes,
    }));
  }
  return out;
}

module.exports = { SOURCE, load, readCell };
