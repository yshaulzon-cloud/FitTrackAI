# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

**Areto** — Hebrew fitness app (RTL). React + Vite SPA, Express/MongoDB API, Capacitor Android wrapper.
- Frontend: `https://app.digtal-c.co.il` (Wangus static host)
- Backend: `https://bodysync-api-admm.onrender.com` (Render free tier — named under old brand, still active). Note the `-admm` suffix — the bare `bodysync-api.onrender.com` does NOT exist and returns 404 `no-server`. The client reads this from `client/.env.production`.
- Android: Google Play via signed AAB built with Gradle

---

## Development commands

### Run locally (two terminals)

```bash
# Terminal 1 — backend (port 3001)
cd server && node server.js          # or: npm run dev  (nodemon watch)

# Terminal 2 — frontend (port 5173)
cd client && npx vite
```

Vite proxies `/auth`, `/user`, `/workout`, `/nutrition` → `localhost:3001` automatically.

### Build & deploy

```bash
# Build frontend
cd client && npm run build           # → client/dist/ (feeds Android; no CSP on purpose)
cd client && npm run build:web       # same + Content-Security-Policy <meta>: the build uploaded to the web host, never synced to Android

# Sync to Android (run from client/). Use npm run cap:sync — NOT bare
# `npx cap sync`: Capacitor 8 regenerates
# android/capacitor-cordova-android-plugins/build.gradle as an EMPTY file,
# which breaks the Gradle build ("No variants exist"). The wrapper runs the
# sync then restores the stub via scripts/fix-cordova-gradle.mjs.
npm run cap:sync

# Build the signed release AAB from the CLI (requires client/android/key.properties):
cd android && JAVA_HOME="/c/Program Files/Android/Android Studio/jbr" ./gradlew bundleRelease
#   → android/app/build/outputs/bundle/release/app-release.aab
# NOTE: use the JDK 21 bundled with Android Studio; the system JDK 25 is too
# new for this Gradle/AGP toolchain.

# ...or open in Android Studio instead: npx cap open android
#    then Build → Generate Signed Bundle/APK → release track
```

### Screenshot automation (Playwright)

```bash
# Requires both servers running first
node screenshot-photos3.mjs          # comprehensive — all screens → photos3/
node make-store-screenshots.mjs      # Hebrew Play Store assets → store-screenshots/
node make-store-screenshots-en.mjs   # English version
```

---

## Architecture

### Client (`client/src/`)

Single-page app with React Router. Five routes: `/welcome`, `/login`, `/register`, `/onboarding`, `/dashboard`.

**Context providers** (wrap the whole app):
- `AuthContext` — JWT in `localStorage`, `api()` helper pre-attached with `Authorization` header, Google Sign-In (native Capacitor plugin vs. web GIS popup auto-detected via `isCapacitorNative()`)
- `LanguageContext` — Hebrew/English toggle, persisted to `localStorage`; all UI strings live in the `t` object from `useLang()`
- `ThemeContext` — dark/light
- `LegalContext` — tracks which legal docs have been accepted

**Dashboard** (`pages/Dashboard.jsx`) is the entire authenticated app. It renders four mobile bottom-nav tabs: *היום* (overview), *אימון* (workout), *תזונה* (nutrition), *מסע* (progress/journey). Settings lives behind the topbar avatar chip. Desktop uses a wider sidebar-style layout with more tabs.

**Daily activity streak** is **server-authoritative** — it counts consecutive calendar days on which the user did something trackable (completed a workout, logged a meal, or logged sleep), *not* days the app was opened. It lives on the `Progression` doc (`currentStreak` / `lastActivityDate`) and only advances via `updateStreak()` in `server/utils/progression.js`; deletes recompute it via `recalcStreak()`. All day-boundary math is anchored to the **user's local midnight** through `profile.timezone` (IANA, default `Asia/Jerusalem`) using `server/utils/dates.js` — never the server's UTC clock. `GET /progression/status` reports the *live* streak (0 if the last activity is older than yesterday), so a lapsed streak never shows stale. The client (`Dashboard.jsx`) keeps a `areto_streak_cache` entry only so the topbar flame renders instantly before the server value arrives. The flame icon (`FlameIcon`) renders a Canvas particle simulation (Perlin fbm noise, additive blending) sized to 5 tiers based on streak count. Concurrent activity/delete requests are serialized per user via `server/utils/userLock.js` to keep the read-modify-write safe.

**Weekly body-prompt** banner (`bodyUpdateLastSeen` in `localStorage`) shows on the overview tab after 7 days of silence. First visit sets the key without showing the banner.

### Server (`server/`)

Express API, CommonJS modules. MongoDB via Mongoose.

**Routes:**
| Prefix | File | Purpose |
|--------|------|---------|
| `/auth` | `routes/auth.js` | register, login, Google OAuth, password reset |
| `/user` | `routes/user.js` | profile CRUD, measurements, settings |
| `/workout` | `routes/workout.js` | generated plan, log completion, history + streak |
| `/nutrition` | `routes/nutrition.js` | meal log, today summary, daily menu |
| `/progression` | `routes/progression.js` | XP, level, achievements |
| `/sleep` | `routes/sleep.js` | sleep log |
| `/admin` | `routes/admin.js` | admin-only user management |

**`server/utils/calculations.js`** — the core engine, all pure functions:
- `calculateTDEE` / `calculateCalorieTarget` / `calculateMacros` — Mifflin-St Jeor (default) or Katch-McArdle (when body-fat % is known)
- `generateWorkoutPlan` — builds a weekly split (push/pull/legs/upper-lower) from `profile.goal` + `profile.experience` + `workoutsPerWeek`
- `estimateNutrition` — reads free text with `server/utils/foodText.js` against `FOOD_DB` (whole-word names with Hebrew prefixes and plural forms, a conservative spelling correction guarded by an everyday-word dictionary). When no food is found the meal is refused as not found (422 `FOOD_NOT_FOUND`), or the user types the numbers by hand (`source: 'manual'`). There is **no AI/external service** in the app (the Gemini fallback was removed in Nov 2026); the `'ai'` value stays in the `Nutrition.source` enum only so old records still load The text is read by `server/utils/foodText.js`, which understands negation: a food after "בלי / ללא / without / no" is not counted ("קפה בלי סוכר" = coffee only).
- `FOOD_DB` — the engine's view `{ id, keys, cal, p, c, f, fb }` (per 100 g) of `server/data/foods/foods.json`, re-exported by `calculations.js`. Since Nov 30 2026 the data is NOT in calculations.js: foods.json is generated by `server/scripts/food-import/build.js` from the hand-maintained `server/data/foods/curated.json` plus the official source files (MoH, USDA, BLS, CoFID, CNF, AFCD; downloaded outside the repo, see `docs/food-sources.md`). Never edit foods.json by hand. Rule: **no value without a source**: each food carries `source`, `checks` and `confidence`; a food with no source is `unverified` with a reason and is listed in `docs/food-db-report.md`. Integrity rules: `server/data/foods/integrity.js`, guarded by `utils/foodDbIntegrity.test.js`. Beyond these 713 managed foods, `server/data/foods/catalog.json.gz` (generated by the same build, loaded lazily on the first search; read by the live search `utils/foodSearch.js`, **deliberately not by the free-text engine**) holds every other complete record of the approved sources (33.8k; Hebrew names from the Ministry of Health or translated at development time with `scripts/food-import/glossary/`, no service); `server/data/foods/resolve.js` is the one place that maps an exact written name to a food (curated, `aliases.json`, catalog; rule documented in `docs/food-sources.md` §12); `data/foods/coverage-list.txt` + `utils/foodCoverage.test.js` track which names resolve. Suggested menus (`data/mealPlans.js`) are foods with explicit grams; their numbers are computed from the database at load, never typed. The grams are not what the user reads: `utils/menuLine.js` writes each part as a household amount ("2 ביצים", "כוס חלב") or a measure with the weight ("נתח סלמון (150 גרם)"), from `data/menuMeasures.js` (how each food is said) and `data/menuWords.js` (the words, 12 languages); a counted or measured food must be a whole number of units, or a half/quarter where allowed, and every line must read back to the same grams (a bracketed weight wins over the measure before it). **Ten more languages (Dec 2026, `docs/food-i18n.md`)**: zh hi es fr ar bn pt ru ur id. The 713 foods carry names in all of them (`data/foods/names/<lang>.json` → `foods.json`, `FOOD_DB.more`), the free-text reader is a *union* engine (every word pack in `data/lexicon/<lang>.js` always on, no language switch on `/nutrition/log`; a pack word must never be a food name in any language, `utils/foodLexicon.test.js`), `GET /nutrition/search` takes an optional `lang` (name returned in that language, search covers all languages, never stored), menus return `text` per language when asked (`utils/mealText.js`), and each language has its own corpus `utils/foodText.corpus.<lang>.json` (`node scripts/food-corpus-report.js`). All of it is `reviewed: false` until a native speaker reads it; the 33.8k catalog is NOT fully translated: it is found in the ten languages through a 383-word glossary (`data/foods/catalog-words/<lang>.json`, `utils/catalogWords.js`: a query is read word by word and searched in English, records are still shown in English) and 249 records (the ones the coverage list resolves to) carry a name in each language (`data/foods/catalog-names/<lang>.json`, `data/foods/catalogNames.js`); see `docs/food-i18n.md` §11.

**Nutrition logging flow:** `POST /nutrition/log` receives free text (Hebrew, English or mixed; a whole day in one message is fine) → `estimateNutrition()` → the rule-based reader `server/utils/foodText.js` (no AI): non-food words come from the data file `server/data/foodLexicon.js` (verbs, times, places, connectors, sizes, amounts, idioms, an everyday-word dictionary that guards the spelling correction); amounts use `data/portions.js` first, then the measures each food's source publishes (`portions`/`defaultPortion` in foods.json); whatever is assumed is flagged. The engine's contract is the corpus `server/utils/foodText.corpus.json` (310 real sentences, `node scripts/food-corpus-report.js`); change the engine only with the corpus green. Saves a `Nutrition` document → XP check.

**XP / Progression:** `server/utils/progression.js` awards XP for meal logs, workout completions, streaks; tracks levels and unlocks.

### Android (`client/android/`)

Capacitor shell wrapping `client/dist/`. Release signing uses `client/android/key.properties` (gitignored — see `key.properties.example`). SDK compiled against the version in `client/android/variables.gradle`.

Capacitor plugins in use: `SplashScreen`, `StatusBar`, `App` (back-button handler), `LocalNotifications`, `Share`, `@codetrix-studio/capacitor-google-auth`. (The ML Kit barcode scanner was removed in 1.5.1: nothing used it, and its native libraries made Play warn about missing native debug symbols; the app now ships no native code of its own.)

Local notifications are scheduled via `client/src/lib/notifications.js` — no-ops on web, active on Android.

---

## Environment variables

Server requires a `.env` in `server/`:

```
MONGODB_URI=          # MongoDB Atlas connection string (database: bodysync; Atlas Cluster0, AWS eu-north-1)
JWT_SECRET=           # Long random string (production refuses to start under 32 bytes, see utils/env.js)
JWT_SECRET_PREVIOUS=  # Optional, only while rotating JWT_SECRET: old tokens still verify with it, nothing is signed with it
RESEND_API_KEY=       # Password-reset email (the only mail transport; HTTPS, because Render free tier blocks SMTP)
EMAIL_FROM=           # Sender on the Resend-verified domain
RESET_CODE_LOG=       # Local dev only: 1 = print the reset code to the console instead of e-mailing it (ignored when NODE_ENV=production)
GLOBAL_RATE_LIMIT_MAX= # Test servers only: raises the global limiter (default 120/min per user, else per IP). Never set in production
CORS_ORIGIN=          # Comma-separated production origins (blank = allow all in dev)
GOOGLE_CLIENT_ID=     # 674273831957-r79t2lo52fpddlairlldu9gvihkjvf7h.apps.googleusercontent.com
GOOGLE_PLAY_SERVICE_ACCOUNT= # Optional: the JSON key (one line) of a service account with access to the app in Play Console. Without it the "remove ads" subscription is not offered (utils/playBilling.js)
```

"Remove ads" (`server/utils/adFree.js`): a friend who signs up with an invite code gives the inviter 30 days (`ref` on register / google), or a monthly Google Play subscription `remove_ads_monthly` that the server verifies. Friend days are used before paid time: one can subscribe while they last (Google charges the first month at once), and for a renewing subscription the server postpones the next payment by them (`subscriptionsv2.defer`, so the service account also needs "Manage orders and subscriptions"). The app reads `GET /user/ad-free`; the subscription and install-referrer code are two small native plugins (`AretoBillingPlugin.java`, `AretoInstallReferrerPlugin.java`). The server must be deployed before an app build that sends `ref`.

Client build requires `VITE_API_URL` set to the production API base URL for non-dev builds.

---

## Key conventions

- Security (docs/security-audit-r3.md): tokens are signed/verified only in `server/utils/tokens.js`; every writing route lists its allowed body fields with `strictBody([...])` (a new client field must be added there or it gets 400); sensitive routes use `requireRecentAuth()`; log with `logError` / `securityEvent`, never `console.error(err)`; a new model with `userId` must be added to `USER_DATA_MODELS` in `utils/userData.js`. Run `npm run test:security`.
- All user-facing strings must exist in both Hebrew and English (`isHe ? '...' : '...'`); never hardcode one language.
- The app is mobile-first RTL. CSS uses `inset-inline-start/end` (logical properties) for RTL-safe positioning.
- `api()` from `AuthContext` is the standard way to make authenticated calls from the client — it handles the `Authorization` header and re-throws on non-OK responses.
- Foods are added in `server/data/foods/curated.json` (then `cd server && node scripts/food-import/build.js`), with both Hebrew and English names and an official source record; order matters — more specific entries must come before generic catch-alls.
- The app uses no AI/LLM service. If one is ever added, keep API keys server-side only, and update `client/public/privacy.html`, `client/src/legal/he.json` + `en.json` (and the ten translated drafts), and the Play Data safety form first.
- Legal texts (privacy policy, terms, delete-account page) live in `client/src/legal/<lang>.json`, not in `LegalModal.jsx`. `he`/`en` are the owner's own (`status: "source"`); the ten others (zh hi es fr ar bn pt ru ur id) are **drafts** (`status: "draft"`, never published) until the owner sets `"approved"` after a human and a legal review. While a draft, the modal shows the English text with a notice in the user's language and a button to the draft (`lib/legalChoice.mjs`). A change to the privacy policy or terms goes into he + en first, then into all ten files. Static HTML drafts: `npm run legal:drafts` → `docs/legal-drafts/` (never under `client/public`). Store texts: `docs/store-listing/<lang>.md`. Details and open gaps: `docs/legal-i18n.md`.
