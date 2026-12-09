// The weekly XP table (Journey → Leaders) and its membership controls (also in Settings → Privacy).
// Opt-in: nothing is shown about anyone until they accept the rules and join with a nickname, and only
// participants see the table. The server sends nickname, weekly XP, rank, "this is me" and a random row
// handle for reporting or hiding it (Google Play's user-generated-content rules) — nothing else.
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { useLegal } from '../context/LegalContext';
import { fmtNumber } from '../lib/format.mjs';
import LineIcon from './LineIcon';
import { layoutBoard } from '../lib/boardLayout.mjs';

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

// The ⋮ of someone else's row, and what it opens: report or hide (Google Play's rules for content users write).
function MoreButton({ entry, open, onToggle }) {
  const { tr } = useLang();
  return (
    <button type="button" className="lb-row__more" aria-expanded={open}
      aria-label={tr('leaderboard.options', { v1: entry.nickname })} onClick={onToggle}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
    </button>
  );
}

function RowActions({ busy, onReport, onHide }) {
  const { tr } = useLang();
  return (
    <div className="lb-row__actions">
      <button type="button" disabled={busy} onClick={onReport}>{tr('leaderboard.report')}</button>
      <button type="button" disabled={busy} onClick={onHide}>{tr('leaderboard.hide')}</button>
    </div>
  );
}

// First in the middle and highest. The list order stays first, second, third (for screen readers);
// only the columns are swapped.
const PODIUM_COLUMN = [2, 1, 3];

function Podium({ rows, openRow, onToggle }) {
  const { tr } = useLang();
  return (
    <ol className="lb-podium">
      {PODIUM_COLUMN.map((column, i) => {
        const e = rows[i];
        if (!e) {
          return (
            <li key={`empty-${column}`} className={`lb-pod lb-pod--${i + 1} lb-pod--empty`} style={{ order: column }} aria-hidden="true">
              <span className="lb-pod__step" />
            </li>
          );
        }
        // the real rank decides the height and the medal: two first places stand equally high
        return (
          <li key={e.id || 'me'} className={`lb-pod lb-pod--${e.rank <= 3 ? e.rank : 'other'}${e.isMe ? ' lb-pod--me' : ''}`} style={{ order: column }}>
            <span className="sr-only">{e.rank}</span>
            <span className="lb-pod__crown">{e.rank === 1 && <LineIcon name="crown" size={30} />}</span>
            <bdi className="lb-pod__name">{e.nickname}</bdi>
            {e.isMe && <span className="lb-row__me">{tr('leaderboard.me')}</span>}
            <span className="lb-pod__xp" dir="ltr">{fmtNumber(e.xp)} XP</span>
            <span className="lb-pod__step" aria-hidden="true">
              {e.rank <= 3 ? <LineIcon name="medal" rank={e.rank} size={36} /> : <span className="lb-pod__number">{e.rank}</span>}
            </span>
            {e.id && <MoreButton entry={e} open={openRow === e.id} onToggle={() => onToggle(e.id)} />}
          </li>
        );
      })}
    </ol>
  );
}

// Journey → Leaders
export default function Leaderboard({ api, onManage }) {
  const { tr } = useLang();
  const { board, setBoard, failed, load } = useBoard(api);
  const [openRow, setOpenRow] = useState(null); // the row whose report / hide buttons are showing
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  if (!board) return <LoadState failed={failed} onRetry={load} />;

  async function moderate(path, options, done) {
    setBusy(true);
    setMessage('');
    try {
      setBoard(await api(`/progression/leaderboard/${path}`, options));
      setOpenRow(null);
      if (done) setMessage(tr(done));
    } catch (err) {
      console.error('Leaderboard action error:', err);
      setMessage(tr('common.couldnTSaveTryAgain'));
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
  const { podium, rest, apart } = layoutBoard(entries);
  const toggle = (id) => setOpenRow(openRow === id ? null : id);
  const actions = (id) => ({ busy, onReport: () => moderate('report', post(id), 'leaderboard.reported'), onHide: () => moderate('hide', post(id)) });
  const openOnPodium = podium.find((e) => e.id && e.id === openRow);
  const row = (e) => (
    <li key={e.id || 'me'} className={`lb-row${e.rank === 4 || e.rank === 5 ? ' lb-row--high' : ''}${e.isMe ? ' lb-row--me' : ''}`}>
      <span className="lb-row__rank">{e.xp > 0 ? e.rank : '–'}</span>
      <span className="lb-row__name">
        <bdi>{e.nickname}</bdi>
        {e.isMe && <span className="lb-row__me">{tr('leaderboard.me')}</span>}
      </span>
      <span className="lb-row__xp" dir="ltr">{fmtNumber(e.xp)} XP</span>
      {e.id ? <MoreButton entry={e} open={openRow === e.id} onToggle={() => toggle(e.id)} /> : <span className="lb-row__more" aria-hidden="true" />}
      {e.id && openRow === e.id && <RowActions {...actions(e.id)} />}
    </li>
  );
  return (
    <>
      <div className="lb-week"><LineIcon name="trophy" size={20} /> {tr('leaderboard.week')}</div>
      {podium.length > 0 && (
        <div className="lb-stage">
          <Podium rows={podium} openRow={openRow} onToggle={toggle} />
          {openOnPodium && (
            <div className="lb-stage__actions">
              <bdi>{openOnPodium.nickname}</bdi>
              <RowActions {...actions(openOnPodium.id)} />
            </div>
          )}
        </div>
      )}
      {rest.length > 0 && <ol className="lb-list">{rest.map(row)}</ol>}
      {apart && (
        <>
          {podium.length > 0 && <div className="lb-gap" aria-hidden="true"><i /><i /><i /></div>}
          <ol className="lb-list">{row(apart)}</ol>
        </>
      )}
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
