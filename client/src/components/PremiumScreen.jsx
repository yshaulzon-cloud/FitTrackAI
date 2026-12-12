// Settings → Premium: photo meal scans and no ads, one Google Play subscription with a monthly and a
// yearly plan. What a purchase is worth is decided by the server (utils/premium.js); this screen opens
// Google's purchase window and passes the purchase token on.
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { applyAdFreeStatus } from '../lib/ads';
import { buySubscription, ownedSubscription, subscriptionPrice } from '../lib/nativeStore';
import { fmtDate } from '../lib/format.mjs';

const PACKAGE = 'com.areto.app';
const PLANS = ['yearly', 'monthly'];
const PLAN_NAME = { yearly: 'premium.yearly', monthly: 'premium.monthly' };

export default function PremiumScreen({ api }) {
  const { tr } = useLang();
  const [status, setStatus] = useState(null); // the answer of GET /user/premium
  const [loadFailed, setLoadFailed] = useState(false);
  const [prices, setPrices] = useState({});   // { monthly: '₪19.90', yearly: '₪199.00' } as Google writes them
  const [plan, setPlan] = useState('yearly');
  const [busy, setBusy] = useState('');       // '' | 'buy' | 'restore'
  const [note, setNote] = useState('');

  async function show(next) {
    setStatus(next);
    // Premium includes "no ads": the ads stop right away
    try { applyAdFreeStatus(await api('/user/ad-free')); } catch { /* the next start picks it up */ }
  }

  async function load() {
    setLoadFailed(false);
    try {
      const next = await api('/user/premium');
      setStatus(next);
      if (next.billingReady) {
        const [yearly, monthly] = await Promise.all(PLANS.map((p) => subscriptionPrice(next.productId, p)));
        setPrices({ monthly, yearly });
      }
    } catch (err) {
      console.error('Premium:', err);
      setLoadFailed(true);
    }
  }
  useEffect(() => { load(); }, []);

  const report = async (purchaseToken) => show(await api('/user/premium', {
    method: 'POST', body: JSON.stringify({ purchaseToken }),
  }));

  async function buy() {
    setBusy('buy');
    setNote('');
    try {
      await report(await buySubscription(status.productId, plan, status.accountId));
    } catch (err) {
      // `status` is set only on the server's own errors, whose text is already in the person's language
      if (err.code === 'PENDING') setNote(tr('premium.pending'));
      else if (err.code !== 'CANCELED') setNote(err.status ? err.message : tr('premium.buyFailed'));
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
      else setNote(tr('premium.nothingToRestore'));
    } catch (err) {
      setNote(err.status ? err.message : tr('premium.buyFailed'));
    } finally {
      setBusy('');
    }
  }

  if (!status) {
    return (
      <div className="st2-screen">
        {loadFailed ? (
          <div className="card ra-card">
            <p className="ra-text" role="status">{tr('premium.loadFailed')}</p>
            <button type="button" className="ra-button" onClick={load}>{tr('premium.retry')}</button>
          </div>
        ) : <div className="spinner" />}
      </div>
    );
  }

  const day = (value) => fmtDate(new Date(value), { day: 'numeric', month: 'long', year: 'numeric' });
  const canBuy = status.billingReady && !!(prices.monthly || prices.yearly);

  return (
    <div className="st2-screen">
      <div className={`ra-status${status.active ? ' ra-status--on' : ''}`} role="status">
        {status.active ? tr('premium.activeUntil', { date: day(status.premiumUntil) }) : tr('premium.notActive')}
      </div>

      <div className="card ra-card">
        <h3 className="ra-title">{tr('premium.whatYouGet')}</h3>
        <ul className="ps-benefits">
          <li>{tr('premium.benefitScan')}</li>
          <li>{tr('premium.benefitNoAds')}</li>
        </ul>
        <p className="ra-count">{tr('premium.scansLeft', { count: status.scansLeft, limit: status.scansLimit })}</p>
        {!status.active && <p className="ra-fine">{tr('premium.freeNote', { count: status.freePerMonth })}</p>}
      </div>

      <div className="card ra-card">
        <h3 className="ra-title">{tr('premium.title')}</h3>
        {status.active ? (
          <>
            <p className="ra-text">
              {status.autoRenewing ? tr('premium.renewsOn', { date: day(status.premiumUntil) }) : tr('premium.endsOn', { date: day(status.premiumUntil) })}
            </p>
            <a
              className="ra-button"
              href={`https://play.google.com/store/account/subscriptions?sku=${status.productId}&package=${PACKAGE}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {tr('premium.manage')}
            </a>
          </>
        ) : canBuy ? (
          <>
            <div className="ps-plans" role="radiogroup" aria-label={tr('premium.title')}>
              {PLANS.filter((p) => prices[p]).map((p) => (
                <button
                  key={p} type="button" role="radio" aria-checked={plan === p}
                  className={`ps-plan${plan === p ? ' ps-plan--on' : ''}`}
                  onClick={() => setPlan(p)} disabled={!!busy}
                >
                  <span className="ps-plan-name">{tr(PLAN_NAME[p])}</span>
                  <span className="ps-plan-price">{tr(p === 'yearly' ? 'premium.perYear' : 'premium.perMonth', { price: prices[p] })}</span>
                </button>
              ))}
            </div>
            <button type="button" className="ra-button ra-button--main" onClick={buy} disabled={!!busy}>
              {busy === 'buy' ? tr('premium.opening') : tr('premium.buy')}
            </button>
            <button type="button" className="ra-link-button" onClick={restore} disabled={!!busy}>
              {tr('premium.restore')}
            </button>
            <p className="ra-fine">{tr('premium.terms')}</p>
          </>
        ) : (
          <p className="ra-text">{tr('premium.androidOnly')}</p>
        )}
      </div>

      {note && <p className="ra-note" role="status">{note}</p>}
    </div>
  );
}
