// Units of measure: what the person SEES and TYPES. What is stored and sent is always the same: body weight
// and lifts in kilograms, height in centimetres, energy in kcal (the server, the plan engine and the food
// database never change). Everything here is a conversion at the edge, pure and tested (units.test.mjs).
//
// Four independent choices (lib/locale.mjs regionDefaults gives the starting point of each language; the
// person can change any of them in Settings → Language & region, and the choice stays on the device):
//   bodyWeight  kg | lb | st      st = stone and pounds ("11 st 9 lb"), the UK way
//   height      cm | ftin         feet and inches ("5′ 8″")
//   energy      kcal | kj         kj shows kilojoules first with kcal in brackets, the Australian way
//   lift        kg | lb           the weight on the bar and the dumbbells in the workout
import { fmtNumber } from './format.mjs';
import { regionDefaults } from './locale.mjs';

export const KG_PER_LB = 0.45359237; // exact, by definition
export const LB_PER_ST = 14;
export const IN_PER_FT = 12;
export const CM_PER_IN = 2.54; // exact, by definition
export const KJ_PER_KCAL = 4.184; // thermochemical calorie, exact by definition

export const UNIT_OPTIONS = {
  bodyWeight: ['kg', 'lb', 'st'],
  height: ['cm', 'ftin'],
  energy: ['kcal', 'kj'],
  lift: ['kg', 'lb'],
};
export const UNIT_KEYS = Object.keys(UNIT_OPTIONS);

// The stepper in the live workout moves by this much IN THE CHOSEN UNIT (a 2.5 kg plate, a 5 lb plate pair).
export const LIFT_STEP = { kg: 2.5, lb: 5 };

// ── choosing the units ───────────────────────────────────────────────────────
// `stored` is what is on the device: any subset of the four keys, anything else is ignored. The result always
// has all four, valid values: the stored ones where they are valid, the language's defaults elsewhere.
export function resolveUnits(stored, variant) {
  const out = { ...regionDefaults(variant) };
  if (stored && typeof stored === 'object') {
    for (const key of UNIT_KEYS) {
      if (UNIT_OPTIONS[key].includes(stored[key])) out[key] = stored[key];
    }
  }
  return out;
}

// What to keep on the device: only the keys that are valid (an explicit choice sticks even when it equals
// today's default, so a later change of language does not move it).
export function cleanOverrides(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const key of UNIT_KEYS) if (UNIT_OPTIONS[key].includes(raw[key])) out[key] = raw[key];
  }
  return out;
}

export function parseStoredOverrides(json) {
  if (typeof json !== 'string' || !json) return {};
  try { return cleanOverrides(JSON.parse(json)); } catch { return {}; }
}

// ── labels ───────────────────────────────────────────────────────────────────
// The unit words per language: short, as they appear on a screen next to a number. Feet and inches use the
// prime marks (′ ″) in every language, kJ stays kJ (кДж in Russian). `kcalWord` is the form used inside a sentence
// (Hebrew writes "קלוריות" there and "קק״ל" next to a number in a card); it equals `kcal` where a language has no such
// split. Written at development time; native review pending (docs/i18n-review.md). A language without an entry uses English.
export const UNIT_LABELS = {
  he: { kg: 'ק״ג', lb: 'פאונד', st: 'סטון', cm: 'ס״מ', kcal: 'קק״ל', kcalWord: 'קלוריות', kj: 'kJ' },
  en: { kg: 'kg', lb: 'lb', st: 'st', cm: 'cm', kcal: 'kcal', kj: 'kJ' },
  zh: { kg: '公斤', lb: '磅', st: '英石', cm: '厘米', kcal: '千卡', kj: 'kJ' },
  hi: { kg: 'किग्रा', lb: 'पाउंड', st: 'स्टोन', cm: 'सेमी', kcal: 'किलो कैलोरी', kj: 'kJ' },
  es: { kg: 'kg', lb: 'lb', st: 'st', cm: 'cm', kcal: 'kcal', kj: 'kJ' },
  fr: { kg: 'kg', lb: 'lb', st: 'st', cm: 'cm', kcal: 'kcal', kj: 'kJ' },
  ar: { kg: 'كغ', lb: 'رطل', st: 'ستون', cm: 'سم', kcal: 'سعرة', kj: 'kJ' },
  bn: { kg: 'কেজি', lb: 'পাউন্ড', st: 'স্টোন', cm: 'সেমি', kcal: 'কিলোক্যালরি', kj: 'kJ' },
  pt: { kg: 'kg', lb: 'lb', st: 'st', cm: 'cm', kcal: 'kcal', kj: 'kJ' },
  ru: { kg: 'кг', lb: 'фунт', st: 'стоун', cm: 'см', kcal: 'ккал', kj: 'кДж' },
  ur: { kg: 'کلو', lb: 'پاؤنڈ', st: 'اسٹون', cm: 'سم', kcal: 'کیلوری', kj: 'kJ' },
  id: { kg: 'kg', lb: 'lb', st: 'st', cm: 'cm', kcal: 'kkal', kj: 'kJ' },
};
export const unitLabels = (lang) => {
  const L = UNIT_LABELS[lang] || UNIT_LABELS.en;
  return L.kcalWord ? L : { ...L, kcalWord: L.kcal };
};

// The prime marks of feet and inches, and the unit that goes with each choice (a label key).
export const FT_MARK = '′';
export const IN_MARK = '″';
const WEIGHT_LABEL_KEY = { kg: 'kg', lb: 'lb', st: 'st' };

// ── numbers ──────────────────────────────────────────────────────────────────
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round = (v, digits = 0) => { const m = 10 ** digits; return Math.round((v + Number.EPSILON) * m) / m; };
const roundTo = (v, step) => Math.round(v / step) * step;

// A typed number: '' → null, a decimal comma is fine ("12,5"), junk → null. Never NaN.
export function parseDecimal(raw) {
  if (isNum(raw)) return raw;
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const kgToLb = (kg) => kg / KG_PER_LB;
export const lbToKg = (lb) => lb * KG_PER_LB;
export const cmToInches = (cm) => cm / CM_PER_IN;
export const inchesToCm = (inches) => inches * CM_PER_IN;
export const kcalToKj = (kcal) => kcal * KJ_PER_KCAL;
export const kjToKcal = (kj) => kj / KJ_PER_KCAL;

// 74.3 kg → { st: 11, lb: 10 }: whole pounds, a carry into the next stone when the pounds round up to 14.
export function kgToStLb(kg) {
  const total = Math.round(kgToLb(kg));
  return { st: Math.floor(total / LB_PER_ST), lb: total % LB_PER_ST };
}
export const stLbToKg = (st, lb) => lbToKg(st * LB_PER_ST + lb);

// 172 cm → { ft: 5, in: 8 }: whole inches, with the carry into the next foot.
export function cmToFtIn(cm) {
  const total = Math.round(cmToInches(cm));
  return { ft: Math.floor(total / IN_PER_FT), in: total % IN_PER_FT };
}
export const ftInToCm = (ft, inches) => inchesToCm(ft * IN_PER_FT + inches);

// ── body weight ──────────────────────────────────────────────────────────────
// The number(s) to put in the field for a stored weight: kg → 74.3, lb → 163.8, st → { st, lb }.
export function bodyWeightFields(kg, unit) {
  if (!isNum(kg)) return null;
  if (unit === 'st') return kgToStLb(kg);
  if (unit === 'lb') return { value: round(kgToLb(kg), 1) };
  return { value: round(kg, 1) };
}

// What was typed back to kilograms (two decimals): `fields` is { value } or { st, lb }, each a string or number.
// null when there is nothing usable (an empty or invalid field), so the caller keeps the old value.
export function bodyWeightFromFields(fields, unit) {
  if (!fields) return null;
  if (unit === 'st') {
    const st = parseDecimal(fields.st);
    const lb = parseDecimal(fields.lb) ?? 0;
    if (st === null || st < 0 || lb < 0) return null;
    return round(stLbToKg(st, lb), 2);
  }
  const v = parseDecimal(fields.value);
  if (v === null || v < 0) return null;
  return round(unit === 'lb' ? lbToKg(v) : v, 2);
}

// "74.3 kg" / "163.8 lb" / "11 st 10 lb". Without a number: ''.
export function formatBodyWeight(kg, unit, { lang = 'en', locale, withUnit = true } = {}) {
  if (!isNum(kg)) return '';
  const L = unitLabels(lang);
  if (unit === 'st') {
    const { st, lb } = kgToStLb(kg);
    const stText = `${fmtNumber(st, undefined, locale)}${withUnit ? ` ${L.st}` : ''}`;
    return lb ? `${stText} ${fmtNumber(lb, undefined, locale)}${withUnit ? ` ${L.lb}` : ''}` : stText;
  }
  const n = unit === 'lb' ? round(kgToLb(kg), 1) : round(kg, 1);
  const num = fmtNumber(n, { maximumFractionDigits: 1 }, locale);
  return withUnit ? `${num} ${L[WEIGHT_LABEL_KEY[unit] || 'kg']}` : num;
}

// A weight change, signed: "−1.2 kg", "+2.6 lb", "−1 lb". `kgDelta` is a difference in kg. Stones show as pounds
// (a difference of a few pounds is never written in stones).
export function formatBodyWeightDelta(kgDelta, unit, { lang = 'en', locale, withUnit = true } = {}) {
  if (!isNum(kgDelta)) return '';
  const L = unitLabels(lang);
  const inLb = unit === 'lb' || unit === 'st';
  const v = round(inLb ? kgToLb(kgDelta) : kgDelta, 1);
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  const num = fmtNumber(Math.abs(v), { maximumFractionDigits: 1 }, locale);
  return `${sign}${num}${withUnit ? ` ${inLb ? L.lb : L.kg}` : ''}`;
}

// How far apart two weights are, without a sign: "1.2 kg" / "2.6 lb". Stones are never used for a difference (a few
// pounds are written as pounds).
export function formatBodyWeightDiff(kgDiff, unit, { lang = 'en', locale, withUnit = true } = {}) {
  if (!isNum(kgDiff)) return '';
  const L = unitLabels(lang);
  const inLb = unit === 'lb' || unit === 'st';
  const num = fmtNumber(round(Math.abs(inLb ? kgToLb(kgDiff) : kgDiff), 1), { maximumFractionDigits: 1 }, locale);
  return withUnit ? `${num} ${inLb ? L.lb : L.kg}` : num;
}

// A range of weights: "18.5–24.9 kg", "41–55 lb", "7 st 5 lb – 8 st 13 lb".
export function formatBodyWeightRange(minKg, maxKg, unit, { lang = 'en', locale } = {}) {
  if (!isNum(minKg) || !isNum(maxKg)) return '';
  if (unit === 'st') return `${formatBodyWeight(minKg, 'st', { lang, locale })} – ${formatBodyWeight(maxKg, 'st', { lang, locale })}`;
  return `${formatBodyWeight(minKg, unit, { lang, locale, withUnit: false })}–${formatBodyWeight(maxKg, unit, { lang, locale })}`;
}

// A weekly rate of change in body weight ("−0.4 – −0.8 per week") is written in kg or in pounds, never in stone:
// `scale` is how many shown units one kg is worth, `unit` is 'kg' | 'lb'.
export function bodyWeightRate(unit) {
  return unit === 'lb' || unit === 'st' ? { unit: 'lb', scale: 1 / KG_PER_LB } : { unit: 'kg', scale: 1 };
}

// The unit word to show next to a single-number weight field (the stone field has two: see unitLabels).
export const bodyWeightUnitLabel = (unit, lang) => unitLabels(lang)[WEIGHT_LABEL_KEY[unit] || 'kg'];

// The range the field accepts, in the shown unit, for a kg range (so min/max attributes follow the unit).
export function bodyWeightRange(minKg, maxKg, unit) {
  if (unit === 'lb') return { min: Math.ceil(kgToLb(minKg)), max: Math.floor(kgToLb(maxKg)) };
  if (unit === 'st') return { min: Math.ceil(kgToLb(minKg) / LB_PER_ST), max: Math.floor(kgToLb(maxKg) / LB_PER_ST) };
  return { min: minKg, max: maxKg };
}

// ── height ───────────────────────────────────────────────────────────────────
export function heightFields(cm, unit) {
  if (!isNum(cm)) return null;
  if (unit === 'ftin') return cmToFtIn(cm);
  return { value: round(cm, 1) };
}

export function heightFromFields(fields, unit) {
  if (!fields) return null;
  if (unit === 'ftin') {
    const ft = parseDecimal(fields.ft);
    const inches = parseDecimal(fields.in) ?? 0;
    if (ft === null || ft < 0 || inches < 0) return null;
    return round(ftInToCm(ft, inches), 1);
  }
  const v = parseDecimal(fields.value);
  return v === null || v < 0 ? null : round(v, 1);
}

// "172 cm" / "5′ 8″".
export function formatHeight(cm, unit, { lang = 'en', locale, withUnit = true } = {}) {
  if (!isNum(cm)) return '';
  if (unit === 'ftin') {
    const { ft, in: inches } = cmToFtIn(cm);
    return `${fmtNumber(ft, undefined, locale)}${FT_MARK} ${fmtNumber(inches, undefined, locale)}${IN_MARK}`;
  }
  const num = fmtNumber(round(cm, 1), { maximumFractionDigits: 1 }, locale);
  return withUnit ? `${num} ${unitLabels(lang).cm}` : num;
}

// ── energy ───────────────────────────────────────────────────────────────────
// The number that leads, in the chosen unit, whole: 2195 kcal → 2195, or 9184 for kJ.
export const energyValue = (kcal, unit) => (isNum(kcal) ? Math.round(unit === 'kj' ? kcalToKj(kcal) : kcal) : null);

// `long: true` = the sentence form of the kcal word (Hebrew "קלוריות"); kJ has one form.
export const energyUnitLabel = (unit, lang, long = false) => unitLabels(lang)[unit === 'kj' ? 'kj' : (long ? 'kcalWord' : 'kcal')];

// "2,195 kcal" or, in kilojoules, "9,184 kJ (2,195 kcal)". `brackets: false` keeps just the leading unit, for
// tight spots (a ring, a chart label). `withUnit: false` gives the bare number.
// `long: true` uses the sentence form of the word ("קלוריות"); `signed: true` puts + or − in front of a non-zero value.
export function formatEnergy(kcal, unit, { lang = 'en', locale, brackets = true, withUnit = true, long = false, signed = false } = {}) {
  if (!isNum(kcal)) return '';
  const L = unitLabels(lang);
  const kcalLabel = long ? L.kcalWord : L.kcal;
  const value = energyValue(kcal, unit);
  const sign = signed ? (value > 0 ? '+' : value < 0 ? '−' : '') : '';
  const lead = `${sign}${fmtNumber(signed ? Math.abs(value) : value, undefined, locale)}`;
  if (!withUnit) return lead;
  if (unit === 'kj') {
    const inBrackets = `${sign}${fmtNumber(Math.abs(Math.round(kcal)), undefined, locale)}`;
    return brackets ? `${lead} ${L.kj} (${inBrackets} ${kcalLabel})` : `${lead} ${L.kj}`;
  }
  return `${lead} ${kcalLabel}`;
}

// What was typed as energy, back to kcal (a calorie field when the unit is kJ).
export function energyFromInput(raw, unit) {
  const v = parseDecimal(raw);
  if (v === null || v < 0) return null;
  return Math.round(unit === 'kj' ? kjToKcal(v) : v);
}

// ── lifts ────────────────────────────────────────────────────────────────────
// The weight on a bar or a dumbbell, in the chosen unit: kg to 0.01, lb to the nearest half pound (a 20 kg bar is
// shown as 44 lb; typing 135 lb and reading it back gives 135).
export function liftValue(kg, unit) {
  if (!isNum(kg)) return null;
  return unit === 'lb' ? roundTo(kgToLb(kg), 0.5) : round(kg, 2);
}

// A difference between two lift weights (stored in kg), as the number to show: kg to 0.01, pounds to the nearest half.
export function liftDeltaValue(kgDelta, unit) {
  if (!isNum(kgDelta)) return null;
  return unit === 'lb' ? roundTo(kgToLb(kgDelta), 0.5) : round(kgDelta, 2);
}

// A typed lift weight (in the chosen unit) to kilograms, two decimals.
export function liftToKg(value, unit) {
  const v = parseDecimal(value);
  if (v === null || v < 0) return null;
  return round(unit === 'lb' ? lbToKg(v) : v, 2);
}

export const liftUnitLabel = (unit, lang) => unitLabels(lang)[unit === 'lb' ? 'lb' : 'kg'];

export function formatLift(kg, unit, { lang = 'en', locale, withUnit = true } = {}) {
  if (!isNum(kg)) return '';
  const num = fmtNumber(liftValue(kg, unit), { maximumFractionDigits: 2 }, locale);
  return withUnit ? `${num} ${liftUnitLabel(unit, lang)}` : num;
}

// One stepper tap in the live workout, in kilograms: 2.5 kg, or 5 lb (2.27 kg). The stepper works in the shown
// unit and converts at the edge, so the displayed number moves by exactly 5.
export const liftStep = (unit) => (unit === 'lb' ? LIFT_STEP.lb : LIFT_STEP.kg);

// Move a stored kg weight by `direction` (+1 / -1) steps of the shown unit; never below zero; the result is kg.
export function stepLiftKg(kg, unit, direction) {
  const shown = isNum(kg) ? liftValue(kg, unit) : 0;
  const next = Math.max(0, round(shown + direction * liftStep(unit), 2));
  return liftToKg(next, unit);
}

// A volume (sets × reps × weight, always kg in the data): "12,400 kg" / "27,337 lb".
export function formatVolume(kg, unit, { lang = 'en', locale, withUnit = true } = {}) {
  if (!isNum(kg)) return '';
  const n = unit === 'lb' ? Math.round(kgToLb(kg)) : Math.round(kg);
  const num = fmtNumber(n, undefined, locale);
  return withUnit ? `${num} ${liftUnitLabel(unit, lang)}` : num;
}
