// The window a league link opens: "Join <someone>'s league?". `code` is '' when the link did not hold
// a valid one. Somebody who is already a member goes straight to the league (onJoined). "Not now", the
// back button and a tap outside close it (onClose).
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { useBackHandler } from '../lib/useBackStack';
import LineIcon from './LineIcon';
import { IdentityFields, joinQuestion, leagueError, useIdentity } from './LeagueParts';

function JoinForm({ api, code, found, mine, onJoined, onClose }) {
  const { tr } = useLang();
  const identity = useIdentity(mine);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function join(e) {
    e.preventDefault();
    if (busy || !identity.ready) return;
    setBusy(true);
    setError('');
    try {
      await api('/progression/leagues/join', { method: 'POST', body: JSON.stringify({ code, ...identity.fields }) });
      onJoined(code);
    } catch (err) {
      setError(leagueError(err, tr, mine.limits.maxLeagues));
      setBusy(false);
    }
  }

  return (
    <form className="lg-sheet__form" onSubmit={join}>
      <div className="st2-sheet-title" id="league-join-title">{joinQuestion(found.owner, tr)}</div>
      <div className="st2-sheet-sub">{tr('leagues.joinText')}</div>
      {(identity.askName || identity.askRules) && (
        <div className="lg-sheet__fields"><IdentityFields identity={identity} id="lg-join-nickname" /></div>
      )}
      {error && <div className="lb-form__error" role="alert">{error}</div>}
      <button type="submit" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" disabled={busy || !identity.ready}>
        {tr('leaderboard.join')}
      </button>
      <button type="button" className="st2-sheet-cancel-btn" onClick={onClose}>{tr('common.notNow')}</button>
    </form>
  );
}

export default function LeagueJoinSheet({ api, code, onJoined, onClose }) {
  const { tr } = useLang();
  const [state, setState] = useState(null); // null = loading, { problem, retry? } or { found, mine }
  const [attempt, setAttempt] = useState(0);
  useBackHandler(true, () => { onClose(); });

  useEffect(() => {
    if (!code) { setState({ problem: tr('leagues.badLink') }); return undefined; }
    let gone = false;
    setState(null);
    (async () => {
      try {
        const [found, mine] = await Promise.all([api(`/progression/leagues/preview/${code}`), api('/progression/leagues')]);
        if (gone) return;
        if (found.member) onJoined(code);
        else if (found.full) setState({ problem: tr('leagues.full') });
        else if (mine.leagues.length >= mine.limits.maxLeagues) setState({ problem: tr('leagues.tooMany', { v1: mine.limits.maxLeagues }) });
        else setState({ found, mine });
      } catch (err) {
        if (gone) return;
        if (err?.code === 'CODE_NOT_FOUND') setState({ problem: tr('leagues.codeNotFound') });
        else setState({ problem: tr(err?.status === 429 ? 'leagues.tooManyTries' : 'leaderboard.loadError'), retry: true });
      }
    })();
    return () => { gone = true; };
  }, [code, attempt]);

  return (
    <>
      <div className="st2-overlay" onClick={onClose} />
      <div className="st2-sheet lg-sheet" role="dialog" aria-modal="true" aria-labelledby="league-join-title">
        <div className="st2-sheet-handle" aria-hidden="true" />
        <div className="st2-sheet-icon st2-sheet-icon--accent" aria-hidden="true">
          <LineIcon name="trophy" size={30} />
        </div>
        {!state && <div className="spinner lg-sheet__wait" />}
        {state?.problem && (
          <div className="lg-sheet__form">
            <div className="st2-sheet-title" id="league-join-title">{state.problem}</div>
            {state.retry && (
              <button type="button" className="st2-sheet-confirm-btn st2-sheet-confirm-btn--accent" onClick={() => setAttempt(attempt + 1)}>
                {tr('common.retry')}
              </button>
            )}
            <button type="button" className="st2-sheet-cancel-btn" onClick={onClose}>{tr('common.gotIt')}</button>
          </div>
        )}
        {state?.found && <JoinForm api={api} code={code} found={state.found} mine={state.mine} onJoined={onJoined} onClose={onClose} />}
      </div>
    </>
  );
}
