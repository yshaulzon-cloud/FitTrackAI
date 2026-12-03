import { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

// "Confirm it's you" sheet (security round 3, task 2). The server refuses a sensitive action
// (change password, delete the account, reset all data, export the data) with REAUTH_REQUIRED
// when the sign-in is more than 5 minutes old. AuthContext opens this sheet, the user signs in
// again with their password or with Google, and the action is retried with the fresh token.
// Every string is in Hebrew and English; nothing here says whether a password is right or the
// account exists beyond what the sign-in answer itself says.
export default function ReauthDialog({ isHe, email, onPassword, onGoogle, onCancel }) {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(null); // null | 'password' | 'google'
  const [error, setError] = useState('');
  const id = useId();
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape' && !busyRef.current) cancelRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function run(kind, fn) {
    if (busy) return;
    setBusy(kind); setError('');
    try {
      await fn();
    } catch (err) {
      setError(err?.message || (isHe ? 'האימות נכשל, נסה שוב' : 'Could not confirm, try again'));
      setBusy(null);
    }
  }

  function submit(e) {
    e.preventDefault();
    if (!password) { setError(isHe ? 'הקלד את הסיסמה שלך' : 'Type your password'); return; }
    run('password', () => onPassword(password));
  }

  const button = { width: '100%', minHeight: 50, borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit', fontSize: 15.5 };
  const text = { fontSize: 14.5, lineHeight: 1.6, color: 'var(--text-2)', marginTop: 8 };

  return createPortal(
    <>
      {/* Above every other sheet (GoalReachedSheet uses 10060/10061). */}
      <div onClick={() => { if (!busy) onCancel(); }}
        style={{ position: 'fixed', inset: 0, background: 'rgba(4,7,12,.68)', backdropFilter: 'blur(2px)', zIndex: 10070 }} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
        dir={isHe ? 'rtl' : 'ltr'}
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10071, maxWidth: 520, margin: '0 auto',
          maxHeight: '90vh', overflowY: 'auto', outline: 'none',
          background: 'var(--surface-elev)', borderRadius: '28px 28px 0 0', borderTop: '1px solid var(--border-subtle)',
          padding: '12px 24px calc(env(safe-area-inset-bottom, 0px) + 22px)',
        }}
      >
        <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--border)', margin: '0 auto 18px' }} />
        <h2 id={`${id}-title`} style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.35, color: 'var(--text-1)', margin: 0 }}>
          {isHe ? 'אימות זהות' : "Confirm it's you"}
        </h2>
        <div id={`${id}-desc`} style={text}>
          {isHe
            ? 'כדי להגן על החשבון, פעולה רגישה דורשת התחברות מחדש. הקלד את הסיסמה או המשך עם Google.'
            : 'To protect your account, this action needs a fresh sign-in. Type your password or continue with Google.'}
        </div>
        {email && <div dir="ltr" style={{ ...text, fontSize: 13.5, color: 'var(--text-3)', textAlign: isHe ? 'right' : 'left', overflowWrap: 'anywhere' }}>{email}</div>}

        <form onSubmit={submit} style={{ marginTop: 14 }}>
          <label htmlFor={`${id}-pw`} style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>
            {isHe ? 'סיסמה' : 'Password'}
          </label>
          {/* LTR like the password itself, so the show/hide button sits at the end of the typed text. */}
          <div dir="ltr" style={{ position: 'relative' }}>
            <input
              id={`${id}-pw`}
              ref={inputRef}
              className="field-input"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              dir="ltr"
              value={password}
              onChange={(e) => { setPassword(e.target.value); if (error) setError(''); }}
              disabled={!!busy}
              style={{ width: '100%', paddingInlineEnd: 64 }}
            />
            <button type="button" onClick={() => setShow((s) => !s)}
              aria-label={show ? (isHe ? 'הסתר סיסמה' : 'Hide password') : (isHe ? 'הצג סיסמה' : 'Show password')}
              style={{ position: 'absolute', insetInlineEnd: 6, top: '50%', transform: 'translateY(-50%)', minHeight: 40, padding: '0 10px',
                background: 'transparent', border: 'none', color: 'var(--text-3)', fontFamily: 'inherit', fontSize: 13, cursor: 'pointer' }}>
              {show ? (isHe ? 'הסתר' : 'Hide') : (isHe ? 'הצג' : 'Show')}
            </button>
          </div>
          {error && <div role="alert" style={{ ...text, color: 'var(--danger, #ff6b6b)', fontWeight: 600 }}>{error}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
            <button type="submit" disabled={!!busy}
              style={{ ...button, border: 'none', fontWeight: 700, background: 'linear-gradient(135deg,#36E8C6,#1EC0A2)', color: '#04241B', opacity: busy && busy !== 'password' ? 0.6 : 1 }}>
              {busy === 'password' ? (isHe ? 'מאמת…' : 'Checking…') : (isHe ? 'אישור' : 'Confirm')}
            </button>
            <button type="button" disabled={!!busy} onClick={() => run('google', onGoogle)}
              style={{ ...button, fontWeight: 600, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-1)', opacity: busy && busy !== 'google' ? 0.6 : 1 }}>
              {busy === 'google' ? (isHe ? 'מתחבר…' : 'Connecting…') : (isHe ? 'המשך עם Google' : 'Continue with Google')}
            </button>
            <button type="button" disabled={!!busy} onClick={onCancel}
              style={{ ...button, minHeight: 44, fontWeight: 600, background: 'transparent', border: 'none', color: 'var(--text-3)' }}>
              {isHe ? 'ביטול' : 'Cancel'}
            </button>
          </div>
        </form>
      </div>
    </>,
    document.body,
  );
}
