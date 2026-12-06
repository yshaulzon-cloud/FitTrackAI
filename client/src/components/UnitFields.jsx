import { useEffect, useState } from 'react';
import { useUnits } from '../context/UnitsContext';
import {
  bodyWeightFields, bodyWeightFromFields, bodyWeightRange, heightFields, heightFromFields, parseDecimal, unitLabels, FT_MARK, IN_MARK,
} from '../lib/units.mjs';
import { useLang } from '../context/LanguageContext';

// Body weight and height fields that show and take the person's own units (lib/units.mjs) while the parent
// keeps what the app stores and sends: a string of kilograms / centimetres ('' = empty). Typing in pounds, or in
// stones and pounds, or in feet and inches, converts on every keystroke; an outside change of the value (the
// profile loading, a unit switch) rewrites the fields. A half-typed number is never rewritten under the cursor.

const same = (a, b) => (a === null && b === null) || (a !== null && b !== null && Math.abs(a - b) < 0.06);

const str = (v) => (v === undefined || v === null ? '' : String(v));

function toStrings(fields) {
  if (!fields) return {};
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = str(v);
  return out;
}

// The text for a field label: "Weight (kg)", "Weight (st · lb)", "Height (ft · in)".
export function useFieldLabels() {
  const { units } = useUnits();
  const { lang } = useLang();
  const L = unitLabels(lang);
  return {
    weight: (name) => `${name} (${units.bodyWeight === 'st' ? `${L.st} · ${L.lb}` : (units.bodyWeight === 'lb' ? L.lb : L.kg)})`,
    height: (name) => `${name} (${units.height === 'ftin' ? `${FT_MARK} · ${IN_MARK}` : L.cm})`,
  };
}

function useConvertedFields({ valueCanonical, unit, toFieldsFn, fromFieldsFn }) {
  const [fields, setFields] = useState(() => toStrings(toFieldsFn(parseDecimal(valueCanonical), unit)));
  // The value changed from outside (or the unit did): rewrite the fields unless they already say the same thing.
  useEffect(() => {
    const canonical = parseDecimal(valueCanonical);
    const current = fromFieldsFn(fields, unit);
    if (canonical === null && current === null) return;
    if (!same(canonical, current)) setFields(toStrings(toFieldsFn(canonical, unit)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueCanonical, unit]);
  return [fields, setFields];
}

export function BodyWeightField({ valueKg, onChangeKg, minKg = 30, maxKg = 300, className, style, ariaLabel }) {
  const { units } = useUnits();
  const { lang } = useLang();
  const unit = units.bodyWeight;
  const L = unitLabels(lang);
  const [fields, setFields] = useConvertedFields({ valueCanonical: valueKg, unit, toFieldsFn: bodyWeightFields, fromFieldsFn: bodyWeightFromFields });
  const range = bodyWeightRange(minKg, maxKg, unit);

  function update(next) {
    setFields(next);
    const kg = bodyWeightFromFields(next, unit);
    onChangeKg(kg === null ? '' : String(kg));
  }

  if (unit === 'st') {
    return (
      <div className="uf-row">
        <input className={className} style={style} type="number" inputMode="numeric" min={range.min} max={range.max} step="1"
          value={fields.st ?? ''} aria-label={`${ariaLabel || ''} ${L.st}`.trim()} onChange={(e) => update({ ...fields, st: e.target.value })} />
        <span className="uf-unit">{L.st}</span>
        <input className={className} style={style} type="number" inputMode="decimal" min="0" max="13" step="1"
          value={fields.lb ?? ''} aria-label={`${ariaLabel || ''} ${L.lb}`.trim()} onChange={(e) => update({ ...fields, lb: e.target.value })} />
        <span className="uf-unit">{L.lb}</span>
      </div>
    );
  }
  return (
    <input className={className} style={style} type="number" inputMode="decimal" min={range.min} max={range.max} step="0.1"
      value={fields.value ?? ''} aria-label={ariaLabel} onChange={(e) => update({ value: e.target.value })} />
  );
}

export function HeightField({ valueCm, onChangeCm, minCm = 100, maxCm = 250, className, style, ariaLabel }) {
  const { units } = useUnits();
  const unit = units.height;
  const [fields, setFields] = useConvertedFields({ valueCanonical: valueCm, unit, toFieldsFn: heightFields, fromFieldsFn: heightFromFields });

  function update(next) {
    setFields(next);
    const cm = heightFromFields(next, unit);
    onChangeCm(cm === null ? '' : String(cm));
  }

  if (unit === 'ftin') {
    return (
      <div className="uf-row">
        <input className={className} style={style} type="number" inputMode="numeric" min="3" max="8" step="1"
          value={fields.ft ?? ''} aria-label={`${ariaLabel || ''} ${FT_MARK}`.trim()} onChange={(e) => update({ ...fields, ft: e.target.value })} />
        <span className="uf-unit">{FT_MARK}</span>
        <input className={className} style={style} type="number" inputMode="decimal" min="0" max="11" step="1"
          value={fields.in ?? ''} aria-label={`${ariaLabel || ''} ${IN_MARK}`.trim()} onChange={(e) => update({ ...fields, in: e.target.value })} />
        <span className="uf-unit">{IN_MARK}</span>
      </div>
    );
  }
  return (
    <input className={className} style={style} type="number" inputMode="decimal" min={minCm} max={maxCm} step="0.1"
      value={fields.value ?? ''} aria-label={ariaLabel} onChange={(e) => update({ value: e.target.value })} />
  );
}
