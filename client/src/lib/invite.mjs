// "Bring a friend": the invite link, the code inside it, and the code this phone is holding until the
// account is created. Pure (storage is passed in), so it can be tested.
const STORE_PAGE = 'https://play.google.com/store/apps/details?id=com.areto.app';
const KEY = 'areto_invite_code';
export const CODE_LENGTH = 8;

// Google Play keeps the `referrer` part through the install and hands it to the app.
export const inviteLink = (code) => `${STORE_PAGE}&referrer=${encodeURIComponent(`invite=${code}`)}`;

// What a person typed (spaces, small letters) → the code, or '' when it cannot be one.
export function cleanCode(value) {
  const code = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH ? code : '';
}

// What Google Play reports after an install from an invite link: "invite=ABCD2345".
export function codeFromReferrer(referrer) {
  const found = /(?:^|&)invite=([A-Za-z0-9]{8})(?:&|$)/.exec(String(referrer || ''));
  return found ? found[1].toUpperCase() : '';
}

export function heldInviteCode(storage) {
  try { return cleanCode(storage.getItem(KEY)); } catch { return ''; }
}

export function holdInviteCode(storage, value) {
  try {
    const code = cleanCode(value);
    if (code) storage.setItem(KEY, code);
    else storage.removeItem(KEY);
  } catch { /* storage unavailable */ }
}
