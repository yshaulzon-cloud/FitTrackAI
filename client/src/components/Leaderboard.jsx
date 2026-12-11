// Journey → Leaders: the public weekly XP table and my private leagues, and the public table's
// membership controls (also in Settings → Privacy).
// Opt-in: nothing is shown about anyone until they accept the rules and join with a nickname, and only
// participants see the table. The server sends nickname, weekly XP, rank, "this is me" and a random row
// handle for reporting or hiding it (Google Play's user-generated-content rules) — nothing else.
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { useLegal } from '../context/LegalContext';
import LineIcon from './LineIcon';
import BoardTable, { LoadState } from './BoardTable';
import Leagues from './Leagues';

function useBoard(api) {
  const [board, setBoard] = useState(null);
  const [failed, setFailed] = useState(false);
  async function load() {
    setFailed(false);
    try {
      setBoard(await api('/progression/leaderboard'));
    } catch (err) {
      console.error('Leaderboard load error:', err);
      setFailed(true);
    }
  }
  useEffect(() => { load(); }, []);
  return { board, setBoard, failed, load };
}

// Join (not a member yet) or rename and leave (member). `onChange` gets the new table.
function Membership({ api, board, onChange }) {
  const { tr } = useLang();
  const { openTerms } = useLegal();
  const [name, setName] = useState(board.nickname || '');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const length = [...name.trim()].length;
  const unchanged = board.joined && name.trim() === board.nickname;
  const ready = !busy && length >= 2 && !unchanged && (board.joined || agreed);

  async function send(method, body) {
    setBusy(true);
    setError('');
    try {
      const next = await api('/progression/leaderboard', { method, ...(body && { body: JSON.stringify(body) }) });
      setName(next.nickname || '');
      onChange(next);
    } catch (err) {
      const known = { INVALID_NICKNAME: 'leaderboard.badNickname', NICKNAME_REMOVED: 'leaderboard.nameRemoved' }[err?.code];
      setError(tr(known || 'common.couldnTSaveTryAgain'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="lb-form" onSubmit={(e) => { e.preventDefault(); if (ready) send('PUT', { nickname: name, ...(!board.joined && { acceptRules: true }) }); }}>
      {board.removed && !board.joined && <p className="lb-form__error">{tr('leaderboard.removed')}</p>}
      {!board.joined && (
        <>
          <p className="lb-rules">{tr('leaderboard.rules')}</p>
          <label className="lb-agree">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>{tr('leaderboard.agree')}</span>
          </label>
          <button type="button" className="lb-form__leave" onClick={openTerms}>{tr('onboardingFlow.termsLink')}</button>
        </>
      )}
      <label className="lb-form__label" htmlFor="lb-nickname">{tr('leaderboard.nickname')}</label>
      <div className="lb-form__row">
        {/* dir only once there is text: an empty dir="auto" field is left-to-right and scrambles the Hebrew hint */}
        <input id="lb-nickname" className="lb-form__input" value={name} maxLength={20} autoComplete="off" dir={name ? 'auto' : undefined}
          placeholder={tr('leaderboard.nicknameHint')} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="lb-form__btn" disabled={!ready}>
          {board.joined ? tr('leaderboard.saveNickname') : tr('leaderboard.join')}
        </button>
      </div>
      {error && <div className="lb-form__error" role="alert">{error}</div>}
      {board.joined && (
        <button type="button" className="lb-form__leave" disabled={busy} onClick={() => send('DELETE')}>
          {tr('leaderboard.leave')}
        </button>
      )}
    </form>
  );
}

function PublicBoard({ api, onManage }) {
  const { tr } = useLang();
  const { board, setBoard, failed, load } = useBoard(api);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  if (!board) return <LoadState failed={failed} onRetry={load} />;

  async function moderate(path, options, done) {
    setBusy(true);
    setMessage('');
    try {
      setBoard(await api(`/progression/leaderboard/${path}`, options));
      if (done) setMessage(tr(done));
      return true;
    } catch (err) {
      console.error('Leaderboard action error:', err);
      setMessage(tr('common.couldnTSaveTryAgain'));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const post = (id) => ({ method: 'POST', body: JSON.stringify({ id }) });

  if (!board.joined) {
    return (
      <div className="lb-card">
        <div className="lb-card__title"><LineIcon name="trophy" size={20} /> {tr('leaderboard.title')}</div>
        <p className="lb-card__text">{tr('leaderboard.explain')}</p>
        <p className="lb-card__text">{tr('leaderboard.prize')}</p>
        <Membership api={api} board={board} onChange={setBoard} />
      </div>
    );
  }

  const entries = board.entries || [];
  const scored = board.scored ?? entries.filter((e) => e.xp > 0).length;
  return (
    <>
      <div className="lb-week"><LineIcon name="trophy" size={20} /> {tr('leaderboard.week')}</div>
      <BoardTable entries={entries} busy={busy}
        onReport={(id) => moderate('report', post(id), 'leaderboard.reported')}
        onHide={(id) => moderate('hide', post(id))} />
      {scored === 0 && <p className="lb-note">{tr('leaderboard.empty')}</p>}
      {scored < 2 && <p className="lb-note">{tr('leaderboard.needTwo')}</p>}
      {message && <p className="lb-note" role="status">{message}</p>}
      {board.hidden > 0 && (
        <button type="button" className="lb-form__leave" disabled={busy} onClick={() => moderate('hidden', { method: 'DELETE' })}>
          {tr('leaderboard.showHidden', { v1: board.hidden })}
        </button>
      )}
      <button type="button" className="lb-form__leave" onClick={onManage}>{tr('leaderboard.manage')}</button>
    </>
  );
}

// Journey → Leaders. `openLeague`: a league to show straight away (just joined from a link).
export default function Leaderboard({ api, onManage, openLeague }) {
  const { tr } = useLang();
  const [view, setView] = useState(openLeague ? 'leagues' : 'public');
  const tabs = [['public', tr('leagues.public')], ['leagues', tr('leagues.mine')]];
  return (
    <>
      <div className="lg-switch" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id}
            className={`lg-switch__tab${view === id ? ' lg-switch__tab--on' : ''}`} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      {view === 'public' ? <PublicBoard api={api} onManage={onManage} /> : <Leagues api={api} openLeague={openLeague} />}
    </>
  );
}

// Settings → Privacy & data: whether I am in the table, and rename / leave. Somebody who is only in
// private leagues has a nickname there too, and can change it here.
export function LeaderboardSettings({ api }) {
  const { tr } = useLang();
  const { board, setBoard, failed, load } = useBoard(api);
  const [name, setName] = useState(null); // null = not edited
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function rename(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const next = await api('/progression/leagues/nickname', { method: 'PUT', body: JSON.stringify({ nickname: name }) });
      setBoard({ ...board, nickname: next.nickname });
      setName(null);
    } catch (err) {
      const known = { INVALID_NICKNAME: 'leaderboard.badNickname', NICKNAME_REMOVED: 'leaderboard.nameRemoved' }[err?.code];
      setError(tr(known || 'common.couldnTSaveTryAgain'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lb-card">
      <div className="lb-card__title">{tr('leaderboard.title')}</div>
      {!board ? <LoadState failed={failed} onRetry={load} />
        : board.joined ? (
          <>
            <p className="lb-card__text">{tr('leaderboard.explain')}</p>
            <Membership api={api} board={board} onChange={setBoard} />
          </>
        ) : (
          <>
            <p className="lb-card__text">{tr('leaderboard.notJoined')}</p>
            {board.nickname && (
              <form className="lb-form" onSubmit={rename}>
                <label className="lb-form__label" htmlFor="lg-nickname">{tr('leagues.nicknameIn')}</label>
                <div className="lb-form__row">
                  <input id="lg-nickname" className="lb-form__input" value={name ?? board.nickname} maxLength={20}
                    autoComplete="off" dir="auto" onChange={(e) => setName(e.target.value)} />
                  <button type="submit" className="lb-form__btn"
                    disabled={busy || name === null || [...name.trim()].length < 2 || name.trim() === board.nickname}>
                    {tr('leaderboard.saveNickname')}
                  </button>
                </div>
                {error && <div className="lb-form__error" role="alert">{error}</div>}
              </form>
            )}
          </>
        )}
    </div>
  );
}
