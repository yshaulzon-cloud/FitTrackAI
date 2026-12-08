import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KG_PER_LB, UNIT_OPTIONS, UNIT_KEYS, UNIT_LABELS, unitLabels, LIFT_STEP,
  resolveUnits, cleanOverrides, parseStoredOverrides, parseDecimal,
  kgToLb, lbToKg, kgToStLb, stLbToKg, cmToFtIn, ftInToCm, kcalToKj, kjToKcal,
  bodyWeightFields, bodyWeightFromFields, formatBodyWeight, formatBodyWeightDelta, formatBodyWeightDiff, formatBodyWeightRange, bodyWeightRange,
  heightFields, heightFromFields, formatHeight,
  energyValue, formatEnergy, energyFromInput,
  liftValue, liftToKg, liftDeltaValue, bodyWeightRate, formatLift, liftStep, stepLiftKg, formatVolume,
} from './units.mjs';
import { LANGUAGES } from './locale.mjs';

const EN = { lang: 'en', locale: 'en-001-u-ca-gregory-nu-latn' };

test('exact conversion factors', () => {
  assert.equal(KG_PER_LB, 0.45359237);
  assert.ok(Math.abs(kgToLb(1) - 2.2046226218) < 1e-9);
  assert.ok(Math.abs(lbToKg(100) - 45.359237) < 1e-9);
  assert.ok(Math.abs(kcalToKj(2195) - 9183.88) < 1e-6);
  assert.ok(Math.abs(kjToKcal(kcalToKj(1234)) - 1234) < 1e-9);
});

test('stone and pounds: whole pounds, with the carry into the next stone', () => {
  assert.deepEqual(kgToStLb(74.3), { st: 11, lb: 10 });
  assert.deepEqual(kgToStLb(76), { st: 12, lb: 0 }); // 167.55 lb rounds to 168 = 12 st exactly
  assert.deepEqual(kgToStLb(0), { st: 0, lb: 0 });
  assert.ok(Math.abs(stLbToKg(11, 10) - 74.389) < 0.001);
});

test('feet and inches: whole inches, with the carry into the next foot', () => {
  assert.deepEqual(cmToFtIn(172), { ft: 5, in: 8 });
  assert.deepEqual(cmToFtIn(182.88), { ft: 6, in: 0 });
  assert.deepEqual(cmToFtIn(181.7), { ft: 6, in: 0 }); // 71.5 in rounds up to 72: never "5′ 12″"
  assert.ok(Math.abs(ftInToCm(5, 8) - 172.72) < 1e-9);
});

test('typed numbers: decimal comma, empty, junk', () => {
  assert.equal(parseDecimal('12,5'), 12.5);
  assert.equal(parseDecimal(' 80 '), 80);
  assert.equal(parseDecimal(7), 7);
  for (const bad of ['', '  ', 'abc', null, undefined, NaN, Infinity]) assert.equal(parseDecimal(bad), null, String(bad));
});

test('choosing units: the language gives the defaults, the person overrides one key at a time', () => {
  assert.deepEqual(resolveUnits(null, 'en-US'), { bodyWeight: 'lb', height: 'ftin', energy: 'kcal', lift: 'lb' });
  assert.deepEqual(resolveUnits({}, 'en-GB'), { bodyWeight: 'st', height: 'ftin', energy: 'kcal', lift: 'kg' });
  assert.deepEqual(resolveUnits(undefined, 'en-AU'), { bodyWeight: 'kg', height: 'cm', energy: 'kj', lift: 'kg' });
  assert.deepEqual(resolveUnits(undefined, 'he'), { bodyWeight: 'kg', height: 'cm', energy: 'kcal', lift: 'kg' });
  assert.deepEqual(resolveUnits({ bodyWeight: 'kg' }, 'en-US'), { bodyWeight: 'kg', height: 'ftin', energy: 'kcal', lift: 'lb' });
  // junk is ignored, key by key
  assert.deepEqual(resolveUnits({ bodyWeight: 'stone', height: 5, energy: 'kj', extra: 1 }, 'en-US'), { bodyWeight: 'lb', height: 'ftin', energy: 'kj', lift: 'lb' });
  assert.deepEqual(cleanOverrides({ lift: 'lb', height: 'yards', x: 1 }), { lift: 'lb' });
  assert.deepEqual(cleanOverrides('nope'), {});
  assert.deepEqual(parseStoredOverrides('{"energy":"kj","lift":"x"}'), { energy: 'kj' });
  assert.deepEqual(parseStoredOverrides('{not json'), {});
  assert.deepEqual(parseStoredOverrides(null), {});
  for (const key of UNIT_KEYS) assert.ok(UNIT_OPTIONS[key].length >= 2);
});

test('body weight: shown and typed in each unit, stored as kg', () => {
  assert.equal(formatBodyWeight(74.3, 'kg', EN), '74.3 kg');
  assert.equal(formatBodyWeight(74, 'kg', EN), '74 kg');
  assert.equal(formatBodyWeight(74.3, 'lb', EN), '163.8 lb');
  assert.equal(formatBodyWeight(74.3, 'st', EN), '11 st 10 lb');
  assert.equal(formatBodyWeight(76, 'st', EN), '12 st'); // 0 pounds is left out
  assert.equal(formatBodyWeight(74.3, 'kg', { lang: 'he', locale: EN.locale }), '74.3 ק״ג');
  assert.equal(formatBodyWeight(74.3, 'kg', { ...EN, withUnit: false }), '74.3');
  assert.equal(formatBodyWeight(null, 'kg', EN), '');
  assert.equal(formatBodyWeight(NaN, 'lb', EN), '');

  assert.deepEqual(bodyWeightFields(74.3, 'kg'), { value: 74.3 });
  assert.deepEqual(bodyWeightFields(74.3, 'lb'), { value: 163.8 });
  assert.deepEqual(bodyWeightFields(74.3, 'st'), { st: 11, lb: 10 });
  assert.equal(bodyWeightFields(undefined, 'kg'), null);

  assert.equal(bodyWeightFromFields({ value: '74,3' }, 'kg'), 74.3);
  assert.equal(bodyWeightFromFields({ value: '163.8' }, 'lb'), 74.3);
  assert.equal(bodyWeightFromFields({ st: '11', lb: '10' }, 'st'), 74.39);
  assert.equal(bodyWeightFromFields({ st: '12', lb: '' }, 'st'), 76.2); // pounds left empty = 0
  assert.equal(bodyWeightFromFields({ value: '' }, 'kg'), null);
  assert.equal(bodyWeightFromFields({ value: 'abc' }, 'lb'), null);
  assert.equal(bodyWeightFromFields({ st: '', lb: '5' }, 'st'), null);
  assert.equal(bodyWeightFromFields({ value: '-3' }, 'kg'), null);
  assert.equal(bodyWeightFromFields(null, 'kg'), null);
});

test('body weight: a round trip through each unit stays within the rounding of that unit', () => {
  for (const kg of [45, 59.9, 74.3, 88.05, 120.4]) {
    assert.ok(Math.abs(bodyWeightFromFields(bodyWeightFields(kg, 'kg'), 'kg') - kg) <= 0.05, `kg ${kg}`);
    assert.ok(Math.abs(bodyWeightFromFields(bodyWeightFields(kg, 'lb'), 'lb') - kg) <= 0.05, `lb ${kg}`);
    assert.ok(Math.abs(bodyWeightFromFields(bodyWeightFields(kg, 'st'), 'st') - kg) <= 0.25, `st ${kg}`); // whole pounds
  }
});

test('body weight change: signed, pounds for lb and st', () => {
  assert.equal(formatBodyWeightDelta(-1.2, 'kg', EN), '−1.2 kg');
  assert.equal(formatBodyWeightDelta(2.6, 'kg', EN), '+2.6 kg');
  assert.equal(formatBodyWeightDelta(-1, 'lb', EN), '−2.2 lb');
  assert.equal(formatBodyWeightDelta(-1, 'st', EN), '−2.2 lb');
  assert.equal(formatBodyWeightDelta(0, 'kg', EN), '0 kg');
  assert.equal(formatBodyWeightDelta(undefined, 'kg', EN), '');
});

test('a difference between two weights and a range of weights', () => {
  assert.equal(formatBodyWeightDiff(1.23, 'kg', EN), '1.2 kg');
  assert.equal(formatBodyWeightDiff(-1.23, 'kg', EN), '1.2 kg'); // no sign
  assert.equal(formatBodyWeightDiff(1, 'lb', EN), '2.2 lb');
  assert.equal(formatBodyWeightDiff(1, 'st', EN), '2.2 lb'); // a stone is never used for a difference
  assert.equal(formatBodyWeightDiff(1.23, 'kg', { lang: 'he', locale: EN.locale }), '1.2 ק״ג');
  assert.equal(formatBodyWeightDiff(null, 'kg', EN), '');
  assert.equal(formatBodyWeightRange(56.7, 76.4, 'kg', EN), '56.7–76.4 kg');
  assert.equal(formatBodyWeightRange(56.7, 76.4, 'lb', EN), '125–168.4 lb');
  assert.equal(formatBodyWeightRange(56.7, 76.4, 'st', EN), '8 st 13 lb – 12 st');
  assert.equal(formatBodyWeightRange(null, 76.4, 'kg', EN), '');
});

test('the accepted range follows the unit', () => {
  assert.deepEqual(bodyWeightRange(30, 300, 'kg'), { min: 30, max: 300 });
  assert.deepEqual(bodyWeightRange(30, 300, 'lb'), { min: 67, max: 661 });
  assert.deepEqual(bodyWeightRange(30, 300, 'st'), { min: 5, max: 47 });
});

test('height: centimetres, or feet and inches', () => {
  assert.equal(formatHeight(172, 'cm', EN), '172 cm');
  assert.equal(formatHeight(172.5, 'cm', EN), '172.5 cm');
  assert.equal(formatHeight(172, 'ftin', EN), '5′ 8″');
  assert.equal(formatHeight(172, 'cm', { lang: 'he', locale: EN.locale }), '172 ס״מ');
  assert.equal(formatHeight(172, 'cm', { ...EN, withUnit: false }), '172');
  assert.equal(formatHeight(undefined, 'cm', EN), '');

  assert.deepEqual(heightFields(172, 'cm'), { value: 172 });
  assert.deepEqual(heightFields(172, 'ftin'), { ft: 5, in: 8 });
  assert.equal(heightFromFields({ value: '172' }, 'cm'), 172);
  assert.equal(heightFromFields({ ft: '5', in: '8' }, 'ftin'), 172.7);
  assert.equal(heightFromFields({ ft: '6', in: '' }, 'ftin'), 182.9);
  assert.equal(heightFromFields({ ft: '', in: '8' }, 'ftin'), null);
  assert.equal(heightFromFields({ value: 'x' }, 'cm'), null);
  assert.equal(heightFromFields(null, 'cm'), null);
});

test('energy: kcal, or kilojoules first with kcal in brackets', () => {
  assert.equal(energyValue(2195, 'kcal'), 2195);
  assert.equal(energyValue(2195, 'kj'), 9184);
  assert.equal(energyValue(null, 'kj'), null);
  assert.equal(formatEnergy(2195, 'kcal', EN), '2,195 kcal');
  assert.equal(formatEnergy(2195, 'kj', EN), '9,184 kJ (2,195 kcal)');
  assert.equal(formatEnergy(2195, 'kj', { ...EN, brackets: false }), '9,184 kJ');
  assert.equal(formatEnergy(2195, 'kj', { ...EN, withUnit: false }), '9,184');
  assert.equal(formatEnergy(2195, 'kcal', { lang: 'he', locale: EN.locale }), '2,195 קלוריות');
  assert.equal(formatEnergy(0, 'kcal', EN), '0 kcal');
  assert.equal(formatEnergy(undefined, 'kcal', EN), '');
  assert.equal(energyFromInput('9184', 'kj'), 2195);
  assert.equal(energyFromInput('2195', 'kcal'), 2195);
  assert.equal(energyFromInput('', 'kcal'), null);
  assert.equal(energyFromInput('-5', 'kcal'), null);
});

test('energy: the sentence form of the word and the sign', () => {
  const HE = { lang: 'he', locale: EN.locale };
  assert.equal(formatEnergy(250, 'kcal', { ...HE, long: true }), '250 קלוריות');
  assert.equal(formatEnergy(250, 'kcal', HE), '250 קלוריות');
  assert.equal(formatEnergy(250, 'kcal', { ...EN, long: true }), '250 kcal');
  assert.equal(formatEnergy(250, 'kcal', { ...EN, signed: true }), '+250 kcal');
  assert.equal(formatEnergy(-250, 'kcal', { ...EN, signed: true }), '−250 kcal');
  assert.equal(formatEnergy(0, 'kcal', { ...EN, signed: true }), '0 kcal');
  assert.equal(formatEnergy(-250, 'kj', { ...EN, signed: true }), '−1,046 kJ (−250 kcal)');
  assert.equal(formatEnergy(250, 'kj', { ...EN, signed: true, brackets: false }), '+1,046 kJ');
  assert.equal(formatEnergy(250, 'kj', { ...HE, long: true }), '1,046 kJ (250 קלוריות)');
});

test('lifts: kg to 0.01, pounds to the nearest half; typing and reading back agree', () => {
  assert.equal(liftValue(62.5, 'kg'), 62.5);
  assert.equal(liftValue(20, 'lb'), 44); // 44.09 → 44
  assert.equal(liftValue(61.23, 'lb'), 135);
  assert.equal(liftValue(null, 'kg'), null);
  assert.equal(liftToKg('135', 'lb'), 61.23);
  assert.equal(liftToKg('60', 'kg'), 60);
  assert.equal(liftToKg('', 'kg'), null);
  assert.equal(liftToKg('x', 'lb'), null);
  for (const lb of [5, 10, 45, 95, 135, 185, 225, 315]) assert.equal(liftValue(liftToKg(lb, 'lb'), 'lb'), lb, `${lb} lb`);
  assert.equal(formatLift(62.5, 'kg', EN), '62.5 kg');
  assert.equal(formatLift(61.23, 'lb', EN), '135 lb');
  assert.equal(formatLift(62.5, 'kg', { lang: 'he', locale: EN.locale }), '62.5 ק״ג');
  assert.equal(formatLift(62.5, 'kg', { ...EN, withUnit: false }), '62.5');
  assert.equal(formatLift(undefined, 'kg', EN), '');
});

test('the stepper moves by 2.5 kg or by 5 lb, whatever the stored kg is', () => {
  assert.deepEqual(LIFT_STEP, { kg: 2.5, lb: 5 });
  assert.equal(liftStep('kg'), 2.5);
  assert.equal(liftStep('lb'), 5);
  assert.equal(stepLiftKg(60, 'kg', 1), 62.5);
  assert.equal(stepLiftKg(60, 'kg', -1), 57.5);
  assert.equal(stepLiftKg(0, 'kg', -1), 0); // never below zero
  assert.equal(stepLiftKg(null, 'kg', 1), 2.5); // nothing set yet: starts from zero
  // 135 lb → 140 lb → 135 lb, in kg: 63.5 and back to 61.23
  const up = stepLiftKg(61.23, 'lb', 1);
  assert.equal(liftValue(up, 'lb'), 140);
  assert.equal(liftValue(stepLiftKg(up, 'lb', -1), 'lb'), 135);
  assert.equal(stepLiftKg(0, 'lb', -1), 0);
  assert.equal(liftValue(stepLiftKg(0, 'lb', 1), 'lb'), 5);
  // a kg weight that is not a multiple of 5 lb: the shown number moves by exactly 5
  assert.equal(liftValue(stepLiftKg(20, 'lb', 1), 'lb'), 49); // 44 → 49
});

test('volume in the unit of the lifts', () => {
  assert.equal(formatVolume(12400, 'kg', EN), '12,400 kg');
  assert.equal(formatVolume(12400, 'lb', EN), '27,337 lb');
  assert.equal(formatVolume(null, 'kg', EN), '');
  assert.equal(formatVolume(0, 'kg', EN), '0 kg');
  assert.equal(formatVolume(12400, 'lb', { ...EN, withUnit: false }), '27,337');
  assert.equal(liftDeltaValue(2.5, 'kg'), 2.5);
  assert.equal(liftDeltaValue(-2.5, 'lb'), -5.5);
  assert.equal(liftDeltaValue(2.27, 'lb'), 5);
  assert.equal(liftDeltaValue(undefined, 'kg'), null);
  assert.deepEqual(bodyWeightRate('kg'), { unit: 'kg', scale: 1 });
  assert.equal(bodyWeightRate('st').unit, 'lb');
  assert.ok(Math.abs(bodyWeightRate('lb').scale - 2.2046) < 0.0001);
});

test('unit words: one entry per language, every key present, none empty', () => {
  const bases = [...new Set(LANGUAGES.map((l) => l.base))].sort();
  assert.deepEqual(Object.keys(UNIT_LABELS).sort(), bases);
  for (const [lang, L] of Object.entries(UNIT_LABELS)) {
    for (const key of ['kg', 'lb', 'st', 'cm', 'kcal', 'kj']) assert.ok(typeof L[key] === 'string' && L[key].length > 0, `${lang}.${key}`);
  }
  assert.deepEqual(unitLabels('xx'), unitLabels('en'));
  assert.equal(unitLabels('he').kg, 'ק״ג');
});

test('every language formats every unit without throwing and keeps Latin digits', () => {
  for (const l of LANGUAGES) {
    const o = { lang: l.base, locale: `${l.intl}-u-ca-gregory-nu-latn` };
    for (const s of [
      formatBodyWeight(74.3, 'kg', o), formatBodyWeight(74.3, 'lb', o), formatBodyWeight(74.3, 'st', o),
      formatHeight(172, 'cm', o), formatHeight(172, 'ftin', o),
      formatEnergy(2195, 'kcal', o), formatEnergy(2195, 'kj', o),
      formatLift(62.5, 'kg', o), formatLift(62.5, 'lb', o), formatVolume(12400, 'lb', o),
    ]) {
      assert.ok(s.length > 0, `${l.variant}: empty`);
      assert.match(s, /[0-9]/, `${l.variant}: ${s}`);
      assert.doesNotMatch(s, /[٠-٩۰-۹০-৯०-९]/, `${l.variant} non-Latin digits: ${s}`);
    }
  }
});
