// Journey → Leaders → My leagues: make a league, enter one with its code, see its table, hand out the
// code or the link, and leave. Only members see a league, and there is no ranking before three.
import { useEffect, useState } from 'react';
import { useLang } from '../context/LanguageContext';
import LineIcon from './LineIcon';
import BoardTable, { LoadState } from './BoardTable';
import { IdentityFields, leagueError, leagueName, useIdentity } from './LeagueParts';
import { cleanLeagueCode, leagueLink } from '../lib/leagueLink.mjs';
import { copyText } from '../lib/copyText';

// `kind`: 'create' or 'join'.
function LeagueForm({ api, data, kind, onDone, onCancel }) {
  const { tr } = useLang();
  const identity = useIdentity(data);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const joining = kind === 'join';
  const ready = !busy && identity.ready && (!joining || !!cleanLeagueCode(code));

  async function submit(e) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      const body = { ...identity.fields, ...(joining && { code: cleanLeagueCode(code) }) };
      onDone(await api(joining ? '/progression/leagues/join' : '/progression/leagues', { method: 'POST', body: JSON.stringify(body) }));
    } catch (err) {
      setError(leagueError(err, tr, data.limits.maxLeagues));
      setBusy(false);
    }
  }

  return (
    <form className="lb-card lb-form" onSubmit={submit}>
      <div className="lb-card__title">{tr(joining ? 'leagues.joinWithCode' : 'leagues.create')}</div>
      {joining && (
        <>
          <label className="lb-form__label" htmlFor="lg-code">{tr('leagues.codeLabel')}</label>
          <div className="lb-form__row">
            <input id="lg-code" className="lb-form__input lg-code-input" dir="ltr" value={code} maxLength={14}
              autoComplete="off" autoCapitalize="characters" spellCheck="false"
              onChange={(e) => setCode(e.target.value.toUpperCase())} />
          </div>
        </>
      )}
      <IdentityFields identity={identity} id="lg-form-nickname" />
      <button type="submit" className="ra-button ra-button--main lg-submit" disabled={!ready}>
        {tr(joining ? 'leaderboard.join' : 'leagues.create')}
      </button>
      {error && <div className="lb-form__error" role="alert">{error}</div>}
      {onCancel && <button type="button" className="lb-form__leave" onClick={onCancel}>{tr('common.notNow')}</button>}
    </form>
  );
}

// After a nickname was removed: nothing is shown until there is a new one.
function NewNickname({ api, data, onDone }) {
  const { tr } = useLang();
  const identity = useIdentity(data);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onDone(await api('/progression/leagues/nickname', { method: 'PUT', body: JSON.stringify(identity.fields) }));
    } catch (err) {
      setError(leagueError(err, tr));
      setBusy(false);
    }
  }

  return (
    <form className="lb-card lb-form" onSubmit={submit}>
      <p className="lb-form__error">{tr('leagues.newNickname')}</p>
      <IdentityFields identity={identity} id="lg-new-nickname" />
      <button type="submit" className="ra-button ra-button--main lg-submit" disabled={busy || !identity.ready}>
        {tr('leaderboard.saveNickname')}
      </button>
      {error && <div className="lb-form__error" role="alert">{error}</div>}
    </form>
  );
}

function League({ api, league, minMembers, onChange }) {
  const { tr } = useLang();
  const [copied, setCopied] = useState(null); // 'code' | 'link' | 'failed'
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const link = leagueLink(league.code);

  async function copy(what) {
    setCopied((await copyText(what === 'link' ? link : league.code)) ? what : 'failed');
  }

  // Reporting and hiding are the public table's routes; the league is then read again.
  async function moderate(path, options, done) {
    setBusy(true);
    setMessage('');
    try {
      await api(`/progression/leaderboard/${path}`, options);
      onChange(await api('/progression/leagues'));
      if (done) setMessage(tr(done));
      return true;
    } catch (err) {
      console.error('League action error:', err);
      setMessage(tr('common.couldnTSaveTryAgain'));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const post = (id) => ({ method: 'POST', body: JSON.stringify({ id }) });

  async function leave() {
    setBusy(true);
    setMessage('');
    try {
      onChange(await api(`/progression/leagues/${league.code}`, { method: 'DELETE' }));
    } catch (err) {
      setMessage(leagueError(err, tr));
      setBusy(false);
    }
  }

  const waiting = league.members < minMembers;
  return (
    <>
      <div className="lb-card">
        <div className="lb-card__title">
          <LineIcon name="trophy" size={20} />
          <span>{leagueName(league.owner, tr)}</span>
        </div>
        <p className="lb-card__text">
          {waiting ? tr('leagues.missing', { count: minMembers - league.members }) : tr('leagues.members', { count: league.members })}
        </p>
        <div className="lg-code">
          <span>{tr('leagues.codeLabel')}</span>
          <strong className="allow-select" dir="ltr">{league.code}</strong>
        </div>
        <div className="lg-actions">
          <button type="button" className="ra-button ra-button--main" onClick={() => copy('link')}>
            {copied === 'link' ? tr('removeAds.copied') : tr('removeAds.copy')}
          </button>
          <button type="button" className="ra-button" onClick={() => copy('code')}>
            {copied === 'code' ? tr('leagues.codeCopied') : tr('leagues.copyCode')}
          </button>
        </div>
        {copied === 'failed' && (
          <>
            <p className="ra-note" role="status">{tr('removeAds.copyFailed')}</p>
            <div className="ra-link allow-select" dir="ltr">{link}</div>
          </>
        )}
      </div>

      {!waiting && league.entries.length > 0 && (
        <>
          <div className="lb-week"><LineIcon name="trophy" size={20} /> {tr('leaderboard.week')}</div>
          <BoardTable entries={league.entries} everyone busy={busy}
            onReport={(id) => moderate('report', post(id), 'leaderboard.reported')}
            onHide={(id) => moderate('hide', post(id))} />
          {league.scored === 0 && <p className="lb-note">{tr('leaderboard.empty')}</p>}
          {league.hidden > 0 && (
            <button type="button" className="lb-form__leave" disabled={busy} onClick={() => moderate('hidden', { method: 'DELETE' })}>
              {tr('leaderboard.showHidden', { v1: league.hidden })}
            </button>
          )}
        </>
      )}
      {message && <p className="lb-note" role="status">{message}</p>}

      {leaving ? (
        <div className="lg-leave">
          <span>{tr('leagues.leaveConfirm')}</span>
          <button type="button" className="lb-form__leave" disabled={busy} onClick={leave}>{tr('leagues.leaveYes')}</button>
          <button type="button" className="lb-form__leave" disabled={busy} onClick={() => setLeaving(false)}>{tr('common.notNow')}</button>
        </div>
      ) : (
        <button type="button" className="lb-form__leave" onClick={() => setLeaving(true)}>{tr('leagues.leave')}</button>
      )}
    </>
  );
}

export default function Leagues({ api, openLeague }) {
  const { tr } = useLang();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(openLeague || null);
  const [form, setForm] = useState(null); // 'create' | 'join'

  async function load() {
    setFailed(false);
    try {
      setData(await api('/progression/leagues'));
    } catch (err) {
      console.error('Leagues load error:', err);
      setFailed(true);
    }
  }
  useEffect(() => { load(); }, []);
  if (!data) return <LoadState failed={failed} onRetry={load} />;

  const done = (next) => {
    setData(next);
    if (next.opened) setSelected(next.opened);
    setForm(null);
  };
  const { leagues, limits } = data;
  const league = leagues.find((l) => l.code === selected) || leagues[0];

  if (form) return <LeagueForm api={api} data={data} kind={form} onDone={done} onCancel={() => setForm(null)} />;

  const buttons = leagues.length < limits.maxLeagues && (
    <div className="lg-actions lg-actions--start">
      <button type="button" className={`ra-button${league ? '' : ' ra-button--main'}`} onClick={() => setForm('create')}>{tr('leagues.create')}</button>
      <button type="button" className="ra-button" onClick={() => setForm('join')}>{tr('leagues.joinWithCode')}</button>
    </div>
  );

  if (!league) {
    return (
      <div className="lb-card">
        <div className="lb-card__title"><LineIcon name="trophy" size={20} /> {tr('leagues.mine')}</div>
        <p className="lb-card__text">{tr('leagues.intro', { v1: limits.minMembers })}</p>
        {buttons}
      </div>
    );
  }

  return (
    <>
      {!data.nickname && <NewNickname api={api} data={data} onDone={done} />}
      {leagues.length > 1 && (
        <div className="lg-chips">
          {leagues.map((l) => (
            <button key={l.code} type="button" aria-pressed={l.code === league.code}
              className={`lg-chip${l.code === league.code ? ' lg-chip--on' : ''}`} onClick={() => setSelected(l.code)}>
              {leagueName(l.owner, tr)}
            </button>
          ))}
        </div>
      )}
      <League key={league.code} api={api} league={league} minMembers={limits.minMembers} onChange={done} />
      {buttons}
    </>
  );
}
