// Unit tests for the shared loader helpers (no source files needed).
// Run: node --test scripts/food-import/
const test = require('node:test');
const assert = require('node:assert');
const { parseCsv } = require('./csv');
const { num, totalCarbs, makeRow } = require('./row');

test('parseCsv: quotes, escaped quotes, commas and CRLF inside a quoted field', () => {
  const rows = parseCsv('﻿a,b,c\r\n1,"x, ""y""",3\r\n"multi\r\nline",,z');
  assert.deepStrictEqual(rows, [['a', 'b', 'c'], ['1', 'x, "y"', '3'], ['multi\r\nline', '', 'z']]);
});

test('num: blanks and not-determined markers are null, decimal comma accepted, 0 stays 0', () => {
  assert.strictEqual(num(''), null);
  assert.strictEqual(num('N'), null);
  assert.strictEqual(num(' - '), null);
  assert.strictEqual(num('12,5'), 12.5);
  assert.strictEqual(num('0'), 0);
  assert.strictEqual(num(3), 3);
  assert.strictEqual(num('Tr'), null); // trace is the loader's decision, never silently a number
});

test('totalCarbs: available + fibre; missing fibre is noted, not invented', () => {
  assert.deepStrictEqual(totalCarbs(20, 3.1, 'available').carbs, 23.1);
  const r = totalCarbs(20, null, 'available');
  assert.strictEqual(r.carbs, 20);
  assert.match(r.note, /no fibre value/);
  assert.strictEqual(totalCarbs(20, 3, 'total').carbs, 20);
});

test('makeRow: rejects NaN, negatives and undefined nutrients', () => {
  const base = { db: 'bls', recordId: 'X1', version: '4.0', name: 'Test', carbsBasis: 'total',
    per100g: { kcal: 1, protein: 1, carbs: 1, fiber: null, sugars: null, fat: 1, satFat: null, sodium: null, alcohol: null, water: null } };
  assert.ok(makeRow(base));
  assert.throws(() => makeRow({ ...base, per100g: { ...base.per100g, kcal: NaN } }), /kcal/);
  assert.throws(() => makeRow({ ...base, per100g: { ...base.per100g, fat: -1 } }), /fat/);
  const { water, ...noWater } = base.per100g;
  assert.throws(() => makeRow({ ...base, per100g: noWater }), /water is undefined/);
});
