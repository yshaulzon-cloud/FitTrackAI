import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLang, readSavedLang, getEffectiveVariant } from '../context/LanguageContext';
import LanguagePicker from '../components/LanguagePicker';
import AppIcon from '../components/AppIcon';
import { BodyWeightField, HeightField, useFieldLabels } from '../components/UnitFields';
import { useUnits } from '../context/UnitsContext';
import { baseOf } from '../lib/locale.mjs';
import { useLegal } from '../context/LegalContext';
import { requestNotificationPermission } from '../lib/notifications';
import { EQUIPMENT_OPTIONS, GYM_LABEL_KEY, toggleEquipment as pickEquipment, toggleGymKit, isGymKitOn } from '../lib/equipmentPick.mjs';
import { translateDayName } from '../lib/dayNames.mjs';
import { CODE_LENGTH, cleanCode, heldInviteCode, holdInviteCode } from '../lib/invite.mjs';

// ─────────────────────────────────────────────────────────────────────
// Single-flow onboarding: value prop → one question per screen → plan
// reveal → signup (moved to the END, not the start) → notifications →
// success. Registration used to gate everything; now the user answers
// every personalization question first and only signs up to save the
// plan that was already built for them (Commitment + Loss-Aversion,
// same pattern Duolingo/Fitbod use). See design doc for full rationale.
//
// Works for both anonymous visitors (full flow, real signup step) and
// an already-authenticated-but-incomplete user (e.g. someone who hit
// Google sign-in directly from /login) — in that case the signup step
// detects the existing session and submits onboarding data directly
// instead of showing signup UI.
// ─────────────────────────────────────────────────────────────────────

const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');
const INTRO_FLAG = 'areto:intro-seen';

// 'language' is prepended only on a first run (no saved language) — see hasLangStep.
const BASE_STEPS = ['valueprop', 'goal', 'experience', 'equipment', 'frequency', 'body', 'planreveal', 'signup', 'notif', 'success'];
const QUESTION_STEPS = ['goal', 'experience', 'equipment', 'frequency', 'body'];

// What the chosen frequency buys you, in the plan generator's own terms
// (see generateWorkoutPlan in server/utils/calculations.js).
function splitAdvice(n, tr) {
  if (n <= 2) return tr('onboardingFlow.advice2');
  if (n === 3) return tr('onboardingFlow.advice3');
  if (n === 4) return tr('onboardingFlow.advice4');
  return tr('onboardingFlow.adviceMore', { n });
}

// Which split generateWorkoutPlan actually builds at this frequency — kept in
// step with splitAdvice() above.
function splitName(n, tr) {
  if (n <= 2) return tr('onboardingFlow.splitFullBody');
  if (n === 3) return tr('onboardingFlow.splitPpl');
  if (n === 4) return tr('onboardingFlow.splitUpperLower');
  return tr('onboardingFlow.splitPplExtended');
}

function ObArrow() {
  const { isRtl } = useLang();
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={isRtl ? 'M4 12h16M14 6l6 6-6 6' : 'M20 12H4M10 6l-6 6 6 6'} />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.5z" />
      <path fill="#34A853" d="M12 24c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.4 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.6 14.7a7.2 7.2 0 0 1 0-4.6v-3H1.8a12 12 0 0 0 0 10.7l3.8-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.7 0 3.2.6 4.4 1.7L19.7 3A12 12 0 0 0 1.8 7.1l3.8 3c.9-2.7 3.4-4.7 6.4-4.7z" />
    </svg>
  );
}

// Same shape as Login's FieldError — sits with the form, not above it.
function FieldNote({ msg }) {
  return (
    <div className="field-error" role="alert">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16.5v.5" />
      </svg>
      <span>{msg}</span>
    </div>
  );
}

function ObCheck() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--on-accent)"
         strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7" />
    </svg>
  );
}

async function safeJson(res) {
  try { return await res.json(); } catch { return null; }
}

// A friend's invite code. Already filled in when the app was installed from their link; otherwise it
// can be typed. The phone holds it and it goes with the sign-up, whichever button is used.
function InviteCodeField() {
  const { tr } = useLang();
  const [value, setValue] = useState(() => heldInviteCode(localStorage));
  const [open, setOpen] = useState(() => !!heldInviteCode(localStorage));

  if (!open) {
    return (
      <button type="button" className="ra-link-button ra-link-button--start" onClick={() => setOpen(true)}>
        {tr('removeAds.haveCode')}
      </button>
    );
  }
  return (
    <div>
      <label className="ob-field__label" htmlFor="flow-invite" style={{ display: 'block' }}>{tr('removeAds.codeLabel')}</label>
      <input
        id="flow-invite" className="ob-input" style={{ fontSize: 15.5, fontWeight: 600, letterSpacing: '0.1em', textAlign: 'center' }}
        type="text" dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck="false" maxLength={CODE_LENGTH + 4}
        value={value}
        onChange={(e) => { const typed = e.target.value.toUpperCase(); setValue(typed); holdInviteCode(localStorage, typed); }}
      />
      {value && !cleanCode(value) && <p className="ra-note">{tr('removeAds.codeLength', { n: CODE_LENGTH })}</p>}
    </div>
  );
}

export default function OnboardingFlow() {
  const { t, lang, setLanguage, isRtl, tr } = useLang();
  const fieldLabels = useFieldLabels();
  const { units } = useUnits();
  // Stone + pounds or feet + inches need two boxes each: the three fields then wrap onto two rows.
  const multiUnit = units.bodyWeight === 'st' || units.height === 'ftin';
  const isHe = lang === 'he';
  const { user, register, loginWithGoogle, api, updateUser } = useAuth();
  // Guards the "already-authenticated" effect below from also firing (and
  // racing) when a signup handler here is the one that just created the
  // session — that effect is only for a user who was ALREADY logged in
  // when they landed on this screen (e.g. via Google sign-in from /login).
  const submitLockRef = useRef(false);
  const { openTerms, openPrivacy } = useLegal();
  const navigate = useNavigate();

  // Decided once per mount: picking a language saves it, and the step list must
  // not shrink under the user mid-flow.
  const [hasLangStep] = useState(() => readSavedLang() === null);
  const STEPS = hasLangStep ? ['language', ...BASE_STEPS] : BASE_STEPS;
  // Preselected from what the device says (language, then country; lib/locale.mjs resolveLocale), or from the
  // earlier choice; the person confirms or changes it. Nothing about this leaves the device.
  const [langChoice, setLangChoice] = useState(() => getEffectiveVariant());
  const [stepIdx, setStepIdx] = useState(0);
  const [vpSlide, setVpSlide] = useState(0);

  const [goal, setGoal] = useState(null);
  const [experience, setExperience] = useState(null);
  const [equipment, setEquipment] = useState([]);
  const [frequency, setFrequency] = useState(4);
  const [gender, setGender] = useState('male');
  const [heightCm, setHeightCm] = useState('175');
  const [weightKg, setWeightKg] = useState('75');
  const [age, setAge] = useState('25');

  const [planPreview, setPlanPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [submittingExisting, setSubmittingExisting] = useState(false);

  const [finalPlan, setFinalPlan] = useState(null);
  const [notifChoice, setNotifChoice] = useState(null);

  const key = STEPS[Math.min(stepIdx, STEPS.length - 1)];
  const questionIdx = QUESTION_STEPS.indexOf(key);
  const stepLabel = tr('onboardingFlow.stepOf', { v1: questionIdx + 1, length: QUESTION_STEPS.length });
  const progressPct = questionIdx >= 0 ? Math.round(((questionIdx + 1) / QUESTION_STEPS.length) * 100) : 0;

  function next() { setStepIdx((i) => Math.min(i + 1, STEPS.length - 1)); }
  function back() { setStepIdx((i) => Math.max(i - 1, 0)); }

  // No auto-advance: the redesign gives every question step its own CTA, so a
  // pick stays reversible and the frequency insight has time to be read.
  function selectGoal(g) { setGoal(g); }
  function selectExperience(e) { setExperience(e); }
  // Rules (none vs. kit eviction, the "Gym" shortcut chip) live in lib/equipmentPick.mjs.
  function toggleEquipment(e) { setEquipment((prev) => pickEquipment(prev, e)); }
  function toggleGym() { setEquipment((prev) => toggleGymKit(prev)); }
  function selectFrequency(n) { setFrequency(n); }

  // ── Plan Reveal: fetch a real (not faked) day-1 preview ──────────────
  useEffect(() => {
    if (key !== 'planreveal' || planPreview || previewLoading) return;
    setPreviewLoading(true);
    fetch(`${API_BASE}/user/preview-plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: goal || 'maintain', workoutsPerWeek: frequency, experience: experience || 'beginner' }),
    })
      .then((r) => r.json())
      .then((d) => setPlanPreview(d ? { day1: d.day1 || null, days: d.days || [] } : null))
      .catch(() => {})
      .finally(() => setPreviewLoading(false));
  }, [key]); // eslint-disable-line

  // ── Submit the collected profile to /user/onboarding. Uses an explicit
  // token (from a just-completed register/loginWithGoogle call) instead of
  // the context's api() helper when one is passed — api()'s closure still
  // holds the pre-auth token until this component re-renders, which hasn't
  // happened yet at the point register()'s promise resolves. ──────────────
  async function submitOnboarding(explicitToken) {
    const payload = {
      // Google supplies a name at sign-in; the email path only gets one because
      // the signup step now asks. Without it the account stays name-less and
      // the app greets you as "משתמש" with a "?" avatar forever.
      ...(fullName.trim() ? { name: fullName.trim() } : {}),
      age: Number(age) || 25,
      height: Number(heightCm) || 175,
      weight: Number(weightKg) || 75,
      gender: gender || 'male',
      goal: goal || 'maintain',
      workoutsPerWeek: frequency,
      experience: experience || 'beginner',
      equipment,
      // Capture the device timezone so the server computes the user's local
      // day boundary for streaks (falls back to Israel server-side if absent).
      timezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } })(),
    };
    if (explicitToken) {
      const res = await fetch(`${API_BASE}/user/onboarding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${explicitToken}` },
        body: JSON.stringify(payload),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error((isHe ? data?.message : (data?.messageEn || data?.message)) || tr('onboardingFlow.profileSaveFailed'));
      return data;
    }
    return api('/user/onboarding', { method: 'POST', body: JSON.stringify(payload) });
  }

  // Already-authenticated-but-incomplete edge case: skip the signup UI
  // entirely and submit directly under the existing session. Guarded by
  // submitLockRef so it can't also fire (and race) for a user who just
  // signed up via the handlers below, in this same component.
  useEffect(() => {
    if (key !== 'signup' || !user || submitLockRef.current || finalPlan) return;
    submitLockRef.current = true;
    setSubmittingExisting(true);
    submitOnboarding(null)
      .then((result) => { setFinalPlan(result.workoutPlan); next(); })
      .catch((err) => setAuthError(err.message))
      .finally(() => setSubmittingExisting(false));
  }, [key, user]); // eslint-disable-line

  async function handleGoogleSignup() {
    setAuthError('');
    if (!acceptedTerms) {
      setAuthError(tr('onboardingFlow.pleaseAcceptTheTermsAnd'));
      return;
    }
    submitLockRef.current = true;
    setGoogleLoading(true);
    try {
      const data = await loginWithGoogle();
      const result = await submitOnboarding(data.token);
      // Deliberately NOT calling updateUser({onboardingComplete:true}) here —
      // OnboardingRoute redirects away the instant that becomes true, which
      // would yank the user out before they ever see notif/success. The
      // server already has onboardingComplete:true from submitOnboarding();
      // the local context is updated at the very end, in goToWorkout().
      setFinalPlan(result.workoutPlan);
      next();
    } catch (err) {
      submitLockRef.current = false;
      setAuthError(err.message || (tr('common.googleLoginFailed')));
    } finally {
      setGoogleLoading(false);
    }
  }

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  async function handleEmailSignup(e) {
    e.preventDefault();
    setAuthError('');
    if (!email.trim() || !password.trim()) {
      setAuthError(tr('onboardingFlow.pleaseFillInAllFields'));
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setAuthError(tr('onboardingFlow.invalidEmailAddress'));
      return;
    }
    if (password.length < 8 || !/\d/.test(password)) {
      setAuthError(t.passwordMin);
      return;
    }
    if (!acceptedTerms) {
      setAuthError(tr('onboardingFlow.pleaseAcceptTheTermsAnd'));
      return;
    }
    submitLockRef.current = true;
    setAuthLoading(true);
    try {
      const data = await register(email, password);
      const result = await submitOnboarding(data.token);
      // See comment in handleGoogleSignup — onboardingComplete flips to
      // true in context only once the user reaches goToWorkout().
      setFinalPlan(result.workoutPlan);
      next();
    } catch (err) {
      submitLockRef.current = false;
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function allowNotif() {
    setNotifChoice('allow');
    await requestNotificationPermission().catch(() => {});
    next();
  }
  function denyNotif() { setNotifChoice('deny'); next(); }

  function goToWorkout() {
    updateUser({ onboardingComplete: true });
    navigate('/dashboard', { state: { tab: 'workout' } });
  }

  // Google users never fill fullName, so fall back to what auth gave us.
  const firstName = (fullName || user?.name || '').trim().split(' ')[0] || '';
  const goalLabel = goal === 'cut' ? t.goalCut : goal === 'bulk' ? t.goalBulk : goal === 'maintain' ? t.goalMaintain : '';
  const expLabel = experience === 'beginner' ? t.expBeginner : experience === 'intermediate' ? t.expIntermediate : experience === 'advanced' ? t.expAdvanced : '';

  return (
    <div className="ob-shell">
      <div className="ob-screen">

        {questionIdx >= 0 && (
          <div>
            <div className="ob-head">
              <span className="ob-step-label">{stepLabel}</span>
              {questionIdx > 0 && (
                <button type="button" className="ob-back" onClick={back} aria-label={tr('common.back')}>
                  <ObArrow />
                </button>
              )}
            </div>
            <div className="ob-bars">
              {QUESTION_STEPS.map((s, i) => (
                <div key={s} className={`ob-bar${i <= questionIdx ? ' ob-bar--on' : ''}`} />
              ))}
            </div>
          </div>
        )}

        {/* ═══ LANGUAGE (first run only) ═══ */}
        {key === 'language' && (
          <div className="wizard-step">
            <h1 className="ob-title">{'בחר שפה / Choose language'}</h1>
            <p className="ob-sub">{tr('onboardingFlow.youCanChangeItAnytime')}</p>
            <div className="ob-body ob-body--tall">
              <LanguagePicker value={langChoice} onSelect={(v) => { setLangChoice(v); setLanguage(v); }} />
            </div>
            <div className="ob-cta ob-cta--sticky">
              <button type="button" className="ob-btn" onClick={() => { setLanguage(langChoice); next(); }}>
                {tr('onboardingFlow.continue')}
              </button>
            </div>
          </div>
        )}

        {/* ═══ VALUE PROP CAROUSEL ═══ */}
        {key === 'valueprop' && (
          <ValueProp
            isHe={isHe}
            slide={vpSlide}
            setSlide={setVpSlide}
            onSkip={() => { try { localStorage.setItem(INTRO_FLAG, '1'); } catch {} setStepIdx(STEPS.indexOf('goal')); }}
            onNext={() => {
              if (vpSlide < 2) { setVpSlide((s) => s + 1); return; }
              try { localStorage.setItem(INTRO_FLAG, '1'); } catch {}
              next();
            }}
          />
        )}

        {/* ═══ GOAL ═══ */}
        {key === 'goal' && (
          <div className="wizard-step">
            <h1 className="ob-title">{tr('onboardingFlow.whatSYourGoal')}</h1>
            <p className="ob-sub">{tr('onboardingFlow.yourPlanIsBuiltAround')}</p>
            <div className="ob-body">
              {[
                { value: 'cut', icon: 'flame', tint: 'var(--streak)', label: t.goalCut, desc: t.goalCutDesc, recommended: true },
                { value: 'bulk', icon: 'dumbbell', tint: 'var(--accent)', label: t.goalBulk, desc: t.goalBulkDesc },
                { value: 'maintain', icon: 'target', tone: 'violet', tint: 'var(--violet)', label: t.goalMaintain, desc: t.goalMaintainDesc },
              ].map((g) => (
                <button key={g.value} type="button" className={`ob-opt${goal === g.value ? ' ob-opt--on' : ''}`} onClick={() => selectGoal(g.value)}>
                  <span className="ob-opt__icon" style={{ background: `color-mix(in srgb, ${g.tint} 11%, transparent)` }}>
                    <AppIcon name={g.icon} tone={g.tone} size={28} />
                  </span>
                  <span className="ob-opt__text">
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="ob-opt__label">{g.label}</span>
                      {g.recommended && <span className="ob-badge">{tr('t.sleepRecommended')}</span>}
                    </span>
                    <span className="ob-opt__desc">{g.desc}</span>
                  </span>
                  <span className="ob-opt__radio">{goal === g.value && <ObCheck />}</span>
                </button>
              ))}
            </div>
            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={next} disabled={!goal}>
                {tr('onboardingFlow.continue')}
              </button>
            </div>
          </div>
        )}

        {/* ═══ EXPERIENCE ═══ */}
        {key === 'experience' && (
          <div className="wizard-step">
            <h1 className="ob-title">{tr('onboardingFlow.howMuchExperienceDoYou')}</h1>
            <p className="ob-sub">{tr('onboardingFlow.thisSetsHowHardYour')}</p>
            <div className="ob-body">
              {[
                { value: 'beginner', label: t.expBeginner, desc: t.expBeginnerDesc },
                { value: 'intermediate', label: t.expIntermediate, desc: t.expIntermediateDesc },
                { value: 'advanced', label: t.expAdvanced, desc: t.expAdvancedDesc },
              ].map((ex) => (
                <button key={ex.value} type="button" className={`ob-opt${experience === ex.value ? ' ob-opt--on' : ''}`} onClick={() => selectExperience(ex.value)}>
                  <span className="ob-opt__text">
                    <span className="ob-opt__label">{ex.label}</span>
                    <span className="ob-opt__desc">{ex.desc}</span>
                  </span>
                  <span className="ob-opt__radio">{experience === ex.value && <ObCheck />}</span>
                </button>
              ))}
            </div>
            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={next} disabled={!experience}>
                {tr('onboardingFlow.continue')}
              </button>
            </div>
          </div>
        )}

        {/* ═══ EQUIPMENT ═══ */}
        {key === 'equipment' && (
          <div className="wizard-step">
            <h1 className="ob-title">{tr('onboardingFlow.whatEquipmentDoYouHave')}</h1>
            <p className="ob-sub">{tr('onboardingFlow.pickAsManyAsApply')}</p>
            <div className="ob-body">
              <div className="ob-pills">
                {/* "Gym" shortcut: selects every real kit chip. Its state is derived, never sent. */}
                <button
                  type="button"
                  className={`ob-pill${isGymKitOn(equipment) ? ' ob-pill--on' : ''}`}
                  onClick={toggleGym}
                  aria-pressed={isGymKitOn(equipment)}
                >
                  {tr(GYM_LABEL_KEY)}
                  {isGymKitOn(equipment) && (
                    <AppIcon name="check" size={17} />
                  )}
                </button>
                {EQUIPMENT_OPTIONS.map((eq) => {
                  const on = equipment.includes(eq.value);
                  return (
                    <button
                      key={eq.value}
                      type="button"
                      className={`ob-pill${on ? ' ob-pill--on' : ''}`}
                      onClick={() => toggleEquipment(eq.value)}
                      aria-pressed={on}
                    >
                      {eq.key ? tr(eq.key) : eq.label}
                      {on && (
                        <AppIcon name="check" size={17} />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="ob-hint">
                {equipment.length > 0 && (tr('onboardingFlow.selected', { length: equipment.length }))}
                {tr('onboardingFlow.tickOnlyWhatYouActually')}
              </div>
            </div>
            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={next} disabled={equipment.length === 0}>
                {tr('onboardingFlow.continue')}
              </button>
            </div>
          </div>
        )}

        {/* ═══ FREQUENCY ═══ */}
        {key === 'frequency' && (
          <div className="wizard-step">
            <h1 className="ob-title">{tr('onboardingFlow.howManyWorkoutsAWeek')}</h1>
            <p className="ob-sub">{tr('onboardingFlow.pickANumberYouCan')}</p>
            <div className="ob-body">
              <div className="ob-freq" role="radiogroup" aria-label={t.workoutsPerWeek}>
                {[2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={frequency === n}
                    className={`ob-freq__tile${frequency === n ? ' ob-freq__tile--on' : ''}`}
                    onClick={() => selectFrequency(n)}
                  >
                    {n}
                    {n === 4 && <span className="ob-freq__rec">{tr('t.sleepRecommended')}</span>}
                  </button>
                ))}
              </div>
              <div className="ob-insight">
                <AppIcon name="calendar" size={22} />
                <span>{splitAdvice(frequency, tr)}</span>
              </div>
            </div>
            {/* Frequency defaults to 4, so without this the only way forward is
                tapping the tile that's already selected. */}
            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={next}>
                {tr('onboardingFlow.continue')}
              </button>
            </div>
          </div>
        )}

        {/* ═══ BODY (optional, always has sensible defaults) ═══ */}
        {key === 'body' && (
          <div className="wizard-step">
            <h1 className="ob-title">{tr('onboardingFlow.fineTuneYourPlan')}</h1>
            <p className="ob-sub">{tr('onboardingFlow.optionalYouCanSkipThis')}</p>
            <div className="ob-body" style={{ gap: 18 }}>
              <div>
                <div className="ob-field__label">{t.genderLabel}</div>
                <div className="ob-freq" role="radiogroup" aria-label={t.genderLabel}>
                  {[{ v: 'male', l: t.male }, { v: 'female', l: t.female }].map((g) => (
                    <button
                      key={g.v}
                      type="button"
                      role="radio"
                      aria-checked={gender === g.v}
                      className={`ob-freq__tile${gender === g.v ? ' ob-freq__tile--on' : ''}`}
                      style={{ fontSize: 15.5, padding: '14px 0' }}
                      onClick={() => setGender(g.v)}
                    >
                      {g.l}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ flex: multiUnit ? '1 1 45%' : 1 }}>
                  <div className="ob-field__label">{fieldLabels.height(t.heightName)}</div>
                  <HeightField className="ob-input" valueCm={heightCm} onChangeCm={setHeightCm} ariaLabel={t.heightName} />
                </div>
                <div style={{ flex: multiUnit ? '1 1 45%' : 1 }}>
                  <div className="ob-field__label">{fieldLabels.weight(t.weightName)}</div>
                  <BodyWeightField className="ob-input" valueKg={weightKg} onChangeKg={setWeightKg} ariaLabel={t.weightName} />
                </div>
                <div style={{ flex: multiUnit ? '1 1 100%' : 1 }}>
                  <div className="ob-field__label">{t.age}</div>
                  <input className="ob-input" type="number" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} min="13" max="120" />
                </div>
              </div>
            </div>
            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={next}>
                {tr('onboardingFlow.buildMyPlan')}
              </button>
              <button type="button" className="ob-skip" onClick={next}>
                {tr('onboardingFlow.skipForNow')}
              </button>
            </div>
          </div>
        )}

        {/* ═══ PLAN REVEAL ═══ */}
        {key === 'planreveal' && (
          <div className="wizard-step">
            <div className="pr-hero">
              <div className="pr-hero__disc">
                <AppIcon name="calendarCheck" size={42} />
              </div>
              <h1 className="pr-hero__title">{tr('onboardingFlow.yourPlanIsReady')}</h1>
              <p className="pr-hero__sub">{tr('onboardingFlow.builtPersonallyFromYourAnswers')}</p>
              <div className="pr-hero__pills">
                <span className="pr-pill">{goalLabel}</span>
                <span className="pr-pill">{frequency} {tr('onboardingFlow.workoutsWeek')}</span>
              </div>
            </div>

            <div className="pr-card">
              <div className="pr-card__head">
                <span className="pr-card__title">{tr('onboardingFlow.aSampleWeek')}</span>
                <span className="pr-card__split">{splitName(frequency, tr)}</span>
              </div>
              {previewLoading && <div className="pr-card__loading">{tr('onboardingFlow.building')}</div>}
              {!previewLoading && (planPreview?.days || []).slice(0, 2).map((d, i) => (
                <div className="pr-day" key={i}>
                  <div>
                    <div className="pr-day__name">{translateDayName(d.day, isHe, tr)}</div>
                    <div className="pr-day__meta">{d.exerciseCount} {tr('common.exercises')}</div>
                  </div>
                  <AppIcon name="dumbbell" size={24} />
                </div>
              ))}
              {/* The rest is deliberately withheld until there's an account to
                  save it to — blurred rather than absent so it reads as "more",
                  not "that's all there is". */}
              {!previewLoading && (planPreview?.days || []).length > 2 && (
                <div className="pr-locked">
                  <div className="pr-locked__blur" aria-hidden="true">
                    {planPreview.days.slice(2, 4).map((d, i) => (
                      <div key={i} style={{ marginTop: i ? 14 : 0 }}>
                        <div className="pr-day__name">{translateDayName(d.day, isHe, tr)}</div>
                        <div className="pr-day__meta">{d.exerciseCount} {tr('common.exercises')}</div>
                      </div>
                    ))}
                  </div>
                  <div className="pr-locked__veil">
                    <AppIcon name="lock" size={18} />
                    <span>{tr('onboardingFlow.theFullPlanIsSaved')}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={next}>
                {tr('onboardingFlow.quickSignupToSeeThe')}
              </button>
              <div className="pr-fine">{tr('onboardingFlow.secondsNoCreditCard')}</div>
            </div>
          </div>
        )}

        {/* ═══ SIGNUP ═══ */}
        {key === 'signup' && (
          user ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-3)' }}>
              {tr('onboardingFlow.savingYourProgress')}
            </div>
          ) : (
            <div className="wizard-step">
              <h1 className="ob-title" style={{ marginTop: 12 }}>{tr('onboardingFlow.almostThere')}</h1>
              <p className="ob-sub">{tr('onboardingFlow.createAnAccountSoYour')}</p>

              <div className="ob-body" style={{ gap: 10 }}>
                <InviteCodeField />

                <button type="button" onClick={handleGoogleSignup} disabled={googleLoading || authLoading} className="ob-google">
                  <GoogleMark />
                  <span>{googleLoading ? (tr('t.loggingIn')) : (tr('common.continueWithGoogle'))}</span>
                </button>

                <div className="ob-divider"><span />{tr('common.or')}<span /></div>

                <form onSubmit={handleEmailSignup} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <div className="ob-field__label">{tr('onboardingFlow.name')}</div>
                    <input
                      className="ob-input" style={{ fontSize: 15.5, fontWeight: 400 }}
                      type="text" autoComplete="name"
                      placeholder={tr('onboardingFlow.whatShouldWeCallYou')}
                      value={fullName} onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                  <div>
                    <div className="ob-field__label">{t.email}</div>
                    <input
                      id="flow-email" className="ob-input" style={{ fontSize: 15.5, fontWeight: 400, direction: 'ltr', textAlign: isRtl ? 'right' : 'left' }}
                      type="email" placeholder="you@example.com" value={email}
                      onChange={(e) => setEmail(e.target.value)} dir="ltr" autoComplete="email" inputMode="email"
                    />
                  </div>
                  <div>
                    <div className="ob-field__label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{t.password}</span>
                      <a role="button" tabIndex={0} onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword} style={{ cursor: 'pointer', color: 'var(--text-4)' }}>
                        {showPassword ? (tr('onboardingFlow.hide')) : (tr('onboardingFlow.show'))}
                      </a>
                    </div>
                    <input
                      id="flow-password" className="ob-input" style={{ fontSize: 15.5, fontWeight: 400, direction: 'ltr', textAlign: isRtl ? 'right' : 'left' }}
                      type={showPassword ? 'text' : 'password'}
                      placeholder={tr('common.atLeastCharactersIncludingA')}
                      value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" autoComplete="new-password"
                    />
                  </div>
                  {authError && <FieldNote msg={authError} />}
                  {/* The mockup implies consent by signing up. Keep the explicit
                      tick — it's the record that consent was actually given, and
                      LegalContext tracks acceptance. It sits above the button so
                      the reason the button is disabled is already on screen. */}
                  <label className="checkbox-row">
                    <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} />
                    <span className="checkbox-row__text">
                      {/* One sentence per language, with the two links placed where that language puts them
                          ("I agree to the {terms} and {privacy}"): the placeholders are swapped for markers and
                          the text is split on them, so the word order of Hindi, Urdu or Bengali is the catalog's. */}
                      {tr('onboardingFlow.agreeSentence', { terms: '\u0001T', privacy: '\u0001P' }).split(/(\u0001[TP])/).map((part, i) => {
                        if (part === '\u0001T') return <a key={i} onClick={openTerms} role="button" tabIndex={0}>{tr('onboardingFlow.termsLink')}</a>;
                        if (part === '\u0001P') return <a key={i} onClick={openPrivacy} role="button" tabIndex={0}>{tr('onboardingFlow.privacyLink')}</a>;
                        return part;
                      })}
                    </span>
                  </label>
                  <button type="submit" className="ob-btn" disabled={authLoading || !acceptedTerms}>
                    {authLoading ? (tr('onboardingFlow.creating')) : (tr('onboardingFlow.createAccount'))}
                  </button>
                </form>
              </div>

              <div className="ob-cta" style={{ paddingTop: 14 }}>
                <div className="pr-fine">
                  {tr('onboardingFlow.alreadyHaveAnAccount')}
                  <a href="/login" style={{ color: 'var(--accent)', fontWeight: 600 }}>{tr('common.logIn')}</a>
                </div>
              </div>
            </div>
          )
        )}

        {/* ═══ NOTIFICATIONS SOFT-ASK ═══ */}
        {key === 'notif' && (
          <div className="wizard-step">
            <div className="ob-center">
              <div className="ob-center__disc">
                <AppIcon name="bell" size={50} />
              </div>
              <h1 className="ob-center__title">{tr('onboardingFlow.aSmallReminderABig')}</h1>
              <p className="ob-center__sub">
                {tr('onboardingFlow.oneReminderADayTo')}
              </p>
              <div className="ob-perks">
                {[
                  tr('onboardingFlow.aWorkoutReminderOnThe'),
                  tr('onboardingFlow.aNudgeWhenANew'),
                ].map((line) => (
                  <div className="ob-perk" key={line}>
                    <AppIcon name="check" size={20} />
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={allowNotif}>
                {tr('onboardingFlow.enableNotifications')}
              </button>
              <button type="button" className="ob-skip" onClick={denyNotif}>
                {tr('t.ratePromptLater')}
              </button>
            </div>
          </div>
        )}

        {/* ═══ SUCCESS ═══ */}
        {key === 'success' && (
          <div className="wizard-step">
            <div className="ob-center">
              <AppIcon name="check" size={96} />
              <h1 className="ob-center__title" style={{ fontSize: 28 }}>
                {tr('onboardingFlow.allSet', { v1: firstName ? `, ${firstName}` : '' })}
              </h1>
              <p className="ob-center__sub" style={{ fontSize: 15 }}>
                {tr('onboardingFlow.yourPlanIsSavedYour')}
              </p>
            </div>
            <div className="ob-cta">
              <button type="button" className="ob-btn" onClick={goToWorkout}>
                {tr('onboardingFlow.takeMeToTheApp')}
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

function ValueProp({ isHe, slide, setSlide, onSkip, onNext }) {
  const { tr } = useLang();
  const slides = [
    { icon: 'target', title: tr('onboardingFlow.slidePlanTitle'), desc: tr('onboardingFlow.slidePlanDesc') },
    { icon: 'chart',  title: tr('onboardingFlow.slideProgressTitle'), desc: tr('onboardingFlow.slideProgressDesc') },
    { icon: 'flame',  title: tr('onboardingFlow.slideHabitTitle'), desc: tr('onboardingFlow.slideHabitDesc') },
  ];
  const s = slides[slide];
  return (
    <div className="vp">
      <div className="vp__skip-row">
        <button type="button" className="vp__skip" onClick={onSkip}>{tr('common.skip')}</button>
      </div>
      <div className="vp__body">
        <div className="vp__icon" key={slide}>
          <AppIcon name={s.icon} size={68} />
        </div>
        <h1 className="vp__title">{s.title}</h1>
        <p className="vp__desc">{s.desc}</p>
      </div>
      <div className="vp__foot">
        <div className="vp__dots">
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSlide(i)}
              aria-label={`${tr('onboardingFlow.slide')} ${i + 1}`}
              aria-current={i === slide ? 'true' : undefined}
              className={`vp__dot${i === slide ? ' vp__dot--on' : ''}`}
            />
          ))}
        </div>
        <button type="button" className="ob-btn" onClick={onNext}>
          {slide < 2 ? (tr('onboardingFlow.continue')) : (tr('onboardingFlow.getStarted'))}
        </button>
      </div>
    </div>
  );
}
