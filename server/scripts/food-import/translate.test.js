// The development-time name translator (translate.js + glossary/*.json). Run:
//   cd server && node --test scripts/food-import/translate.test.js
const test = require('node:test');
const assert = require('node:assert');
const { translate, translateDetailed, WORDS, PHRASES } = require('./translate');

test('segments keep their order; inside a segment the head noun comes first', () => {
  assert.strictEqual(translate('Chicken, broilers or fryers, breast, meat only, cooked, roasted'), 'עוף, פטמים או עופות לטיגון, חזה, בשר בלבד, מבושל, צלוי');
  assert.strictEqual(translate('Chocolate chip cookies'), 'עוגיות שבבי שוקולד');
  assert.strictEqual(translate('Brown rice'), 'אורז חום');
});

test('cooking and processing words go after the noun, wherever they were written', () => {
  assert.strictEqual(translate('Fried chicken'), 'עוף מטוגן');
  assert.strictEqual(translate('Bologna canned'), 'מורטדלה משומר');
  assert.strictEqual(translate('Cereals ready-to-eat'), 'דגנים מוכן לאכילה');
});

test('function words: with / without / in / and / or, numbers stay in front of what they count', () => {
  assert.strictEqual(translate('Pasta with cream sauce and seafood'), 'פסטה עם רוטב שמנת ופירות ים');
  assert.strictEqual(translate('Garlic in oil'), 'שום בשמן');
  assert.strictEqual(translate('Ground beef, 85% lean'), 'בקר טחון, 85% רזה');
});

test('"made from", "cream of ... soup" and "all" read as Hebrew would', () => {
  assert.strictEqual(translate('Soy sauce made from hydrolyzed vegetable protein'), 'רוטב סויה העשוי מחלבון ירק מוקרס');
  assert.strictEqual(translate('Cream of mushroom soup'), 'מרק שמנת פטרייה');
  assert.strictEqual(translate('Soymilk (All flavors)'), 'משקה סויה (כל טעמים)');
});

test('brands and runs of capital letters stay in Latin letters', () => {
  assert.strictEqual(translate('KELLOGG\'S, Corn Flakes'), 'KELLOGG\'S, קורנפלקס');
  assert.strictEqual(translate('BENECOL Light Spread'), 'ממרח קל BENECOL');
});

test('a word that is not in the glossary makes the name untranslatable, and is reported (nothing is guessed)', () => {
  const r = translateDetailed('Chicken with zzyzx');
  assert.strictEqual(r.he, null);
  assert.deepStrictEqual(r.missing, ['zzyzx']);
  assert.strictEqual(translate('Chicken < 90% fat'), null, 'comparison signs would change the meaning: left untranslated');
});

test('the glossary has no Latin leftovers in its Hebrew values (other than brands) and no empty values', () => {
  const brandish = /^[A-Za-z' .\-]+$/;
  for (const [k, v] of Object.entries({ ...WORDS, ...PHRASES })) {
    assert.ok(typeof v === 'string' && v.length > 0, `empty value for "${k}"`);
    assert.ok(/[֐-׿]/.test(v) || brandish.test(v), `"${k}" -> "${v}" is neither Hebrew nor a brand`);
    assert.ok(!/[Ⴀ-ჿ]/.test(v), `"${k}" has Georgian letters`);
  }
});
