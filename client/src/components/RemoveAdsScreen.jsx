// Settings → Remove ads: until when there are none, and the two ways to get there (bring a friend,
// or a monthly subscription through Google Play).
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { applyAdFreeStatus } from '../lib/ads';
import { buySubscription, ownedSubscription, subscriptionPrice } from '../lib/nativeStore';
import { fmtDate } from '../lib/format.mjs';
import InviteSheet from './InviteSheet';

const PACKAGE = 'com.areto.app';

export default function RemoveAdsScreen({ api }) {
  const { tr } = useLang();
  const [status, setStatus] = useState(null); // the answer of GET /user/ad-free
  const [loadFailed, setLoadFailed] = useState(false);
  const [price, setPrice] = useState(null);
  const [code, setCode] = useState(null); // set → the invite sheet is open
  const [busy, setBusy] = useState(''); // '' | 'invite' | 'buy' | 'restore'
  const [note, setNote] = useState('');

  const show = (next) => {
    setStatus(next);
    applyAdFreeStatus(next); // the ads stop (or return) right away
  };

  async function load() {
    setLoadFailed(false);
    try {
      const next = await api('/user/ad-free');
      show(next);
      if (next.billingReady) setPrice(await subscriptionPrice(next.productId));
    } catch (err) {
      console.error('Remove ads:', err);
      setLoadFailed(true);
    }
  }
  useEffect(() => { load(); }, []);

  async function invite() {
    setBusy('invite');
    setNote('');
    try {
      setCode((await api('/user/referral-code', { method: 'POST' })).code);
    } catch (err) {
      setNote(err.message);
    } finally {
      setBusy('');
    }
  }

  const report = async (purchaseToken) => show(await api('/user/subscription', {
    method: 'POST', body: JSON.stringify({ purchaseToken }),
  }));

  async function buy() {
    setBusy('buy');
    setNote('');
    try {
      await report(await buySubscription(status.productId));
    } catch (err) {
      // `status` is set only on the server's own errors, whose text is already in the person's language
      if (err.code === 'PENDING') setNote(tr('removeAds.pending'));
      else if (err.code !== 'CANCELED') setNote(err.status ? err.message : tr('removeAds.buyFailed'));
    } finally {
      setBusy('');
    }
  }

  async function restore() {
    setBusy('restore');
    setNote('');
    try {
      const token = await ownedSubscription(status.productId);
      if (token) await report(token);
      else setNote(tr('removeAds.nothingToRestore'));
    } catch (err) {
      setNote(err.status ? err.message : tr('removeAds.buyFailed'));
    } finally {
      setBusy('');
    }
  }

  if (!status) {
    return (
      <div className="st2-screen">
        {loadFailed ? (
          <div className="card ra-card">
            <p className="ra-text" role="status">{tr('removeAds.loadFailed')}</p>
            <button type="button" className="ra-button" onClick={load}>{tr('removeAds.retry')}</button>
          </div>
        ) : <div className="spinner" />}
      </div>
    );
  }

  const day = (value) => fmtDate(new Date(value), { day: 'numeric', month: 'long', year: 'numeric' });
  const subscribed = !!status.subscribedUntil;

  return (
    <div className="st2-screen">
      <div className={`ra-status${status.adFreeUntil ? ' ra-status--on' : ''}`} role="status">
        {status.adFreeUntil
          ? tr('removeAds.freeUntil', { date: day(status.adFreeUntil) })
          : tr('removeAds.hasAds')}
      </div>

      <div className="card ra-card">
        <h3 className="ra-title">{tr('removeAds.inviteTitle')}</h3>
        <p className="ra-text">{tr('removeAds.inviteText')}</p>
        {status.friends > 0 && <p className="ra-count">{tr('removeAds.friends', { count: status.friends })}</p>}
        <button type="button" className="ra-button ra-button--main" onClick={invite} disabled={!!busy}>
          {tr('removeAds.invite')}
        </button>
      </div>

      {(price || subscribed) && (
        <div className="card ra-card">
          <h3 className="ra-title">{tr('removeAds.payTitle')}</h3>
          {subscribed ? (
            <>
              <p className="ra-text">
                {status.autoRenewing
                  ? tr('removeAds.renewsOn', { date: day(status.subscribedUntil) })
                  : tr('removeAds.endsOn', { date: day(status.subscribedUntil) })}
              </p>
              <a
                className="ra-button"
                href={`https://play.google.com/store/account/subscriptions?sku=${status.productId}&package=${PACKAGE}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {tr('removeAds.manage')}
              </a>
            </>
          ) : (
            <>
              <p className="ra-price">{tr('removeAds.perMonth', { price })}</p>
              {/* can be bought while there is time from friends: that time is used first (the server
                  pushes the next payment back by it) */}
              {status.adFreeUntil && (
                <p className="ra-text">{tr('removeAds.friendsFirst', { date: day(status.adFreeUntil) })}</p>
              )}
              <button type="button" className="ra-button ra-button--main" onClick={buy} disabled={!!busy}>
                {busy === 'buy' ? tr('removeAds.opening') : tr('removeAds.buy')}
              </button>
              <button type="button" className="ra-link-button" onClick={restore} disabled={!!busy}>
                {tr('removeAds.restore')}
              </button>
            </>
          )}
          <p className="ra-fine">{tr('removeAds.terms')}</p>
        </div>
      )}

      {note && <p className="ra-note" role="status">{note}</p>}
      {code && <InviteSheet code={code} onClose={() => { setCode(null); load(); }} />}
    </div>
  );
}
