// A table of people: the podium, the list, and report / hide on other people's rows (Google Play's
// rules for content users write). The public table and a private league look the same.
import { useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { fmtNumber } from '../lib/format.mjs';
import LineIcon from './LineIcon';
import { layoutBoard } from '../lib/boardLayout.mjs';

export function LoadState({ failed, onRetry }) {
  const { tr } = useLang();
  if (!failed) return <div className="loading"><div className="spinner" /></div>;
  return (
    <div className="bdg-empty" style={{ marginTop: 12 }}>
      <div>{tr('leaderboard.loadError')}</div>
      <button type="button" className="lb-form__leave" onClick={onRetry}>{tr('common.retry')}</button>
    </div>
  );
}

// The ⋮ of someone else's row, and what it opens: report or hide.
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

// onReport(id) / onHide(id) resolve to true when it was done.
export default function BoardTable({ entries, everyone = false, busy, onReport, onHide }) {
  const { tr } = useLang();
  const [openRow, setOpenRow] = useState(null); // the row whose report / hide buttons are showing
  const { podium, rest, apart } = layoutBoard(entries, { everyone });
  const toggle = (id) => setOpenRow(openRow === id ? null : id);
  const run = async (action, id) => { if (await action(id)) setOpenRow(null); };
  const actions = (id) => ({ busy, onReport: () => run(onReport, id), onHide: () => run(onHide, id) });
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
    </>
  );
}
