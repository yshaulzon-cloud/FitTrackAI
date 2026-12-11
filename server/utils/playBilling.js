// Asking Google Play about the "remove ads" subscription (Play Developer API). It needs a service
// account that was given access to the app in Play Console; its JSON key goes in
// GOOGLE_PLAY_SERVICE_ACCOUNT on the server. Without it the app does not offer the subscription at all,
// because a purchase could not be checked.
const jwt = require('jsonwebtoken');

const PACKAGE_NAME = 'com.areto.app';
const PRODUCT_ID = 'remove_ads_monthly';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE_NAME}`;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

// "Canceled" still runs to the end of the period that was paid for. On hold, paused, pending and
// expired give nothing.
const ENTITLED = new Set([
  'SUBSCRIPTION_STATE_ACTIVE',
  'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
  'SUBSCRIPTION_STATE_CANCELED',
]);

function serviceAccount(env = process.env) {
  try {
    const sa = JSON.parse(env.GOOGLE_PLAY_SERVICE_ACCOUNT || 'null');
    return sa && sa.client_email && sa.private_key ? sa : null;
  } catch {
    return null;
  }
}

const billingReady = () => !!serviceAccount();

let cached = null; // { token, until }
async function accessToken() {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const sa = serviceAccount();
  if (!sa) throw new Error('GOOGLE_PLAY_SERVICE_ACCOUNT is not set');
  const assertion = jwt.sign({ scope: 'https://www.googleapis.com/auth/androidpublisher' }, sa.private_key, {
    algorithm: 'RS256', issuer: sa.client_email, audience: TOKEN_URL, expiresIn: 3600,
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google sign-in for billing failed: ${res.status}`);
  const data = await res.json();
  cached = { token: data.access_token, until: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

async function callGoogle(path, options = {}) {
  return fetch(`${API}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
}

// Google's answer → what we keep, or null when it is not a purchase of our product.
function readSubscription(data, now = new Date()) {
  const item = (data?.lineItems || []).find((l) => l.productId === PRODUCT_ID);
  const expiry = Date.parse(item?.expiryTime);
  if (!Number.isFinite(expiry)) return null;
  const entitled = ENTITLED.has(data.subscriptionState);
  return {
    expiresAt: new Date(entitled ? expiry : Math.min(expiry, now.getTime())),
    autoRenewing: entitled && !!item.autoRenewingPlan?.autoRenewEnabled,
    needsAcknowledge: entitled && data.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING',
    etag: data.etag, // Google wants it back when the next payment is moved
  };
}

// → what readSubscription returns; null when Google does not know the token. Throws when Google
// cannot be asked (network, wrong key), so the caller never mistakes that for "not subscribed".
async function fetchSubscription(purchaseToken) {
  const res = await callGoogle(`/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`);
  if ([400, 404, 410].includes(res.status)) return null;
  if (!res.ok) throw new Error(`Google Play subscription lookup failed: ${res.status}`);
  return readSubscription(await res.json());
}

// A purchase that is not acknowledged within three days is refunded by Google.
async function acknowledgeSubscription(purchaseToken) {
  const res = await callGoogle(
    `/purchases/subscriptions/${PRODUCT_ID}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
    { method: 'POST', body: '{}' }
  );
  if (!res.ok) throw new Error(`Google Play acknowledge failed: ${res.status}`);
}

// Moves the next payment `ms` later (days earned from friends). → the new end of the period, or null
// when Google accepted but did not say.
async function deferSubscription(purchaseToken, etag, ms) {
  const res = await callGoogle(`/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}:defer`, {
    method: 'POST',
    body: JSON.stringify({ deferralContext: { etag, deferDuration: `${Math.round(ms / 1000)}s` } }),
  });
  if (!res.ok) throw new Error(`Google Play defer failed: ${res.status}`);
  const data = await res.json();
  const expiry = Date.parse((data.itemExpiryTimeDetails || []).find((i) => i.productId === PRODUCT_ID)?.expiryTime);
  return Number.isFinite(expiry) ? new Date(expiry) : null;
}

module.exports = {
  PACKAGE_NAME, PRODUCT_ID, billingReady, readSubscription, fetchSubscription, acknowledgeSubscription, deferSubscription,
};
