// Run with:  node --test src/lib/journeyCharts.test.mjs   (from client/)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeWeeks, pickTopExercises, pctChange,
  linearScale, niceTicks, buildStrengthChart, latestPoint, buildVolumeRows, progressHasData,
  stageIndex, milestoneText, validMilestones, MILESTONE_CODES, shortDate, fmtKg,
  VOLUME_REFERENCE_SETS,
} from './journeyCharts.mjs';
import { exerciseName, englishName } from './exerciseNames.mjs';
import { HE, EN } from './testTr.mjs';
import { muscleName } from './muscles.mjs';

const day = (d) => new Date(2026, 8, d, 9).toISOString(); // September 2026
const pt = (d, e1rm, extra = {}) => ({ date: day(d), e1rm, topWeight: 60, topReps: 8, phase: 'build', ...extra });

test('names: one language only, Hebrew or the English part', () => {
  assert.equal(englishName('לחיצת חזה (Bench Press)'), 'Bench Press');
  assert.equal(englishName('Plank'), 'Plank');
  assert.equal(exerciseName('לחיצת חזה (Bench Press)', true), 'לחיצת חזה');
  assert.equal(exerciseName('לחיצת חזה (Bench Press)', false), 'Bench Press');
  assert.equal(exerciseName('פלאנק', true), 'פלאנק');
  assert.equal(exerciseName('(Plank)', true), '(Plank)');
  assert.equal(exerciseName(undefined, true), '');
  assert.equal(muscleName('חזה', false, EN.tr), 'Chest');
  assert.equal(muscleName('חזה', true, HE.tr), 'חזה');
});

test('weeks selector: only 12 / 26 / 52, anything else -> 12', () => {
  assert.equal(normalizeWeeks(26), 26);
  assert.equal(normalizeWeeks('52'), 52);
  assert.equal(normalizeWeeks(7), 12);
  assert.equal(normalizeWeeks(undefined), 12);
});

test('top-N: keeps the server order (most frequent first), drops empty entries, max 5', () => {
  const ex = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, i) => ({ name, sessions: 10 - i, points: [pt(1, 50)] }));
  ex.splice(2, 0, { name: 'empty', sessions: 9, points: [] });
  const top = pickTopExercises(ex);
  assert.deepEqual(top.map((e) => e.name), ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual(pickTopExercises(ex, 3).map((e) => e.name), ['A', 'B', 'C']);
  assert.deepEqual(pickTopExercises(null), []);
});

test('top-N: exercises that can draw an e1RM line come before high-rep ones (no e1RM)', () => {
  const highRep = { name: 'Calf', sessions: 20, points: [{ ...pt(1, 50), e1rm: null }, { ...pt(2, 50), e1rm: null }] };
  const drawable = { name: 'Squat', sessions: 8, points: [pt(1, 100), pt(2, 105)] };
  assert.deepEqual(pickTopExercises([highRep, drawable]).map((e) => e.name), ['Squat', 'Calf']);
});

test('% change: first -> latest build e1RM; deload, return and null points ignored', () => {
  const pts = [pt(1, 50), pt(8, 54), pt(15, 45, { phase: 'deload' }), pt(22, null, { topReps: 15 }), pt(29, 55)];
  assert.equal(pctChange(pts), 10);
  // order of input does not matter
  assert.equal(pctChange([...pts].reverse()), 10);
  // negative is returned as is (the card shows it neutrally)
  assert.equal(pctChange([pt(1, 60), pt(8, 57)]), -5);
  assert.equal(pctChange([pt(1, 60), pt(8, 60)]), 0);
  // a record without phase counts as build
  assert.equal(pctChange([{ date: day(1), e1rm: 40 }, { date: day(9), e1rm: 44 }]), 10);
});

test('% change: single point / only light weeks / empty -> null', () => {
  assert.equal(pctChange([pt(1, 50)]), null);
  assert.equal(pctChange([pt(1, 50), pt(8, 45, { phase: 'return' })]), null);
  assert.equal(pctChange([]), null);
  assert.equal(pctChange(undefined), null);
});

test('scales and ticks', () => {
  assert.equal(linearScale(0, 10, 0, 100)(5), 50);
  assert.equal(linearScale(3, 3, 0, 100)(3), 50);
  const n = niceTicks(43, 67, 3);
  assert.ok(n.min <= 43 && n.max >= 67);
  assert.ok(n.ticks.length >= 2);
  assert.equal(n.ticks[0], n.min);
  assert.equal(n.ticks[n.ticks.length - 1], n.max);
  const flat = niceTicks(50, 50, 3);
  assert.ok(flat.min < 50 && flat.max > 50);
});

test('strength chart: line joins build points only; deload flagged light; >12 reps on the baseline', () => {
  const pts = [pt(1, 50), pt(8, 54), pt(15, 45, { phase: 'deload' }), pt(22, null, { topReps: 15, topWeight: 40 }), pt(29, 55)];
  const c = buildStrengthChart(pts, { width: 360, height: 150 });
  assert.equal(c.ok, true);
  assert.deepEqual(c.dots.map((d) => d.kind), ['build', 'build', 'light', 'reps', 'build']);
  // the path has exactly the three build points, in time order
  assert.equal((c.path.match(/[ML]/g) || []).length, 3);
  assert.ok(c.path.startsWith('M'));
  // x grows with time, first at padL and last at width - padR
  const xs = c.dots.map((d) => d.x);
  assert.deepEqual([...xs].sort((a, b) => a - b), xs);
  assert.equal(xs[0], 36);
  assert.equal(xs[xs.length - 1], 348);
  // a higher e1RM is higher on screen (smaller y)
  assert.ok(c.dots[4].y < c.dots[0].y);
  // the >12-rep point keeps its reps/weight for the label and sits on the baseline
  assert.equal(c.dots[3].y, c.baselineY);
  assert.equal(c.dots[3].e1rm, null);
  assert.equal(c.dots[3].topReps, 15);
  // the deload point is still on the e1RM scale (inside the plot)
  assert.ok(c.dots[2].y < c.baselineY && c.dots[2].y > 0);
  assert.ok(c.yTicks.length >= 2);
  assert.equal(c.xLabels.length, 2);
});

test('strength chart: a single point (or one build point + light weeks) -> not ok, message instead', () => {
  assert.equal(buildStrengthChart([pt(1, 50)]).ok, false);
  assert.equal(buildStrengthChart([pt(1, 50), pt(8, 45, { phase: 'deload' })]).ok, false);
  assert.equal(buildStrengthChart([pt(1, null), pt(8, null)]).ok, false);
  const empty = buildStrengthChart([]);
  assert.equal(empty.ok, false);
  assert.deepEqual(empty.dots, []);
  assert.equal(empty.path, '');
  assert.equal(latestPoint([pt(1, 50), pt(9, 52)]).e1rm, 52);
  assert.equal(latestPoint([]), null);
});

test('volume rows: average over the last 4 weeks + latest week, cardio left out, R3 reference fits', () => {
  const mv = [
    { weekStart: day(6), sets: { 'חזה': 20 } },            // outside the 4-week window
    { weekStart: day(13), sets: { 'חזה': 8, 'גב': 6 } },
    { weekStart: day(20), sets: { 'חזה': 10, 'גב': 6, 'אירובי': 3 } },
    { weekStart: day(27), sets: { 'חזה': 12, 'גב': 6 } },
    { weekStart: day(4 + 30), sets: { 'חזה': 10, 'רגליים': 4 } },
  ];
  const v = buildVolumeRows([...mv].reverse()); // input order does not matter
  assert.equal(v.weeksUsed, 4);
  assert.deepEqual(v.rows.map((r) => r.group), ['חזה', 'גב', 'רגליים']);
  const chest = v.rows[0];
  assert.equal(chest.avg, 10);
  assert.equal(chest.latest, 10);
  assert.equal(v.rows[1].avg, 4.5);
  assert.equal(v.rows[1].latest, 0);
  assert.equal(v.rows[2].avg, 1);
  assert.ok(!v.rows.some((r) => r.group === 'אירובי'));
  assert.ok(v.scaleMax >= 14);
  assert.equal(v.refPct, Math.round((VOLUME_REFERENCE_SETS / v.scaleMax) * 1000) / 10);
  assert.ok(chest.pct > 0 && chest.pct <= 100);
});

test('volume rows / progress data: empty and missing input', () => {
  const v = buildVolumeRows(undefined);
  assert.deepEqual(v.rows, []);
  assert.equal(v.latestWeekStart, null);
  assert.equal(progressHasData(null), false);
  assert.equal(progressHasData({ weeks: 12, exercises: [], muscleVolume: [], adherence: [], milestones: [] }), false);
  assert.equal(progressHasData({ exercises: [], muscleVolume: [{ weekStart: day(1), sets: { 'אירובי': 2 } }] }), false);
  assert.equal(progressHasData({ exercises: [{ name: 'A', points: [pt(1, 50)] }] }), true);
});

test('stages and milestones: he + en for every code, unknown codes and bad dates dropped', () => {
  assert.equal(stageIndex('foundation'), 0);
  assert.equal(stageIndex('progress'), 2);
  assert.equal(stageIndex(undefined), -1);
  for (const code of MILESTONE_CODES) {
    assert.ok(milestoneText(code, HE.tr));
    assert.ok(milestoneText(code, EN.tr));
  }
  assert.equal(MILESTONE_CODES.length, 6);
  const ms = validMilestones([
    { code: 'blockCompleted', date: day(20) },
    { code: 'firstWeightIncrease', date: day(3) },
    { code: 'madeUp', date: day(4) },
    { code: 'sixMonths', date: 'not a date' },
  ]);
  assert.deepEqual(ms.map((m) => m.code), ['firstWeightIncrease', 'blockCompleted']);
  assert.deepEqual(validMilestones(undefined), []);
});

test('formatting helpers', () => {
  assert.equal(shortDate(new Date(2026, 10, 29).toISOString()), '29/11');
  assert.equal(shortDate('bad'), '');
  assert.equal(fmtKg(42.5), '42.5');
  assert.equal(fmtKg(40), '40');
  assert.equal(fmtKg(null), '');
});
