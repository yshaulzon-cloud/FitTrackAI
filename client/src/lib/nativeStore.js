// The two things only the Android app can ask Google Play: where this install came from (an invite
// link), and the "remove ads" subscription. The native side is AretoBillingPlugin.java and
// AretoInstallReferrerPlugin.java. Everything here does nothing on the web.
//
// A Capacitor plugin is a proxy that answers every property, so it is never returned from an async
// function (it would be treated as a promise): it travels inside an object.
import { adsSupported as onAndroid } from './ads';
import { codeFromReferrer, heldInviteCode, holdInviteCode } from './invite.mjs';

const CHECKED_KEY = 'areto_referrer_checked';

const plugins = {};
async function plugin(name) {
  if (!plugins[name]) {
    const { registerPlugin } = await import('@capacitor/core');
    plugins[name] = { it: registerPlugin(name) };
  }
  return plugins[name];
}

// Once per install: if the app was installed from a friend's link, keep their code for the sign-up.
export async function readInstallInvite() {
  if (!onAndroid()) return;
  try {
    if (localStorage.getItem(CHECKED_KEY)) return;
    const { it } = await plugin('AretoInstallReferrer');
    const { referrer } = await it.getReferrer();
    const code = codeFromReferrer(referrer);
    if (code && !heldInviteCode(localStorage)) holdInviteCode(localStorage, code);
    localStorage.setItem(CHECKED_KEY, '1');
  } catch (err) {
    console.warn('Install referrer:', err?.message || err); // tried again on the next start
  }
}

// → the price as Google Play writes it in the person's currency ("₪7.90"), or null when the
// subscription cannot be bought here.
export async function subscriptionPrice(productId, basePlanId) {
  if (!onAndroid()) return null;
  try {
    const { it } = await plugin('AretoBilling');
    return (await it.getSubscription({ productId, basePlanId })).price || null;
  } catch (err) {
    console.warn('Subscription price:', err?.message || err);
    return null;
  }
}

// Opens Google Play's purchase window. → the purchase token. Rejects with code 'CANCELED' when the
// person closed it, 'PENDING' when the payment is still waiting.
export async function buySubscription(productId, basePlanId, accountId) {
  const { it } = await plugin('AretoBilling');
  return (await it.purchase({ productId, basePlanId, accountId })).purchaseToken;
}

// → the token of a subscription this Google account already has, or null.
export async function ownedSubscription(productId) {
  if (!onAndroid()) return null;
  const { it } = await plugin('AretoBilling');
  return (await it.getOwned({ productId })).purchaseToken || null;
}
