import { useState, useEffect } from 'react';
import { useUnits } from '../context/UnitsContext';
import { ensureItems, totalsOf, setItemGrams, removeItem, addFood, replaceWithFood, rebuildMeal, gramsLabel } from '../lib/mealEdit.mjs';
import { useLang } from '../context/LanguageContext';

const chip = (color, bg) => ({ fontSize: 11.5, color, background: bg, borderRadius: 999, padding: '4px 10px' });

// Read-only per-food breakdown of a meal: weight, calories and protein for each
// food. "~" marks a food that is not in the food database (a rough share).
export function MealItemsList({ meal, isHe }) {
  const u = useUnits();
  const items = Array.isArray(meal?.items) ? meal.items : [];
  if (items.length === 0) return null;
  return (
    <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {items.map((it, i) => (
        <li key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12.5, color: 'var(--text-2)' }}>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{isHe ? it.name.he : (it.name.en || it.name.he)}</span>
          <span dir="ltr" style={{ flex: 'none', color: 'var(--text-4)', fontVariantNumeric: 'tabular-nums' }}>{gramsLabel(it.grams, isHe)}</span>
          <span style={{ flex: 'none', color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums' }}>
            {it.estimated ? '~' : ''}{u.energy(it.calories, { brackets: false })} · {it.protein}g
          </span>
        </li>
      ))}
    </ul>
  );
}

// Edit one meal at food level: change a weight, remove a food, replace it or add
// another from the food database. Totals are recomputed live. The result goes
// back through onSave(meal); nothing is saved anywhere until the user taps Save.
export default function MealEditor({ meal, api, isHe, onSave, onCancel }) {
  const { tr } = useLang();
  const u = useUnits();
  const [items, setItems] = useState(() => ensureItems(meal));
  const [picker, setPicker] = useState(null); // null | { kind: 'add' } | { kind: 'replace', idx }
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);

  // search-as-you-type (debounced), the same endpoint the "add food" box uses
  useEffect(() => {
    if (!picker || query.trim().length < 1) { setResults([]); return undefined; }
    let alive = true;
    setSearching(true);
    const tm = setTimeout(async () => {
      try {
        const r = await api('/nutrition/search?q=' + encodeURIComponent(query.trim()));
        if (alive) setResults(r.results || []);
      } catch { if (alive) setResults([]); } finally { if (alive) setSearching(false); }
    }, 250);
    return () => { alive = false; clearTimeout(tm); };
  }, [query, picker, api]);

  const totals = totalsOf(items);
  const pick = (food) => {
    setItems((prev) => (picker.kind === 'replace' ? replaceWithFood(prev, picker.idx, food) : addFood(prev, food, 100)));
    setPicker(null); setQuery(''); setResults([]);
  };
  const step = (idx, delta) => setItems((prev) => setItemGrams(prev, idx, (prev[idx].grams || 100) + delta));

  const btn = { minWidth: 36, minHeight: 36, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--fill-faint)', color: 'var(--text-1)', fontSize: 16, cursor: 'pointer', fontFamily: 'inherit' };
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={chip('#FFB648', 'rgba(255,182,72,.1)')}>{u.energy(totals.calories, { brackets: false })}</span>
        <span style={chip('#F5698C', 'rgba(245,105,140,.08)')}>{totals.protein}g {tr('common.protein')}</span>
        <span style={chip('#4D9FFF', 'rgba(77,159,255,.08)')}>{totals.carbs}g {tr('common.carbs')}</span>
        <span style={chip('var(--text-3)', 'var(--fill-faint)')}>{totals.fat}g {tr('common.fat')}</span>
      </div>

      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((it, i) => (
          <li key={i} style={{ background: 'var(--bg-input, var(--fill-faint))', border: '1px solid var(--border-faint)', borderRadius: 12, padding: '10px 12px' }}>
            <div style={{ fontSize: 13.5, color: 'var(--text-1)', overflowWrap: 'anywhere' }}>{isHe ? it.name.he : (it.name.en || it.name.he)}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <button type="button" style={btn} onClick={() => step(i, -10)} aria-label={tr('common.decreaseByG')}>−</button>
              <span dir="ltr" style={{ minWidth: 56, textAlign: 'center', fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{gramsLabel(it.grams, isHe)}</span>
              <button type="button" style={btn} onClick={() => step(i, 10)} aria-label={tr('common.increaseByG')}>+</button>
              <span style={{ flex: 1, fontSize: 12, color: 'var(--text-3)', textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>{it.estimated ? '~' : ''}{u.energy(it.calories, { brackets: false })} · {it.protein}g</span>
              <button type="button" style={{ ...btn, fontSize: 13 }} onClick={() => { setPicker({ kind: 'replace', idx: i }); setQuery(''); }} aria-label={tr('mealEditor.replaceFood')}>⇄</button>
              <button type="button" style={{ ...btn, color: '#E5484D' }} onClick={() => setItems((prev) => removeItem(prev, i))} aria-label={tr('mealEditor.removeFood')}>×</button>
            </div>
          </li>
        ))}
      </ul>
      {items.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--text-3)', padding: '8px 2px' }}>{tr('mealEditor.theMealIsEmptyAdd')}</div>
      )}

      {picker ? (
        <div style={{ marginTop: 10 }}>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={picker.kind === 'replace' ? (tr('mealEditor.searchAReplacementFood')) : (tr('mealEditor.searchAFoodToAdd'))}
            style={{ width: '100%', minHeight: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg-input, var(--fill-faint))', color: 'var(--text-1)', padding: '0 12px', fontSize: 16, fontFamily: 'inherit', boxSizing: 'border-box' }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            {results.map((r, i) => (
              <button key={i} type="button" onClick={() => pick(r)} style={{ textAlign: 'start', minHeight: 48, borderRadius: 12, border: '1px solid var(--border-faint)', background: 'var(--surface)', padding: '8px 12px', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text-1)' }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{r.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                  {tr('mealEditor.g')} · {u.energy(r.cal, { brackets: false })} · {r.p}g {tr('common.protein')} · {r.c}g {tr('common.carbs')} · {r.f}g {tr('common.fat')}
                </div>
              </button>
            ))}
            {!searching && query.trim() && results.length === 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--text-3)', padding: 4 }}>{tr('mealEditor.notInTheFoodDatabase')}</div>
            )}
          </div>
          <button type="button" onClick={() => { setPicker(null); setQuery(''); }} style={{ ...btn, marginTop: 8, width: '100%', fontSize: 13.5 }}>{tr('mealEditor.closeSearch')}</button>
        </div>
      ) : (
        <button type="button" onClick={() => { setPicker({ kind: 'add' }); setQuery(''); }} style={{ ...btn, marginTop: 10, width: '100%', fontSize: 13.5 }}>
          + {tr('mealEditor.addAFood')}
        </button>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" disabled={items.length === 0} onClick={() => onSave(rebuildMeal(meal, items))}
          style={{ flex: 2, minHeight: 46, borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: '#04241B', fontWeight: 700, fontSize: 14.5, fontFamily: 'inherit', cursor: 'pointer', opacity: items.length === 0 ? 0.45 : 1 }}>
          {tr('t.saveChanges')}
        </button>
        <button type="button" onClick={onCancel}
          style={{ flex: 1, minHeight: 46, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--fill-faint)', color: 'var(--text-1)', fontSize: 14, fontFamily: 'inherit', cursor: 'pointer' }}>
          {tr('t.cancel')}
        </button>
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text-4)', marginTop: 8, lineHeight: 1.5 }}>
        {tr('mealEditor.theChangeAppliesToToday')}
      </div>
    </div>
  );
}
