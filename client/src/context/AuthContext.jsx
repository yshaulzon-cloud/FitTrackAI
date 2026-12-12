import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { getEffectiveLang } from './LanguageContext';
import ReauthDialog from '../components/ReauthDialog';
import { fetchOrNetworkError, readJsonSafe, serverMessage } from '../lib/netError.mjs';
import { setWorkoutQuietUntil } from '../lib/notifications';
import { forgetAdFreeStatus } from '../lib/ads';
import { heldInviteCode, holdInviteCode } from '../lib/invite.mjs';
import { readInstallInvite } from '../lib/nativeStore';
import { useLang } from './LanguageContext';

const AuthContext = createContext(null);

// Production: VITE_API_URL points to the Render deployment (the Render service name was kept from the original deploy and may not match the current app name)
// Dev: falls back to local Express on port 3001
const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');

export function AuthProvider({ children }) {
  const { tr } = useLang();
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);
  // The latest token, for a request retried after the "confirm it's you" sheet (the closure's
  // `token` would still be the old one).
  const tokenRef = useRef(token);
  tokenRef.current = token;
  // The open "confirm it's you" sheet (security round 3, task 2): { resolve, reject } of the
  // request(s) waiting for it, or null. One sheet serves every request that needs it at once.
  const [reauth, setReauth] = useState(null);
  const reauthPending = useRef(null);

  useEffect(() => {
    if (token) {
      fetchProfile();
    } else {
      setLoading(false);
      readInstallInvite(); // installed from a friend's link? keep their code for the sign-up
    }
  }, []);

  async function fetchProfile() {
    try {
      const res = await fetch(`${API_BASE}/user/profile`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data);
      } else if (res.status === 401) {
        sessionStorage.setItem('logoutReason', 'session_expired');
        logout();
      }
      // Other server errors (500, 503) — keep token, just stop loading
    } catch {
      // Network error — keep token, don't logout
    } finally {
      setLoading(false);
    }
  }

  function pickMsg(data) {
    // the server words its messages in Hebrew and English only
    if (getEffectiveLang() === 'he') return data.messageHe || data.message || serverMessage(tr);
    return data.messageEn || data.message || serverMessage(tr);
  }

  // fetch + JSON that never leaks "Failed to fetch" or "Unexpected token <" to the screen (QA Q3):
  // a dropped connection becomes a localised error with code NETWORK, a non-JSON body becomes {}.
  async function request(url, options) {
    const res = await fetchOrNetworkError(fetch, url, options, tr);
    const data = await readJsonSafe(res);
    return { res, data };
  }

  async function login(email, password) {
    const { res, data } = await request(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new Error(pickMsg(data));
    localStorage.setItem('token', data.token);
    setToken(data.token);
    setUser(data.user);
    return data;
  }

  const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '674273831957-r79t2lo52fpddlairlldu9gvihkjvf7h.apps.googleusercontent.com';

  // Detects whether we're running inside a Capacitor native shell (Android/iOS).
  // On native we use the @codetrix-studio plugin (returns an ID token).
  // On web we use Google Identity Services (returns an access token via popup).
  function isCapacitorNative() {
    return typeof window !== 'undefined'
      && window.Capacitor
      && typeof window.Capacitor.isNativePlatform === 'function'
      && window.Capacitor.isNativePlatform();
  }

  async function loginWithGoogleNative() {
    const { GoogleAuth } = await import('@codetrix-studio/capacitor-google-auth');
    try {
      GoogleAuth.initialize({
        clientId: GOOGLE_CLIENT_ID,
        scopes: ['profile', 'email'],
      });
    } catch { /* already initialized */ }
    // The plugin caches the last-used Google account and silently
    // re-signs-in with it, skipping the account picker. Sign out first so
    // the picker always shows, letting the user choose a different account.
    await GoogleAuth.signOut().catch(() => {});
    const googleUser = await GoogleAuth.signIn();
    const idToken = googleUser.authentication.idToken;
    if (!idToken) throw new Error('Google did not return an ID token');
    return { idToken };
  }

  // Web flow: open Google's popup, receive an access token, send it to the
  // backend which verifies it via Google's tokeninfo endpoint.
  function loginWithGoogleWeb() {
    return new Promise((resolve, reject) => {
      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        reject(new Error('Google login isn\'t available. Please refresh the page.'));
        return;
      }
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: 'openid email profile',
        callback: (response) => {
          if (response.error) {
            reject(new Error(response.error_description || response.error));
            return;
          }
          if (!response.access_token) {
            reject(new Error('Google did not return an access token'));
            return;
          }
          resolve({ accessToken: response.access_token });
        },
        error_callback: (err) => {
          reject(new Error(err?.message || 'Google login was canceled'));
        },
      });
      tokenClient.requestAccessToken({ prompt: 'select_account' });
    });
  }

  // deferCommit=true verifies with Google and returns { token, user } WITHOUT
  // logging the user into the app (no context/localStorage change). The
  // password-recovery flow uses this so it can set a new password first and
  // only then finish logging in — otherwise the router would redirect away
  // from the recovery screen the instant `user` is set.
  // existingOnly=true never creates an account (the server answers NO_ACCOUNT): used to confirm
  // the identity of a signed-in user.
  async function loginWithGoogle({ deferCommit = false, existingOnly = false } = {}) {
    const credential = isCapacitorNative()
      ? await loginWithGoogleNative()
      : await loginWithGoogleWeb();

    const { res, data } = await request(`${API_BASE}/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(existingOnly ? { ...credential, existingOnly: true } : { ...credential, ...invitedBy() }),
    });
    if (!res.ok) throw new Error(pickMsg(data));
    if (!existingOnly) holdInviteCode(localStorage, ''); // used, or this account already existed
    if (!deferCommit) commitAuth(data.token, data.user);
    return data;
  }

  // Finalize login: persist the token and flip the app into its authed state.
  function commitAuth(newToken, newUser) {
    localStorage.setItem('token', newToken);
    setToken(newToken);
    setUser(newUser);
  }

  // A friend's invite code, sent with the sign-up (only when there is one).
  function invitedBy() {
    const ref = heldInviteCode(localStorage);
    return ref ? { ref } : {};
  }

  async function register(email, password) {
    const { res, data } = await request(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, ...invitedBy() }),
    });
    if (!res.ok) throw new Error(pickMsg(data));
    holdInviteCode(localStorage, '');
    localStorage.setItem('token', data.token);
    setToken(data.token);
    setUser(data.user);
    return data;
  }

  function logout() {
    if (reauthPending.current) { reauthPending.current.reject(cancelledError()); reauthPending.current = null; setReauth(null); }
    localStorage.removeItem('token');
    // "Workout goal reached" belongs to this user: the next one starts with reminders on.
    setWorkoutQuietUntil(null, { sync: false });
    forgetAdFreeStatus();
    setToken(null);
    setUser(null);
  }

  // Only the token changes: the signed-in user stays as loaded (a sign-in answer carries less
  // than the profile does).
  function replaceToken(newToken) {
    localStorage.setItem('token', newToken);
    tokenRef.current = newToken;
    setToken(newToken);
  }

  // A fresh sign-in with the account's own password, without leaving the screen: used by the
  // "confirm it's you" sheet and after a password change (which ends every older session).
  async function refreshSessionWithPassword(password, email = user?.email) {
    const { res, data } = await request(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new Error(pickMsg(data));
    replaceToken(data.token);
    return data;
  }

  async function refreshSessionWithGoogle() {
    const isHe = getEffectiveLang() === 'he';
    const data = await loginWithGoogle({ deferCommit: true, existingOnly: true });
    // A different Google account must not take over the session of the signed-in one.
    const myId = user?.id || user?._id;
    if (!data?.user?.id || (myId && String(data.user.id) !== String(myId))) {
      throw new Error(tr('authContext.thisGoogleAccountIsNot'));
    }
    replaceToken(data.token);
    return data;
  }

  function cancelledError() {
    const isHe = getEffectiveLang() === 'he';
    const err = new Error(tr('authContext.cancelled'));
    err.code = 'REAUTH_CANCELLED';
    return err;
  }

  // Opens the sheet (or joins the one already open). Resolves once a fresh token is in place.
  function askReauth() {
    if (reauthPending.current) return reauthPending.current.promise;
    let resolve; let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    reauthPending.current = { promise, resolve, reject };
    setReauth(reauthPending.current);
    return promise;
  }
  function finishReauth(ok) {
    const p = reauthPending.current;
    reauthPending.current = null;
    setReauth(null);
    if (!p) return;
    if (ok) p.resolve(); else p.reject(cancelledError());
  }

  async function api(path, options = {}) {
    const send = () => request(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenRef.current}`,
        ...options.headers,
      },
    });
    let { res, data } = await send();
    // A sensitive action with a sign-in older than 5 minutes: confirm, then try once more.
    if (res.status === 401 && data.code === 'REAUTH_REQUIRED') {
      await askReauth();
      ({ res, data } = await send());
    }
    // The session itself is no longer valid (signed out from every device, password changed,
    // account gone): back to the sign-in screen, as on app start.
    if (res.status === 401 && data.code === 'SESSION_INVALID' && tokenRef.current) {
      sessionStorage.setItem('logoutReason', 'session_expired');
      logout();
    }
    if (!res.ok) {
      // `code` / `status` let a caller react to a specific failure (e.g. FOOD_NOT_FOUND)
      // without parsing the translated message.
      const err = new Error(pickMsg(data));
      err.code = data.code;
      err.status = res.status;
      err.data = data; // the rest of the answer (e.g. { premium, used, limit } of SCAN_LIMIT)
      throw err;
    }
    return data;
  }

  function updateUser(data) {
    setUser((prev) => ({ ...prev, ...data }));
  }

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, loginWithGoogle, commitAuth, register, logout, api, updateUser, fetchProfile, refreshSessionWithPassword }}
    >
      {children}
      {reauth && (
        <ReauthDialog
          isHe={getEffectiveLang() === 'he'}
          email={user?.email}
          onPassword={async (pw) => { await refreshSessionWithPassword(pw); finishReauth(true); }}
          onGoogle={async () => { await refreshSessionWithGoogle(); finishReauth(true); }}
          onCancel={() => finishReauth(false)}
        />
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
