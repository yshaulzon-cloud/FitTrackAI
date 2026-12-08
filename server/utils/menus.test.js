// Menus against the day's target (findings L3, L8, L9): the pick is made on the
// REAL totals and on all four macros, a menu that can't fit says so, a swap never
// pushes the day over the calorie band, and the weekly list sizes each day to its
// own target.
//
// Run: cd server && node --test utils/menus.test.js
const test = require('node:test');
const assert = require('node:assert');
const { mealPlans, getRandomMenu, getWeeklyMenu, swapMeal } = require('../data/mealPlans');

const plans = Object.values(mealPlans).flat();
const sum = (plan, k) => plan.meals.reduce((a, m) => a + m[k], 0);

function withRandom(value, fn) {
  const original = Math.random;
  Math.random = () => value;
  try { return fn(); } finally { Math.random = original; }
}

test('L9: all four targets count — a menu that matches every target exactly is the first choice', () => {
  for (const plan of plans.filter((_, i) => i % 5 === 0)) {
    const cal = sum(plan, 'calories');
    const pick = withRandom(0, () => getRandomMenu(cal, null, sum(plan, 'protein'), { carbs: sum(plan, 'carbs'), fat: sum(plan, 'fat') }));
    assert.strictEqual(pick.id, plan.id, `target = plan ${plan.id}'s own totals, got plan ${pick.id}`);
  }
});

test('L9: carbs and fat targets steer the choice between menus that are equally close in calories and protein', () => {
  // two menus with similar calories: ask for the fat/carb mix of each and get that one back
  const byCal = [...plans].sort((a, b) => sum(a, 'calories') - sum(b, 'calories'));
  let checked = 0;
  for (let i = 0; i + 1 < byCal.length; i++) {
    const a = byCal[i]; const b = byCal[i + 1];
    if (Math.abs(sum(a, 'calories') - sum(b, 'calories')) > 60) continue;
    for (const want of [a, b]) {
      const pick = withRandom(0, () => getRandomMenu(sum(want, 'calories'), null, sum(want, 'protein'), { carbs: sum(want, 'carbs'), fat: sum(want, 'fat') }));
      assert.strictEqual(pick.id, want.id);
    }
    checked++;
  }
  assert.ok(checked >= 3, `expected several close pairs, found ${checked}`);
});

test('L3/L8: a menu says how far it is from the target (gapKcal) and whether it is only the closest available', () => {
  const fit = getRandomMenu(2000, null, null);
  assert.strictEqual(fit.approximate, false);
  assert.ok(Number.isFinite(fit.gapKcal) && fit.gapKcal <= 200, `gapKcal ${fit.gapKcal}`);
  assert.strictEqual(fit.gapKcal, Math.abs(fit.totalCalories - 2000));

  const far = getRandomMenu(6000, null, null);
  assert.strictEqual(far.approximate, true);
  assert.strictEqual(far.gapKcal, Math.abs(far.totalCalories - 6000));
});

test('L8: the pick is made on the real totals (declared totals can no longer disagree with the meals)', () => {
  for (let target = 1100; target <= 5000; target += 100) {
    const m = getRandomMenu(target, null, null);
    assert.strictEqual(m.totalCalories, sum(m, 'calories'));
    assert.strictEqual(m.totalProtein, sum(m, 'protein'));
    assert.strictEqual(m.totalCarbs, sum(m, 'carbs'));
    assert.strictEqual(m.totalFat, sum(m, 'fat'));
  }
});

test('L1: the weekly menu sizes each day to that day\'s own target', () => {
  const targets = [1900, 2120, 1900, 2120, 1900, 1900, 2120];
  const days = getWeeklyMenu(targets, [150, 150, 150, 150, 150, 150, 150]);
  assert.strictEqual(days.length, 7);
  days.forEach((d, i) => {
    assert.ok(Math.abs(d.totalCalories - targets[i]) <= 200, `day ${i}: ${d.totalCalories} vs ${targets[i]}`);
    assert.strictEqual(d.gapKcal, Math.abs(d.totalCalories - targets[i]));
  });
  // a single number still works for all seven days
  assert.strictEqual(getWeeklyMenu(2000, 150).length, 7);
});

// ── swapping a meal must respect the day's budget ───────────────────────────
const lunches = plans.flatMap((p) => p.meals).filter((m) => m.type === 'lunch');

test('L3: a swap never pushes the day above 110% of the target when a candidate that fits exists', () => {
  for (const cur of lunches.slice(0, 12)) {
    const target = 2000;
    const dayTotal = target * 1.08; // already near the top of the band
    const tolerance = Math.max(50, cur.calories * 0.15);
    const anyFits = lunches.some((m) => m.he !== cur.he && Math.abs(m.calories - cur.calories) <= tolerance && dayTotal - cur.calories + m.calories <= target * 1.1);
    if (!anyFits) continue;
    for (let i = 0; i < 40; i++) {
      const m = swapMeal('lunch', cur.calories, cur.he, { dayTotal, target });
      assert.ok(dayTotal - cur.calories + m.calories <= target * 1.1 + 0.001, `swap of "${cur.he}" (${cur.calories}) → ${m.calories} puts the day at ${dayTotal - cur.calories + m.calories}`);
    }
  }
});

test('L3: a swap in a day that is short of the target leans towards closing the gap', () => {
  const cur = lunches.find((m) => m.calories >= 300);
  const target = 2000;
  const dayTotal = 1500; // 500 short
  const results = Array.from({ length: 60 }, () => swapMeal('lunch', cur.calories, cur.he, { dayTotal, target }));
  const tolerance = Math.max(50, cur.calories * 0.15);
  const pool = lunches.filter((m) => m.he !== cur.he && Math.abs(m.calories - cur.calories) <= tolerance);
  const best = Math.max(...pool.map((m) => m.calories));
  const bestThree = pool.map((m) => m.calories).sort((a, b) => b - a).slice(0, 3);
  assert.ok(results.every((m) => bestThree.includes(m.calories) || m.calories === best), 'only the candidates that bring the day closest to the target are offered');
});

test('L3 (guard): without day context a swap behaves as before (same type, close in calories, not the same text)', () => {
  const cur = lunches[0];
  for (let i = 0; i < 30; i++) {
    const m = swapMeal('lunch', cur.calories, cur.he);
    assert.strictEqual(m.type, 'lunch');
    assert.notStrictEqual(m.he, cur.he);
  }
});

// ── audit: a meal's calories must agree with its own macros ──
// Changed on purpose (task 15, Dec 2026): the menu numbers are no longer typed by hand, so the old check
// "typed calories within 10% of 4P + 4C + 9F" no longer applies (a database value is the source's published
// energy, which for fibre-rich foods like avocado differs from 4/4/9). The checks: every part of every meal is one
// food of the database with its grams, the meal's numbers are the sum of its parts, and every plan stays in its
// calorie range.
test('every menu meal is foods with grams, and its numbers are computed from the food database', () => {
  const { FOOD_DB } = require('./calculations');
  const byId = new Map(FOOD_DB.map((e) => [e.id, e]));
  const bad = [];
  for (const plan of plans) for (const m of plan.meals) {
    const t = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    for (const part of m.parts) {
      const food = byId.get(part.id);
      if (!food || !(part.amount > 0)) { bad.push(`${plan.id}: ${part.he}`); continue; }
      const k = part.amount / 100;
      t.calories += food.cal * k; t.protein += food.p * k; t.carbs += food.c * k; t.fat += food.f * k;
    }
    for (const key of Object.keys(t)) if (Math.round(t[key]) !== m[key]) bad.push(`${plan.id} ${m.type} ${key}: ${m[key]} vs ${Math.round(t[key])}`);
    if (m.he.split(' + ').length !== m.en.split(' + ').length) bad.push(`${plan.id}: Hebrew and English lines differ`);
  }
  assert.deepStrictEqual(bad, []);
});

// what is written without a weight must weigh exactly what it says: "2 ביצים" is 100 g, "כוס חלב" is a cup of milk
test('a counted or measured food is a whole number of units, or a half or a quarter where that is allowed', () => {
  const { describe } = require('./menuLine');
  const bad = [];
  for (const plan of plans) for (const m of plan.meals) for (const part of m.parts) {
    const d = describe(part);
    if (d.say !== 'weighed' && Math.abs(d.n * d.per - part.amount) > 1) bad.push(`${plan.id}: ${part.he} ${part.amount} g is not ${d.n} × ${d.per}`);
  }
  assert.deepStrictEqual(bad, []);
});

test('a swap excludes the current meal by its foods too (a line kept from an older wording)', () => {
  const cur = lunches[0];
  const oldWording = cur.parts.map((p) => `${p.amount} גרם ${p.he}`).join(' + ');
  for (let i = 0; i < 40; i++) {
    const m = swapMeal('lunch', cur.calories, oldWording);
    assert.notStrictEqual(m.he, cur.he);
  }
});

test('every plan stays inside its calorie range', () => {
  const out = [];
  for (const [range, list] of Object.entries(mealPlans)) {
    const [lo, hi] = range.split('-').map(Number);
    for (const p of list) if (p.totalCalories < lo || p.totalCalories > hi) out.push(`${p.id}: ${p.totalCalories} not in ${range}`);
  }
  assert.deepStrictEqual(out, []);
  assert.strictEqual(plans.length, 116);
  assert.strictEqual(plans.reduce((a, p) => a + p.meals.length, 0), 580);
  assert.strictEqual(new Set(plans.map((p) => p.id)).size, plans.length, 'plan ids are unique');
  for (const p of plans) assert.deepStrictEqual(p.meals.map((m) => m.type), ['breakfast', 'snack', 'lunch', 'snack', 'dinner'], `plan ${p.id}`);
});

// ── enough menus for every calorie target (Dec 2026) ───────────────────────
// A menu fits a target within ±200 kcal (getRandomMenu). For every target in steps of 50 there must be enough
// menus to choose from; adding, removing or re-sizing menus must keep this.
test('every calorie target has enough menus to choose from', () => {
  const totals = plans.map((p) => p.totalCalories);
  const minimum = (t) => (t >= 1200 && t <= 3500 ? 10 : t >= 3550 && t <= 4500 ? 6 : 3);
  const short = [];
  for (let target = 1000; target <= 5500; target += 50) {
    const n = totals.filter((c) => Math.abs(c - target) <= 200).length;
    if (n < minimum(target)) short.push(`${target}: ${n} of ${minimum(target)}`);
  }
  assert.deepStrictEqual(short, []);
});

const foodsOf = (m) => [...new Set(m.parts.map((p) => p.id))].sort().join(',');

test('no two menus share more than two meals with the same foods', () => {
  const signatures = plans.map((p) => p.meals.map(foodsOf));
  const alike = [];
  for (let i = 0; i < plans.length; i++) for (let j = i + 1; j < plans.length; j++) {
    const left = [...signatures[j]];
    let shared = 0;
    for (const s of signatures[i]) { const k = left.indexOf(s); if (k >= 0) { left.splice(k, 1); shared++; } }
    if (shared > 2) alike.push(`${plans[i].id} / ${plans[j].id}: ${shared}`);
  }
  assert.deepStrictEqual(alike, []);
});

test('protein is at least 22% of the calories in every menu', () => {
  const low = plans.filter((p) => (p.totalProtein * 4) / p.totalCalories < 0.22).map((p) => p.id);
  assert.deepStrictEqual(low, []);
});

// every menu keeps meat and dairy in separate meals
const MEAT = ['chicken-breast', 'chicken', 'chicken-thigh', 'turkey-breast', 'ground-beef', 'meatballs', 'hamburger', 'sirloin', 'steak', 'schnitzel', 'turkey-shawarma', 'chicken-vegetable-soup', 'turkey-pastrami', 'kebab', 'entrecote', 'chicken-liver'];
const DAIRY = ['milk', 'yellow-cheese', 'he-46', 'cottage', 'cottage-5', 'he-42', 'cream-cheese-5', 'greek-yogurt', 'greek-yogurt-0', 'yogurt', 'protein', 'protein-shake', 'protein-bar', 'pancake', 'labneh', 'he-427', 'mozzarella', 'white-cheese', 'protein-yogurt', 'eshel'];

test('no meal has both meat and dairy', () => {
  const has = (m, list) => m.parts.some((p) => list.includes(p.id.replace('areto:', '')));
  const mixed = [];
  for (const p of plans) {
    for (const m of p.meals) if (has(m, MEAT) && has(m, DAIRY)) mixed.push(`${p.id}: ${m.he}`);
  }
  assert.deepStrictEqual(mixed, []);
});

// ── "change menu" (Dec 2026): no menu comes back until every fitting one was shown ──
const fitting = (target) => plans.filter((p) => Math.abs(sum(p, 'calories') - target) <= 200).map((p) => p.id);

// what the app does: it sends the menu on screen and the ids shown so far, and starts over when told to
function press(target, times) {
  let current = getRandomMenu(target);
  let seen = [current.id];
  const shown = [current.id];
  for (let i = 0; i < times; i++) {
    const next = getRandomMenu(target, current.id, null, null, seen);
    seen = next.newRound ? [next.id] : [...seen, next.id];
    current = next;
    shown.push(next.id);
  }
  return shown;
}

test('change menu: 9 presses after the first menu at 1,800 give 10 different menus', () => {
  for (let run = 0; run < 50; run++) assert.strictEqual(new Set(press(1800, 9)).size, 10);
});

test('change menu: every fitting menu is shown before one repeats, and never twice in a row', () => {
  for (const target of [1800, 4600]) {
    const all = fitting(target);
    for (let run = 0; run < 20; run++) {
      const shown = press(target, all.length * 3);
      assert.deepStrictEqual([...shown.slice(0, all.length)].sort((a, b) => a - b), [...all].sort((a, b) => a - b), `first round at ${target}`);
      shown.forEach((id, i) => { if (i) assert.notStrictEqual(id, shown[i - 1], `twice in a row at ${target}`); });
      assert.ok(shown.every((id) => all.includes(id)), 'only fitting menus');
    }
  }
});

test('change menu: an older app, which sends only excludeId, still gets another menu', () => {
  for (let run = 0; run < 100; run++) {
    const first = getRandomMenu(4600);
    assert.notStrictEqual(getRandomMenu(4600, first.id).id, first.id);
  }
});

test('change menu, weekly: seven different menus, and the next week starts with the ones not shown yet', () => {
  for (const target of [1500, 1800, 2500, 3000]) {
    const week = getWeeklyMenu(target).map((d) => d.id);
    assert.strictEqual(new Set(week).size, 7, `week at ${target}`);
    const next = getWeeklyMenu(target, null, null, week).map((d) => d.id);
    assert.strictEqual(new Set(next).size, 7, `next week at ${target}`);
    const unseen = fitting(target).filter((id) => !week.includes(id));
    assert.strictEqual(next.filter((id) => unseen.includes(id)).length, Math.min(7, unseen.length), `new menus first at ${target}`);
  }
});

test('weekly: with only a few fitting menus a day never repeats the day before', () => {
  const week = getWeeklyMenu(4600).map((d) => d.id);
  assert.strictEqual(week.length, 7);
  week.forEach((id, i) => { if (i) assert.notStrictEqual(id, week[i - 1]); });
});
