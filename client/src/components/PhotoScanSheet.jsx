// Premium: take (or pick) a photo of a meal → a draft estimate → check the amounts → add to the log.
// The server only estimates (POST /nutrition/photo); nothing is saved until the person taps "Add to my log",
// which sends the checked numbers to POST /nutrition/log like a hand-typed meal.
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { useUnits } from '../context/UnitsContext';
import { useBackHandler } from '../lib/useBackStack';
import { prepareImage } from '../lib/photoImage';
import { itemAt, replaceItem, totalsOf, fitsOneMeal, logPayload, parseAmount } from '../lib/photoScan.mjs';
import { portionNumbers } from '../lib/foodPick.mjs';
import { foodName } from '../lib/mealLine.mjs';
import AppIcon from './AppIcon';

// step: 'pick' | 'busy' | 'review' | 'problem' | 'limit'
export default function PhotoScanSheet({ api, onClose, onSaved, onUpgrade, onScans, canBuy }) {
  const { tr, lang } = useLang();
  const u = useUnits();
  const [step, setStep] = useState('pick');
  const [scanned, setScanned] = useState([]);   // the items as the scan returned them (the base of every edit)
  const [amounts, setAmounts] = useState([]);   // the text in each amount box
  const [removed, setRemoved] = useState([]);   // indexes taken out
  const [meta, setMeta] = useState({ confidence: 'medium', note: '', left: null });
  const [limit, setLimit] = useState({ premium: false });
  const [problem, setProblem] = useState('');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [saving, setSaving] = useState(false);
  // A row whose food is being replaced: { index, query, results (null = not answered yet), error }
  const [swap, setSwap] = useState(null);
  const cameraInput = useRef(null);
  const galleryInput = useRef(null);
  useBackHandler(true, () => { if (!saving) onClose(); });
  useBackHandler(!!swap, () => setSwap(null)); // back closes the food search first, not the whole sheet
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const items = scanned
    .map((base, i) => ({ i, base, grams: parseAmount(amounts[i]) }))
    .filter((row) => !removed.includes(row.i))
    .map((row) => (row.grams ? itemAt(row.base, row.grams) : row.base));
  const totals = totalsOf(items);
  const canSave = items.length > 0 && fitsOneMeal(totals) && scanned.every((_, i) => removed.includes(i) || parseAmount(amounts[i]));

  // The same food search the Nutrition tab uses while typing; a short wait, and a late answer is dropped.
  const swapIndex = swap?.index;
  const swapQuery = swap?.query.trim() ?? '';
  useEffect(() => {
    if (swapIndex === undefined || swapQuery.length < 2) return undefined;
    let cancelled = false;
    const answer = (patch) => { if (!cancelled) setSwap((s) => (s ? { ...s, ...patch } : s)); };
    const id = setTimeout(async () => {
      try {
        const res = await api(`/nutrition/search?q=${encodeURIComponent(swapQuery)}&limit=8&strong=1&lang=${lang}`);
        answer({ results: res.results || [], error: false });
      } catch { answer({ results: [], error: true }); }
    }, 250);
    return () => { cancelled = true; clearTimeout(id); };
  }, [swapIndex, swapQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const swapGrams = swap ? (parseAmount(amounts[swap.index]) || Math.round(scanned[swap.index].grams) || 100) : 0;

  function chooseFood(food) {
    const { index } = swap;
    const name = foodName(food, lang === 'he');
    setScanned((list) => list.map((x, j) => (j === index ? replaceItem(food, swapGrams, name) : x)));
    setAmounts((list) => list.map((x, j) => (j === index ? String(swapGrams) : x)));
    setSwap(null);
  }

  async function onFile(event) {
    const file = event.target.files?.[0];
    event.target.value = ''; // the same photo can be picked again
    if (!file) return;
    setStep('busy');
    setProblem('');
    try {
      const { image, mediaType, previewUrl: url } = await prepareImage(file);
      setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return url; });
      const answer = await api('/nutrition/photo', { method: 'POST', body: JSON.stringify({ image, mediaType, lang: lang === 'he' ? 'he' : 'en' }) });
      setScanned(answer.result.items);
      setAmounts(answer.result.items.map((i) => String(i.grams)));
      setRemoved([]);
      setMeta({ confidence: answer.result.confidence, note: answer.result.note, left: answer.scans?.left ?? null });
      if (answer.scans) onScans?.(answer.scans.left);
      setStep('review');
    } catch (err) {
      // a failed scan also says how many are left (the server gives back one that gave nothing)
      if (err.data?.scans) onScans?.(err.data.scans.left);
      if (err.code === 'SCAN_LIMIT') {
        onScans?.(0);
        setLimit({ premium: !!err.data?.premium });
        setStep('limit');
      } else {
        // the server's own errors carry their text in the person's language; anything else is ours
        setProblem(err.status ? err.message : tr('photoScan.failed'));
        setStep('problem');
      }
    }
  }

  async function save() {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const result = await api('/nutrition/log', { method: 'POST', body: JSON.stringify(logPayload(items, { unit: tr('common.g') })) });
      onSaved(result);
    } catch (err) {
      setProblem(err.message || tr('photoScan.failed'));
      setStep('problem');
    } finally {
      setSaving(false);
    }
  }

  const retake = () => { setStep('pick'); setProblem(''); setSwap(null); };

  return (
    <>
      <div className="st2-overlay" onClick={() => { if (!saving) onClose(); }} />
      <div className="st2-sheet ps-sheet" role="dialog" aria-modal="true" aria-labelledby="ps-title">
        <div className="st2-sheet-handle" aria-hidden="true" />
        <div className="st2-sheet-title" id="ps-title">{tr('photoScan.title')}</div>

        {/* Two file inputs: one opens the camera, one the gallery. Hidden; the buttons below press them. */}
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
        <input ref={galleryInput} type="file" accept="image/*" hidden onChange={onFile} />

        {step === 'pick' && (
          <>
            <div className="ps-body">
              <div className="st2-sheet-sub">{tr('photoScan.sub')}</div>
            </div>
            <div className="ps-foot">
              <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={() => cameraInput.current?.click()}>
                {tr('photoScan.camera')}
              </button>
              <button type="button" className="st2-sheet-cancel-btn" onClick={() => galleryInput.current?.click()}>
                {tr('photoScan.gallery')}
              </button>
            </div>
          </>
        )}

        {step === 'busy' && (
          <div className="ps-busy" role="status">
            <div className="spinner" />
            <div className="st2-sheet-sub">{tr('photoScan.analyzing')}</div>
          </div>
        )}

        {step === 'review' && swap && (
          <>
            <div className="st2-sheet-sub">{tr('photoScan.swapTitle', { name: scanned[swap.index].name })}</div>
            <input
              className="ps-search"
              type="search" autoFocus autoComplete="off" maxLength={80}
              aria-label={tr('photoScan.swapSearch')}
              placeholder={tr('photoScan.swapSearch')}
              value={swap.query}
              onChange={(e) => { const query = e.target.value; setSwap((x) => ({ ...x, query, results: null, error: false })); }}
            />
            <div className="ps-body">
              {swap.query.trim().length >= 2 && swap.results === null && <div className="ps-searching"><div className="spinner" /></div>}
              {swap.query.trim().length >= 2 && swap.results?.length === 0 && (
                <p className="ra-note" role="status">{swap.error ? tr('photoScan.swapError') : tr('photoScan.swapNone')}</p>
              )}
              {swap.query.trim().length >= 2 && swap.results?.length > 0 && (
                <div className="food-results">
                  {swap.results.map((r, i) => (
                    <button key={r.id || i} type="button" className="food-result" onClick={() => chooseFood(r)}>
                      <span className="food-result__text">
                        <span className="food-result__name">{foodName(r, lang === 'he')}</span>
                        <span className="food-result__macros">
                          {swapGrams} {tr('common.g')} · {u.energy(portionNumbers(r, swapGrams).calories, { brackets: false })}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="ps-foot">
              <button type="button" className="st2-sheet-cancel-btn" onClick={() => setSwap(null)}>{tr('t.cancel')}</button>
            </div>
          </>
        )}

        {step === 'review' && !swap && (
          <>
            <div className="ps-body">
              {previewUrl && <img className="ps-photo" src={previewUrl} alt="" />}
              <div className="st2-sheet-sub">
                {meta.confidence === 'low' ? tr('photoScan.lowConfidence') : tr('photoScan.estimateNote')}
                {meta.note ? ` ${meta.note}` : ''}
              </div>
              <ul className="ps-list">
                {scanned.map((base, i) => {
                  if (removed.includes(i)) return null;
                  const grams = parseAmount(amounts[i]);
                  const shown = grams ? itemAt(base, grams) : base;
                  return (
                    <li key={i} className="ps-row">
                      <button type="button" className="ps-name" onClick={() => setSwap({ index: i, query: '', results: null, error: false })}>
                        <span>{base.name}</span>
                        <span className="ps-swap">{tr('photoScan.swap')}</span>
                      </button>
                      <input
                        className="ps-amount"
                        type="text" inputMode="numeric" dir="ltr" autoComplete="off"
                        aria-label={tr('photoScan.amountLabel', { name: base.name })}
                        aria-invalid={!grams}
                        value={amounts[i]}
                        onChange={(e) => setAmounts((a) => a.map((x, j) => (j === i ? e.target.value : x)))}
                      />
                      <span className="ps-unit">{tr('common.g')}</span>
                      <span className="ps-kcal">{u.energy(shown.calories, { brackets: false })}</span>
                      <button type="button" className="ps-remove" aria-label={tr('photoScan.remove', { name: base.name })} onClick={() => setRemoved((r) => [...r, i])}>×</button>
                    </li>
                  );
                })}
              </ul>
              <div className="ps-total">
                <span>{tr('photoScan.total')}</span>
                <strong>{u.energy(totals.calories, { brackets: false })}</strong>
                <span className="ps-macros">{tr('photoScan.macros', { p: Math.round(totals.protein), c: Math.round(totals.carbs), f: Math.round(totals.fat) })}</span>
              </div>
              {items.length === 0 && <p className="ra-note" role="status">{tr('photoScan.empty')}</p>}
              {items.length > 0 && !fitsOneMeal(totals) && <p className="ra-note" role="status">{tr('photoScan.tooBig')}</p>}
              {meta.left !== null && <p className="ra-fine">{tr('photoScan.left', { count: meta.left })}</p>}
            </div>
            <div className="ps-foot">
              <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={save} disabled={!canSave || saving}>
                {saving ? tr('photoScan.saving') : tr('photoScan.save')}
              </button>
              <button type="button" className="st2-sheet-cancel-btn" onClick={retake} disabled={saving}>{tr('photoScan.retake')}</button>
            </div>
          </>
        )}

        {step === 'problem' && (
          <>
            <div className="ps-body">
              <div className="st2-sheet-icon st2-sheet-icon--accent"><AppIcon name="camera" size={30} /></div>
              <div className="st2-sheet-sub" role="alert">{problem}</div>
            </div>
            <div className="ps-foot">
              <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={retake}>{tr('photoScan.tryAgain')}</button>
              <button type="button" className="st2-sheet-cancel-btn" onClick={onClose}>{tr('common.dismiss')}</button>
            </div>
          </>
        )}

        {step === 'limit' && (
          <>
            <div className="ps-body">
              <div className="st2-sheet-icon st2-sheet-icon--accent"><AppIcon name="crown" size={30} /></div>
              <div className="st2-sheet-sub" role="alert">
                {limit.premium ? tr('photoScan.limitPremium') : tr('photoScan.limitFree')}
                {!limit.premium && ` ${canBuy ? tr('photoScan.upgradeText') : tr('photoScan.limitWeb')}`}
              </div>
            </div>
            <div className="ps-foot">
              {!limit.premium && canBuy && (
                <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={onUpgrade}>{tr('photoScan.getPremium')}</button>
              )}
              <button type="button" className="st2-sheet-cancel-btn" onClick={onClose}>{tr('common.dismiss')}</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
