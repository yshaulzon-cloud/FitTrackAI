// "Watch a short video and go without ads for a while". Shown at the bottom of Today, only in the
// Android app, only while ads are on and the owner offers the video.
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { adsSupported, getAdSettings, getAdState, subscribeAds, watchRewardedAd } from '../lib/ads';
import { rewardOffered } from '../lib/adPolicy.mjs';

export default function AdFreeOffer() {
  const { tr } = useLang();
  const [, setTick] = useState(0);
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'unavailable'

  useEffect(() => subscribeAds(() => setTick((n) => n + 1)), []);

  const settings = getAdSettings();
  if (!adsSupported() || !rewardOffered(settings, getAdState(), Date.now())) return null;

  async function watch() {
    setStatus('loading');
    try {
      await watchRewardedAd();
      setStatus('idle');
    } catch (err) {
      console.warn('Rewarded ad:', err?.message || err);
      setStatus('unavailable');
    }
  }

  return (
    <div className="card ad-offer">
      <p className="ad-offer__title">{tr('ads.offerTitle', { count: settings.rewardedAdFreeHours })}</p>
      <p className="ad-offer__text">{tr('ads.offerText')}</p>
      <button type="button" className="ad-offer__button" onClick={watch} disabled={status === 'loading'}>
        {status === 'loading' ? tr('ads.offerLoading') : tr('ads.offerButton')}
      </button>
      {status === 'unavailable' && <p className="ad-offer__note" role="status">{tr('ads.offerUnavailable')}</p>}
    </div>
  );
}
