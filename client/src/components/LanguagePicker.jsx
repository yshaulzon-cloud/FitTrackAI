import { useState, useMemo, useId } from 'react';
import { filterLanguages } from '../lib/locale.mjs';
import { useLang } from '../context/LanguageContext';
import AppIcon from './AppIcon';
import LineIcon from './LineIcon';

// The list of languages: used in Settings ("Language & region") and in the first-run language step.
// Every language is written in itself (so anyone can find theirs), the chosen one is marked, and a tap
// applies it at once (the parent's onSelect calls setLanguage). The search box matches the native name,
// the English and Hebrew names and the code (lib/locale.mjs). Nothing here leaves the device.
// `lineIcons`: Settings draws its icons as lines (LineIcon); the first-run step keeps the filled set.
export default function LanguagePicker({ value, onSelect, lineIcons = false }) {
  const { isHe, tr } = useLang();
  const [query, setQuery] = useState('');
  const list = useMemo(() => filterLanguages(query), [query]);
  const listId = useId();
  const label = tr('t.language');

  return (
    <div className="lp">
      <input
        type="search"
        className="lp-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={tr('languagePicker.searchLanguages')}
        aria-label={tr('languagePicker.searchLanguages')}
        aria-controls={listId}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        dir="auto"
      />
      <div id={listId} role="radiogroup" aria-label={label} className="lp-list">
        {list.map((l) => {
          const on = value === l.variant;
          return (
            <button
              key={l.variant}
              type="button"
              role="radio"
              aria-checked={on}
              className={`lp-item${on ? ' lp-item--on' : ''}`}
              onClick={() => onSelect(l.variant)}
            >
              {/* lang (not dir): the text aligns with the interface, the script shapes itself */}
              <span className="lp-item__label" lang={l.intl}>{l.label}</span>
              <span className="lp-item__check" aria-hidden="true">
                {on && (
                  lineIcons ? <LineIcon name="check" size={18} /> : <AppIcon name="check" size={18} />
                )}
              </span>
            </button>
          );
        })}
        {list.length === 0 && (
          <p className="lp-empty" role="status">{tr('languagePicker.noLanguageFound')}</p>
        )}
      </div>
    </div>
  );
}
