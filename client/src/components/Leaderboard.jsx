// The weekly XP table (Journey → Leaders) and its membership controls (also in Settings → Privacy).
// Opt-in: nothing is shown about anyone until they join with a nickname, and only participants see
// the table. The server sends nickname, weekly XP, rank and "this is me" — nothing else.
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { fmtNumber } from '../lib/format.mjs';
import StatIcon from './StatIcon';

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
  const [name, setName] = useState(board.nickname || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const length = [...name.trim()].length;
  const unchanged = board.joined && name.trim() === board.nickname;

  async function send(method, body) {
    setBusy(true);
    setError('');
    try {
      const next = await api('/progression/leaderboard', { method, ...(body && { body: JSON.stringify(body) }) });
      setName(next.nickname || '');
      onChange(next);
    } catch (err) {
      setError(err?.code === 'INVALID_NICKNAME' ? tr('leaderboard.badNickname') : tr('common.couldnTSaveTryAgain'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="lb-form" onSubmit={(e) => { e.preventDefault(); if (length >= 2 && !unchanged && !busy) send('PUT', { nickname: name }); }}>
      <label className="lb-form__label" htmlFor="lb-nickname">{tr('leaderboard.nickname')}</label>
      <div className="lb-form__row">
        {/* dir only once there is text: an empty dir="auto" field is left-to-right and scrambles the Hebrew hint */}
        <input id="lb-nickname" className="lb-form__input" value={name} maxLength={20} autoComplete="off" dir={name ? 'auto' : undefined}
          placeholder={tr('leaderboard.nicknameHint')} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="lb-form__btn" disabled={busy || length < 2 || unchanged}>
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

function LoadState({ failed, onRetry }) {
  const { tr } = useLang();
  if (!failed) return <div className="loading"><div className="spinner" /></div>;
  return (
    <div className="bdg-empty" style={{ marginTop: 12 }}>
      <div>{tr('leaderboard.loadError')}</div>
      <button type="button" className="lb-form__leave" onClick={onRetry}>{tr('common.retry')}</button>
    </div>
  );
}

// Journey → Leaders
export default function Leaderboard({ api, onManage }) {
  const { tr } = useLang();
  const { board, setBoard, failed, load } = useBoard(api);
  if (!board) return <LoadState failed={failed} onRetry={load} />;

  if (!board.joined) {
    return (
      <div className="lb-card">
        <div className="lb-card__title"><StatIcon type="trophy" color="var(--c-fat)" size={18} /> {tr('leaderboard.title')}</div>
        <p className="lb-card__text">{tr('leaderboard.explain')}</p>
        <p className="lb-card__text">{tr('leaderboard.prize')}</p>
        <Membership api={api} board={board} onChange={setBoard} />
      </div>
    );
  }

  const entries = board.entries || [];
  const scored = entries.filter((e) => e.xp > 0).length;
  return (
    <>
      <div className="lb-week">{tr('leaderboard.week')}</div>
      <ol className="lb-list">
        {entries.map((e, i) => (
          <li key={`${e.rank}-${i}`} className={`lb-row${e.isMe ? ' lb-row--me' : ''}`}>
            <span className="lb-row__rank">{e.xp > 0 ? e.rank : '–'}</span>
            <span className="lb-row__name">
              <bdi>{e.nickname}</bdi>
              {e.isMe && <span className="lb-row__me">{tr('leaderboard.me')}</span>}
            </span>
            <span className="lb-row__xp" dir="ltr">{fmtNumber(e.xp)} XP</span>
          </li>
        ))}
      </ol>
      {scored === 0 && <p className="lb-note">{tr('leaderboard.empty')}</p>}
      {scored < 2 && <p className="lb-note">{tr('leaderboard.needTwo')}</p>}
      <button type="button" className="lb-form__leave" onClick={onManage}>{tr('leaderboard.manage')}</button>
    </>
  );
}

// Settings → Privacy & data: whether I am in the table, and rename / leave.
export function LeaderboardSettings({ api }) {
  const { tr } = useLang();
  const { board, setBoard, failed, load } = useBoard(api);
  return (
    <div className="lb-card">
      <div className="lb-card__title">{tr('leaderboard.title')}</div>
      {!board ? <LoadState failed={failed} onRetry={load} />
        : board.joined ? (
          <>
            <p className="lb-card__text">{tr('leaderboard.explain')}</p>
            <Membership api={api} board={board} onChange={setBoard} />
          </>
        ) : <p className="lb-card__text">{tr('leaderboard.notJoined')}</p>}
    </div>
  );
}
