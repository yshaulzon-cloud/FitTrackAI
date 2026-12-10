// The owner's control over the ads in the Android app: which kinds, on which screens, how often.
// Saved on the server, so a change reaches the phones without a new release.
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { AD_NUMBER_LIMITS } from '../lib/adPolicy.mjs';
import { TEST_ADS } from '../lib/adIds.mjs';
import { setAdSettings } from '../lib/ads';

export default function AdSettingsCard({ api }) {
  const { tr } = useLang();
  const [values, setValues] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // 'saved' | 'saveFailed' | 'loadFailed'

  useEffect(() => {
    api('/user/ads').then(setValues).catch((err) => {
      console.error('Admin ads error:', err);
      setNote('loadFailed');
    });
  }, []);

  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setNote(null);
  };

  async function save() {
    setBusy(true);
    try {
      // A number field holds text while it is typed in: bring it into range before sending.
      const body = { ...values };
      for (const [name, { min, max }] of Object.entries(AD_NUMBER_LIMITS)) {
        const n = Math.round(Number(body[name]));
        body[name] = body[name] !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
      }
      const saved = await api('/admin/ads', { method: 'PUT', body: JSON.stringify(body) });
      setValues(saved);
      setAdSettings(saved);
      setNote('saved');
    } catch (err) {
      console.error('Admin ads error:', err);
      setNote('saveFailed');
    } finally {
      setBusy(false);
    }
  }

  const toggle = (name, label, { off = false, sub = false } = {}) => (
    <label className={`ad-set__row${sub ? ' ad-set__row--sub' : ''}${off ? ' ad-set__row--off' : ''}`}>
      <span>{label}</span>
      <input type="checkbox" checked={!!values[name]} disabled={off} onChange={(e) => set(name, e.target.checked)} />
    </label>
  );

  const number = (name, label, off) => (
    <label className={`ad-set__row ad-set__row--sub${off ? ' ad-set__row--off' : ''}`}>
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={AD_NUMBER_LIMITS[name].min}
        max={AD_NUMBER_LIMITS[name].max}
        value={values[name]}
        disabled={off}
        onChange={(e) => set(name, e.target.value)}
      />
    </label>
  );

  return (
    <div className="card ad-set">
      <div className="card-header"><h3>{tr('adminAds.title')}</h3></div>
      {TEST_ADS && <p className="ad-set__note">{tr('adminAds.testNote')}</p>}
      {!values && note === 'loadFailed' && <p className="ad-set__note" role="status">{tr('adminAds.loadFailed')}</p>}
      {values && (
        <>
          {toggle('enabled', tr('adminAds.enabled'))}

          <div className="ad-set__group">
            {toggle('bannerEnabled', tr('adminAds.banner'), { off: !values.enabled })}
            {toggle('bannerOnToday', tr('adminAds.bannerToday'), { sub: true, off: !values.enabled || !values.bannerEnabled })}
            {toggle('bannerOnNutrition', tr('adminAds.bannerNutrition'), { sub: true, off: !values.enabled || !values.bannerEnabled })}
            {toggle('bannerOnJourney', tr('adminAds.bannerJourney'), { sub: true, off: !values.enabled || !values.bannerEnabled })}
          </div>

          <div className="ad-set__group">
            {toggle('interstitialEnabled', tr('adminAds.fullScreen'), { off: !values.enabled })}
            {toggle('interstitialAfterWorkout', tr('adminAds.afterWorkout'), { sub: true, off: !values.enabled || !values.interstitialEnabled })}
            {number('interstitialEveryMeals', tr('adminAds.everyMeals'), !values.enabled || !values.interstitialEnabled)}
            {number('interstitialMaxPerDay', tr('adminAds.maxPerDay'), !values.enabled || !values.interstitialEnabled)}
            {number('interstitialMinMinutes', tr('adminAds.minMinutes'), !values.enabled || !values.interstitialEnabled)}
          </div>

          <div className="ad-set__group">
            {toggle('rewardedEnabled', tr('adminAds.rewarded'), { off: !values.enabled })}
            {number('rewardedAdFreeHours', tr('adminAds.adFreeHours'), !values.enabled || !values.rewardedEnabled)}
          </div>

          <button type="button" className="ad-set__save" onClick={save} disabled={busy}>
            {busy ? tr('adminAds.saving') : tr('adminAds.save')}
          </button>
          {note === 'saved' && <p className="ad-set__note" role="status">{tr('adminAds.saved')}</p>}
          {note === 'saveFailed' && <p className="ad-set__note" role="status">{tr('adminAds.saveFailed')}</p>}
        </>
      )}
    </div>
  );
}
