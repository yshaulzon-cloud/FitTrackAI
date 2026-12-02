// ── Timezone-aware day boundaries ───────────────────────────────────────────
// The server runs on Render in UTC, but users live in a real timezone (default
// Israel). Computing "today" with new Date().setHours(0,0,0,0) yields UTC
// midnight — which is 02:00–03:00 in Israel — so activity in the small hours
// gets attributed to the wrong calendar day and the streak miscounts. Every
// streak/day calculation must anchor to the *user's* local midnight instead.
//
// Implemented with the built-in Intl API (no extra dependency) so it works on
// the Render free tier as-is.

const DEFAULT_TZ = 'Asia/Jerusalem';

// Building an Intl formatter costs up to ~1 ms and a program status needs
// hundreds of day boundaries, so each zone's two formatters are built once.
// Capped: the zone is client input, and "asia/JERUSALEM" spellings are all valid.
const MAX_CACHED_ZONES = 500;
const formatters = new Map();
function formattersFor(tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = {
      ymd: new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }),
      wall: new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }),
    };
    if (formatters.size >= MAX_CACHED_ZONES) formatters.clear();
    formatters.set(tz, f);
  }
  return f;
}

// A quick sanity check that a timezone string is usable; falls back to the
// default rather than throwing on a malformed/absent value.
function resolveTz(tz) {
  if (!tz || typeof tz !== 'string') return DEFAULT_TZ;
  try {
    formattersFor(tz); // throws on an unknown zone
    return tz;
  } catch {
    return DEFAULT_TZ;
  }
}

// Offset (ms) such that: instant.getTime() + offset === wall-clock-in-tz
// expressed as if it were UTC. Positive for zones ahead of UTC (e.g. +3h for
// Israel summer). Computed at the given instant so DST is handled correctly.
function tzOffsetMs(tz, instant) {
  const map = {};
  for (const p of formattersFor(tz).wall.formatToParts(instant)) map[p.type] = p.value;
  const asUTC = Date.UTC(
    +map.year, +map.month - 1, +map.day,
    +map.hour, +map.minute, +map.second
  );
  return asUTC - instant.getTime();
}

// The UTC instant corresponding to local midnight of the user's calendar day
// that contains `ref`. Returns a Date. This is the timezone-correct replacement
// for `const d = new Date(); d.setHours(0,0,0,0)`.
function startOfUserDay(tz, ref = new Date()) {
  tz = resolveTz(tz);
  // 1. Which calendar date is it, in the user's timezone?
  const ymd = formattersFor(tz).ymd.format(ref); // "2026-07-12"
  const [y, m, d] = ymd.split('-').map(Number);
  // 2. Treat that date's midnight as if it were UTC, then subtract the zone
  //    offset to get the true UTC instant of local midnight.
  const guessUTC = Date.UTC(y, m - 1, d, 0, 0, 0);
  const first = guessUTC - tzOffsetMs(tz, new Date(guessUTC));
  // 3. The offset was read at the UTC guess, which can fall on the other side of a clock change
  //    than the real local midnight (QA Q6: on the day the clocks go back, Israel's midnight
  //    came out as 01:00). Read the offset again at the candidate instant; when it differs, the
  //    candidate was across the change, and the second reading is the right one.
  const second = guessUTC - tzOffsetMs(tz, new Date(first));
  return new Date(second);
}

// Local midnight `days` calendar days away from the day containing `ref`.
// The shift starts from LOCAL NOON of that day, not from `ref` itself: shifting a
// local midnight by whole 24h blocks lands on 23:00 of the day before whenever a
// 25-hour day (clocks going back) is crossed, e.g. Israel's midnight of Sun 25 Oct
// 2026 + 24h = 23:00 that same Sunday, so "tomorrow" came out as "today" and the
// day's range was empty; New York's week maths moved by a day the same way.
// From noon, a ±1h clock change can never cross a calendar day.
function startOfUserDayOffset(tz, days, ref = new Date()) {
  const noon = startOfUserDay(tz, ref).getTime() + 12 * 3600000;
  return startOfUserDay(tz, new Date(noon + days * 86400000));
}

// Number of whole calendar days between two local-midnight instants
// (a - b), rounded to absorb DST-induced 23h/25h days.
function diffUserDays(a, b) {
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

module.exports = {
  DEFAULT_TZ,
  resolveTz,
  startOfUserDay,
  startOfUserDayOffset,
  diffUserDays,
};
