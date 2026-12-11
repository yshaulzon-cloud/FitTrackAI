// Private league codes and the link that carries one: https://app.digtal-c.co.il/league/ABCD2345
// Also holds the code of a link that was opened until it can be offered (somebody who is not signed in
// yet is asked after they are). Pure (storage is passed in), so it can be tested.
export const LINK_HOST = 'app.digtal-c.co.il';
const PREFIX = '/league/';
const KEY = 'areto_league_code';
const CHANGED = 'areto:league-link';
// The same characters as CODE_ALPHABET in server/utils/adFree.js.
const CODE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;

export const leagueLink = (code) => `https://${LINK_HOST}${PREFIX}${code}`;

// What a person typed (spaces, dashes, small letters) → the code, or '' when it cannot be one.
export function cleanLeagueCode(value) {
  const code = String(value || '').toUpperCase().replace(/[\s-]/g, '');
  return CODE.test(code) ? code : '';
}

// The end of a link's path → the code, or ''. A link gets no forgiveness: exactly a code.
export function codeFromPath(path) {
  const found = /^\/league\/([A-Za-z0-9]+)\/?$/.exec(String(path || ''));
  const code = found ? found[1].toUpperCase() : '';
  return CODE.test(code) ? code : '';
}

// An address that opened the app → the code, or '' when it is not a league link of ours.
export function codeFromLink(url) {
  try {
    const link = new URL(url);
    return link.protocol === 'https:' && link.hostname === LINK_HOST ? codeFromPath(link.pathname) : '';
  } catch {
    return '';
  }
}

export function heldLeagueCode(storage) {
  try { return cleanLeagueCode(storage.getItem(KEY)); } catch { return ''; }
}

// '' forgets it. `target` hears about a new one (a link opened while the app is already running).
export function holdLeagueCode(storage, value, target = globalThis.window) {
  try {
    const code = cleanLeagueCode(value);
    if (code) storage.setItem(KEY, code);
    else storage.removeItem(KEY);
    if (code) target?.dispatchEvent(new Event(CHANGED));
  } catch { /* storage unavailable */ }
}

export function onLeagueLink(fn, target = globalThis.window) {
  target?.addEventListener(CHANGED, fn);
  return () => target?.removeEventListener(CHANGED, fn);
}
