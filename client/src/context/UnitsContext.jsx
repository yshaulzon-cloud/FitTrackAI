import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useLang } from './LanguageContext';
import { loadOverrides, setUnitChoice, saveOverrides } from '../lib/unitsStore.mjs';
import {
  resolveUnits, unitLabels, formatBodyWeight, formatBodyWeightDelta, formatBodyWeightDiff, formatBodyWeightRange, formatHeight, formatEnergy, formatLift, formatVolume,
  bodyWeightUnitLabel, energyUnitLabel, liftUnitLabel, liftValue, liftToKg, liftDeltaValue, stepLiftKg, liftStep, bodyWeightRate,
} from '../lib/units.mjs';

// The units the person reads and types in (lib/units.mjs). What is stored and sent never changes: kilograms,
// centimetres, kcal. The choice lives on the device only (lib/unitsStore.mjs); a unit that was never chosen
// follows the defaults of the language in use, so switching to en-US makes pounds and feet unless they chose
// otherwise.
//
//   const u = useUnits();
//   u.bodyWeight(74.3)   → '74.3 kg' | '163.8 lb' | '11 st 10 lb'
//   u.height(172)        → '172 cm'  | '5′ 8″'
//   u.energy(2195)       → '2,195 kcal' | '9,184 kJ (2,195 kcal)'   ({ long: true } = "קלוריות", { signed: true } = +/−)
//   u.lift(62.5)         → '62.5 kg' | '138 lb'
//   u.units              → { bodyWeight, height, energy, lift }, u.setUnit('lift', 'lb')
const UnitsContext = createContext(null);

const browserStorage = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export function UnitsProvider({ children }) {
  const { variant, lang, intlLocale } = useLang();
  const [overrides, setOverrides] = useState(() => loadOverrides(browserStorage()));
  const units = useMemo(() => resolveUnits(overrides, variant), [overrides, variant]);

  const setUnit = useCallback((key, value) => {
    setOverrides((prev) => setUnitChoice(browserStorage(), prev, key, value));
  }, []);
  // Back to the defaults of the language.
  const resetUnits = useCallback(() => { setOverrides(saveOverrides(browserStorage(), {})); }, []);

  const value = useMemo(() => {
    const o = { lang, locale: intlLocale };
    return {
      units,
      overrides,
      defaultsFollowLanguage: Object.keys(overrides).length === 0,
      setUnit,
      resetUnits,
      labels: unitLabels(lang),
      // formatted text (a number with its unit); `opts` overrides: { withUnit: false }, { brackets: false }
      bodyWeight: (kg, opts) => formatBodyWeight(kg, units.bodyWeight, { ...o, ...opts }),
      bodyWeightDelta: (kg, opts) => formatBodyWeightDelta(kg, units.bodyWeight, { ...o, ...opts }),
      bodyWeightDiff: (kg, opts) => formatBodyWeightDiff(kg, units.bodyWeight, { ...o, ...opts }),
      bodyWeightRange: (minKg, maxKg) => formatBodyWeightRange(minKg, maxKg, units.bodyWeight, o),
      height: (cm, opts) => formatHeight(cm, units.height, { ...o, ...opts }),
      energy: (kcal, opts) => formatEnergy(kcal, units.energy, { ...o, ...opts }),
      lift: (kg, opts) => formatLift(kg, units.lift, { ...o, ...opts }),
      volume: (kg, opts) => formatVolume(kg, units.lift, { ...o, ...opts }),
      // the unit words for a field or a column header
      bodyWeightLabel: bodyWeightUnitLabel(units.bodyWeight, lang),
      energyLabel: energyUnitLabel(units.energy, lang),
      energyLabelLong: energyUnitLabel(units.energy, lang, true),
      // a weekly rate of body weight: { scale (shown units per kg), label } in kg or pounds
      bodyWeightRate: (() => { const r = bodyWeightRate(units.bodyWeight); return { scale: r.scale, unit: r.unit, label: bodyWeightUnitLabel(r.unit, lang) }; })(),
      liftLabel: liftUnitLabel(units.lift, lang),
      // lifts in the live workout: the shown number, the typed number back to kg, one stepper tap
      liftValue: (kg) => liftValue(kg, units.lift),
      liftToKg: (v) => liftToKg(v, units.lift),
      liftDelta: (kgDelta) => liftDeltaValue(kgDelta, units.lift),
      liftStep: liftStep(units.lift),
      stepLift: (kg, direction) => stepLiftKg(kg, units.lift, direction),
    };
  }, [units, overrides, lang, intlLocale, setUnit, resetUnits]);

  return <UnitsContext.Provider value={value}>{children}</UnitsContext.Provider>;
}

export function useUnits() {
  const ctx = useContext(UnitsContext);
  if (!ctx) throw new Error('useUnits must be used within UnitsProvider');
  return ctx;
}
