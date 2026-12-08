import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExportReport as build, exportReportJobName } from './exportReport.mjs';
import { testTr } from './testTr.mjs';

const buildExportReport = (data, isHe, opts) => build(data, isHe, { tr: testTr(isHe ? 'he' : 'en'), ...opts });

const NOW = new Date('2026-12-06T10:00:00Z');

const sample = () => ({
  format: 'areto-export-v1',
  exportedAt: '2026-12-06T10:00:00.000Z',
  account: { email: 'dana@example.com', name: 'דנה כהן', onboardingComplete: true, createdAt: '2026-01-10T08:00:00.000Z', updatedAt: '2026-12-01T08:00:00.000Z' },
  profile: {
    age: 31, height: 168, weight: 62.5, gender: 'female', goal: 'recomp', workoutsPerWeek: 4, experience: 'intermediate',
    bodyFatPercentage: 24, city: 'חיפה', equipment: ['dumbbells', 'bands', 'home'], timezone: 'Asia/Jerusalem',
    planSwaps: [{ from: 'לחיצת חזה (Bench Press)', to: 'שכיבות סמיכה (Push Ups)', muscleGroup: 'chest' }],
  },
  measurements: [
    { _id: 'm1', type: 'waist', value: 71, unit: 'cm', notes: 'בבוקר', createdAt: '2026-11-01T07:00:00.000Z' },
    { _id: 'm2', type: 'hip', value: 95.5, unit: 'cm', notes: '', createdAt: '2026-12-01T07:00:00.000Z' },
  ],
  nutrition: [
    {
      _id: 'n1', date: '2026-12-05T00:00:00.000Z',
      meals: [
        { _id: 'a', description: 'שתי ביצים ולחם', calories: 320, protein: 20, carbs: 28, fat: 14, fiber: 3, source: 'rules', time: '2026-12-05T06:30:00.000Z' },
        { _id: 'b', description: 'סלט <b>גדול</b> & טונה', calories: 280, protein: 30, carbs: 10, fat: 12, source: 'rules', time: '2026-12-05T10:30:00.000Z' },
      ],
      totalCalories: 600, totalProtein: 50, totalCarbs: 38, totalFat: 26, totalFiber: 3,
    },
    { _id: 'n2', date: '2026-12-04T00:00:00.000Z', meals: [], totalCalories: 0 },
  ],
  workouts: [
    {
      _id: 'w1', date: '2026-12-05T00:00:00.000Z', completed: true, dayName: 'דחיפה', location: 'home', phase: 'build', blockIndex: 1,
      totalVolume: 4200, caloriesBurned: 310, durationMinutes: 52,
      exercises: [
        {
          name: 'לחיצת חזה (Bench Press)', sets: 3, reps: '8-12', muscleGroup: 'chest', mode: 'reps',
          setLog: [{ reps: 10, weight: 40, done: true }, { reps: 8, weight: 42.5, done: true }, { reps: 6, weight: 42.5, done: false }],
        },
        { name: 'פלאנק (Plank)', sets: 2, reps: '45', mode: 'time', setLog: [{ durationSec: 45, done: true }, { durationSec: 40, done: true }] },
        { name: 'שכיבות סמיכה (Push Ups)', sets: 3, reps: '10', setLog: [{ reps: 10, weight: null, done: true }], tooHard: true },
        { name: 'כפיפות מרפק (Biceps Curl)', sets: 3, reps: '10-12', muscleGroup: 'biceps' },
      ],
    },
  ],
  sleep: [
    { _id: 's1', date: '2026-12-04T00:00:00.000Z', hours: 7.5, quality: 'good' },
    { _id: 's2', date: '2026-12-05T00:00:00.000Z', hours: 6, quality: 'bad' },
  ],
  progression: { totalXP: 1250, level: 5, currentStreak: 6, longestStreak: 14, totalWorkouts: 28, calorieStreak: 3, sleepStreak: 2, badges: [{ id: 'first_workout' }, { id: 'streak_7' }] },
  trainingProgram: null,
  weighIns: [{ _id: 'x1', day: '2026-11-20T00:00:00.000Z', weight: 63.2, source: 'manual' }, { _id: 'x2', day: '2026-12-04T00:00:00.000Z', weight: 62.5, source: 'manual' }],
});

const EMPTY = { account: { email: 'a@b.co' }, profile: null, measurements: [], nutrition: [], workouts: [], sleep: [], progression: null, trainingProgram: null, weighIns: [] };

test('a full export becomes one complete Hebrew RTL page', () => {
  const html = buildExportReport(sample(), true, { now: NOW });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html dir="rtl" lang="he">/);
  assert.match(html, /הדוח האישי שלי/);
  assert.match(html, /דנה כהן/);
  assert.match(html, /dana@example\.com/);
  // sections are all there
  for (const s of ['חשבון ופרופיל', 'רמה, ניסיון ורצף', 'מדידות היקף', 'שקילות', 'ארוחות לפי יום', 'אימונים', 'שינה']) {
    assert.ok(html.includes(s), `missing section ${s}`);
  }
  // words, not raw values
  assert.match(html, /שינוי הרכב גוף/);
  assert.match(html, /בינוני/);
  assert.match(html, /אישה/);
  assert.match(html, /דמבלים/);
  assert.match(html, /ס״מ/);
  assert.ok(!/ cm</.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), 'a raw "cm" unit in the Hebrew report');
  assert.match(html, /ארוחות: 2 · אימונים: 1/);
  assert.match(html, /טובה/);
  assert.match(html, /גרועה/);
  assert.match(html, /בית/);
});

test('English report: LTR, English words, English exercise names', () => {
  const html = buildExportReport(sample(), false, { now: NOW });
  assert.match(html, /<html dir="ltr" lang="en">/);
  assert.match(html, /My personal report/);
  assert.match(html, /Body recomposition/);
  assert.match(html, /Intermediate/);
  assert.match(html, /Bench Press/);
  assert.match(html, /Push Ups/);
  assert.ok(!html.includes('לחיצת חזה'), 'Hebrew exercise name leaked into the English report');
  assert.ok(!html.includes('הדוח האישי'), 'Hebrew title leaked into the English report');
});

test('Hebrew report shows the Hebrew exercise name only', () => {
  const html = buildExportReport(sample(), true, { now: NOW });
  assert.match(html, /לחיצת חזה/);
  assert.ok(!html.includes('Bench Press'));
});

test('nothing technical leaks: no ids, no ISO stamps, no raw keys', () => {
  for (const isHe of [true, false]) {
    const html = buildExportReport(sample(), isHe, { now: NOW });
    const body = html.replace(/<style>[\s\S]*?<\/style>/, '');
    assert.ok(!/_id/.test(body), '_id');
    assert.ok(!/\d{4}-\d{2}-\d{2}T\d{2}:/.test(body), 'ISO timestamp');
    assert.ok(!/areto-export-v1/.test(body), 'format key');
    for (const k of ['setLog', 'totalVolume', 'blockIndex', 'durationSec', 'dumbbells', 'workoutsPerWeek', 'xpHistory']) {
      assert.ok(!body.includes(k), `raw key leaked: ${k}`);
    }
    // enum values are turned into words (whole-word check: "recomposition" is a word, "recomp" is the stored value)
    for (const re of [/\brecomp\b/, /\bintermediate\b/, /\bmaintain\b/, /\bgood\b(?=<)/]) {
      assert.ok(!re.test(body), `raw enum value leaked: ${re}`);
    }
    assert.ok(!body.includes('undefined') && !body.includes('NaN') && !body.includes('[object'), 'undefined / NaN / object in the page');
  }
});

test('text from the user data is escaped', () => {
  const html = buildExportReport(sample(), true, { now: NOW });
  assert.ok(!html.includes('<b>גדול</b>'), 'meal description was not escaped');
  assert.match(html, /&lt;b&gt;גדול&lt;\/b&gt; &amp; טונה/);

  const evil = sample();
  evil.account.name = '"><script>alert(1)</script>';
  evil.measurements[0].notes = '<img src=x onerror=alert(1)>';
  evil.workouts[0].dayName = '<i>x</i>';
  evil.workouts[0].exercises[0].name = '<u>תרגיל</u> (<s>Move</s>)';
  evil.profile.city = '<svg onload=1>';
  for (const isHe of [true, false]) {
    const out = buildExportReport(evil, isHe, { now: NOW });
    assert.ok(!out.includes('<script>alert'), 'script tag');
    assert.ok(!out.includes('<img src=x'), 'img tag');
    assert.ok(!out.includes('<svg onload'), 'svg tag');
    assert.ok(!out.includes('<i>x</i>'), 'dayName');
    assert.ok(!out.includes('<u>תרגיל'), 'exercise name');
  }
});

test('meals: newest day first, a day total, empty days skipped, times in the profile time zone', () => {
  const html = buildExportReport(sample(), true, { now: NOW });
  assert.match(html, /שתי ביצים ולחם/);
  assert.match(html, /סה״כ ליום/);
  assert.match(html, /<strong>600<\/strong>/);
  // the empty day (4 Dec) is not listed as a meals day
  const meals = html.slice(html.indexOf('ארוחות לפי יום'), html.indexOf('>אימונים<'));
  assert.equal((meals.match(/<div class="day">/g) || []).length, 1);
  // 06:30 UTC is 08:30 in Jerusalem in December
  assert.match(meals, /08:30/);
});

test('time zone: an invalid one falls back instead of throwing', () => {
  const bad = sample();
  bad.profile.timezone = 'Not/AZone';
  assert.doesNotThrow(() => buildExportReport(bad, true, { now: NOW }));
  assert.doesNotThrow(() => buildExportReport(bad, false, { now: NOW, timeZone: 'also bad' }));
});

test('a day boundary follows the time zone of the profile, not the machine', () => {
  const d = sample();
  d.nutrition = [{ date: '2026-12-04T23:00:00.000Z', meals: [{ description: 'x', calories: 1, protein: 0, carbs: 0, fat: 0, time: '2026-12-04T23:30:00.000Z' }], totalCalories: 1 }];
  const jer = buildExportReport(d, false, { now: NOW, timeZone: 'Asia/Jerusalem' });
  const lon = buildExportReport(d, false, { now: NOW, timeZone: 'Europe/London' });
  assert.match(jer, /5 December 2026/);
  assert.match(lon, /4 December 2026/);
});

test('workouts: sets as weight×reps, only done sets, time, bodyweight, legacy summary, too hard', () => {
  const html = buildExportReport(sample(), true, { now: NOW });
  assert.match(html, /<span dir="ltr">40×10<\/span> · <span dir="ltr">42\.5×8<\/span>/);
  assert.ok(!html.includes('42.5×6'), 'a set that was not done is listed');
  assert.match(html, /<span dir="ltr">45 שנ׳<\/span>/);
  assert.match(html, /<span dir="ltr">10 חז׳<\/span>/);
  assert.match(html, /<span dir="ltr">3 × 10-12<\/span>/);
  assert.match(html, /סומן כקשה מדי/);
  assert.match(html, /דחיפה/);
  assert.match(html, /52/);
  assert.match(html, /4200/);
});

test('empty data: every section says there is no data, nothing throws', () => {
  for (const isHe of [true, false]) {
    const html = buildExportReport(EMPTY, isHe, { now: NOW });
    const word = isHe ? 'אין נתונים' : 'No data';
    // measurements, weigh-ins, meals, workouts, sleep, level/XP
    assert.ok((html.match(new RegExp(`<p class="empty">${word}</p>`, 'g')) || []).length >= 6, 'empty sections are not marked');
    assert.ok(!html.includes('undefined') && !html.includes('NaN') && !html.includes('[object'));
  }
});

test('missing and odd fields do not break the report', () => {
  assert.doesNotThrow(() => buildExportReport({}, true, { now: NOW }));
  assert.doesNotThrow(() => buildExportReport(null, false, { now: NOW }));
  const odd = {
    account: {}, profile: { equipment: 'dumbbells', planSwaps: [null, {}], height: 'x' },
    measurements: [null, { type: 'unknown', value: 'x' }],
    nutrition: [null, { meals: [null, {}] }, { date: 'garbage', meals: [{ description: 5 }] }],
    workouts: [null, { exercises: [null, { name: 7, setLog: [null, { done: true }] }] }],
    sleep: [null, {}], weighIns: [null, {}], progression: { badges: 'nope' },
  };
  for (const isHe of [true, false]) {
    const html = buildExportReport(odd, isHe, { now: NOW });
    assert.ok(!html.includes('undefined') && !html.includes('NaN') && !html.includes('Invalid Date') && !html.includes('[object'));
  }
});

test('the page keeps its print and close buttons and A4 print rules', () => {
  const html = buildExportReport(sample(), true, { now: NOW });
  assert.match(html, /data-action="print"/);
  assert.match(html, /data-action="close"/);
  assert.match(html, /@page\{size:A4;margin:12mm\}/);
  assert.match(html, /@media print\{[^}]*\}[^}]*no-print/);
});

test('the footer points to the JSON file for the full data', () => {
  assert.match(buildExportReport(sample(), true, { now: NOW }), /JSON/);
  assert.match(buildExportReport(sample(), false, { now: NOW }), /JSON/);
});

test('job name carries the local date and the language', () => {
  const d = new Date(2026, 11, 6, 9, 0, 0);
  assert.equal(exportReportJobName(d, testTr('he')), 'הדוח-שלי-2026-12-06');
  assert.equal(exportReportJobName(d, testTr('en')), 'my-report-2026-12-06');
});

test('with the person\'s units the report writes pounds, feet and inches, kJ and pounds on the bar', () => {
  const units = { bodyWeight: 'lb', height: 'ftin', energy: 'kj', lift: 'lb' };
  const html = buildExportReport(sample(), false, { now: NOW, units, lang: 'en', locale: 'en-US' });
  assert.match(html, /137\.8 lb/);                   // 62.5 kg
  assert.match(html, /5′ 6″/);                       // 168 cm
  assert.match(html, /<th class="num">kJ<\/th>/);    // the meals table header
  assert.match(html, /<td class="num">1339<\/td>/);  // 320 kcal
  assert.match(html, /A set is shown as weight in lb × reps\./);
  assert.match(html, /<span dir="ltr">88<\/span><span dir="ltr">×10<\/span>/); // 40 kg set → 88 lb
  assert.doesNotMatch(html, /62\.5 kg|168 cm/);
});

test('without units the report stays in kg, cm and kcal', () => {
  const html = buildExportReport(sample(), false, { now: NOW });
  assert.match(html, /62\.5<\/span> kg/);
  assert.match(html, /<th class="num">kcal<\/th>/);
});

test('another language gets its own words and writing direction, with no Hebrew left', () => {
  for (const [lang, title, rtl] of [['es', 'Mi informe personal', false], ['ar', 'تقريري الشخصي', true]]) {
    const empty = buildExportReport(EMPTY, false, { now: NOW, tr: testTr(lang), lang, rtl });
    assert.match(empty, new RegExp(`<html dir="${rtl ? 'rtl' : 'ltr'}" lang="${lang}">`));
    assert.ok(empty.includes(title), lang);
    assert.ok(!/[א-ת]/.test(empty.replace(/<style>[\s\S]*?<\/style>/, '')), `${lang}: Hebrew left in the page`);
    assert.ok(!/My personal report|No data/.test(empty), `${lang}: English left in the page`);
  }
});
