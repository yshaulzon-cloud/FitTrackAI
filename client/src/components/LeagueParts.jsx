// What "My leagues" and the "Join this league?" window share: asking once for a nickname and the
// table rules, and saying why the server refused.
import { useState } from 'react';
import { useLang } from '../context/LanguageContext';
import { useLegal } from '../context/LegalContext';

// A nickname inside a sentence keeps its own direction (a Hebrew name in an English sentence, or the
// other way round): U+2068 … U+2069 isolate it.
const isolate = (name) => `⁨${name}⁩`;
export const leagueName = (owner, tr) => (owner ? tr('leagues.nameOf', { v1: isolate(owner) }) : tr('leagues.unnamed'));
export const joinQuestion = (owner, tr) => (owner ? tr('leagues.joinTitle', { v1: isolate(owner) }) : tr('leagues.joinTitleUnnamed'));

const REASONS = {
  INVALID_NICKNAME: 'leaderboard.badNickname',
  NICKNAME_REMOVED: 'leaderboard.nameRemoved',
  CODE_NOT_FOUND: 'leagues.codeNotFound',
  LEAGUE_FULL: 'leagues.full',
  TOO_MANY_LEAGUES: 'leagues.tooMany',
};

export function leagueError(err, tr, maxLeagues = 5) {
  if (REASONS[err?.code]) return tr(REASONS[err.code], { v1: maxLeagues });
  return tr(err?.status === 429 ? 'leagues.tooManyTries' : 'common.couldnTSaveTryAgain');
}

// `mine`: { nickname, rulesAccepted }. → what is still missing, and the fields to send with the request.
export function useIdentity(mine) {
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const askName = !mine.nickname;
  const askRules = !mine.rulesAccepted;
  const ready = (!askName || [...name.trim()].length >= 2) && (!askRules || agreed);
  const fields = askName || askRules
    ? { nickname: askName ? name : mine.nickname, ...(askRules && { acceptRules: true }) }
    : {};
  return { askName, askRules, ready, fields, name, setName, agreed, setAgreed };
}

export function IdentityFields({ identity, id }) {
  const { tr } = useLang();
  const { openTerms } = useLegal();
  return (
    <>
      {identity.askRules && (
        <>
          <p className="lb-rules">{tr('leaderboard.rules')}</p>
          <label className="lb-agree">
            <input type="checkbox" checked={identity.agreed} onChange={(e) => identity.setAgreed(e.target.checked)} />
            <span>{tr('leaderboard.agree')}</span>
          </label>
          <button type="button" className="lb-form__leave" onClick={openTerms}>{tr('onboardingFlow.termsLink')}</button>
        </>
      )}
      {identity.askName && (
        <>
          <label className="lb-form__label" htmlFor={id}>{tr('leaderboard.nickname')}</label>
          <div className="lb-form__row">
            <input id={id} className="lb-form__input" value={identity.name} maxLength={20} autoComplete="off"
              dir={identity.name ? 'auto' : undefined} placeholder={tr('leaderboard.nicknameHint')}
              onChange={(e) => identity.setName(e.target.value)} />
          </div>
        </>
      )}
    </>
  );
}
