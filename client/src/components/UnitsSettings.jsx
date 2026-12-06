import { useUnits } from '../context/UnitsContext';
import { useLang } from '../context/LanguageContext';
import { UNIT_OPTIONS, unitLabels, FT_MARK, IN_MARK } from '../lib/units.mjs';

// Settings → Language & region → "Units": four independent choices, kept on the device. A unit that was never
// chosen follows the language (en-US pounds and feet, en-GB stone and feet, en-AU kilojoules, the rest metric).
// What the app stores and sends is always kilograms, centimetres and kcal.
export default function UnitsSettings() {
  const { units, setUnit, resetUnits, defaultsFollowLanguage } = useUnits();
  const { lang, isHe, tr } = useLang();
  const L = unitLabels(lang);

  const optionLabel = {
    bodyWeight: { kg: L.kg, lb: L.lb, st: `${L.st} · ${L.lb}` },
    height: { cm: L.cm, ftin: `5${FT_MARK} 8${IN_MARK}` },
    energy: { kcal: L.kcal, kj: L.kj },
    lift: { kg: L.kg, lb: L.lb },
  };
  const rows = [
    { key: 'bodyWeight', title: tr('common.bodyWeight') },
    { key: 'height', title: tr('t.heightName') },
    { key: 'energy', title: tr('common.energy') },
    { key: 'lift', title: tr('unitsSettings.weightsInWorkouts') },
  ];

  return (
    <div className="us">
      <label className="st2-label us-title">{tr('common.units')}</label>
      {rows.map((row) => (
        <div key={row.key} className="us-row" role="radiogroup" aria-label={row.title}>
          <div className="us-row__title">{row.title}</div>
          <div className="us-chips">
            {UNIT_OPTIONS[row.key].map((opt) => {
              const on = units[row.key] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`us-chip${on ? ' us-chip--on' : ''}`}
                  onClick={() => setUnit(row.key, opt)}
                >
                  {optionLabel[row.key][opt]}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="us-note">
        {units.energy === 'kj'
          ? (tr('unitsSettings.energyShowsKilojoulesFirstWith'))
          : (tr('unitsSettings.yourDataIsAlwaysKept'))}
      </p>
      {!defaultsFollowLanguage && (
        <button type="button" className="us-reset" onClick={resetUnits}>
          {tr('unitsSettings.backToTheDefaultsOf')}
        </button>
      )}
    </div>
  );
}
