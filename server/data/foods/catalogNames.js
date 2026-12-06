'use strict';
// Names of catalog records in the ten translated languages (task 2h stage 1, docs/food-i18n.md §11).
//
// The catalog (catalog.json.gz, 33.8k records) is named in Hebrew and English only. Translating all of it was not
// approved; what was done is the first stage: the 249 catalog records that the coverage list resolves to (the foods
// people really type that are not curated: "Sushi roll, California", "Cheese, brie", "Coffee, Turkish" ...) have a
// hand-checked name in each language, in data/foods/catalog-names/<lang>.json ({ lang, translation, names: { id: name } }).
// Written at development time (no translation service in the app), `reviewed: false` until a native speaker has read it.
// Generated from the English names; brand names and source codes ("NFS", "FFQ-") are left out.
//
//   byId(recordId) -> { es: '...', fr: '...', ... } (only the languages that have one) or null
//   count()        the number of records that carry names
const fs = require('fs');
const path = require('path');
const { NAME_LANGS } = require('./langs');

const DIR = path.join(__dirname, 'catalog-names');
let MAP = null;

function load() {
  if (MAP) return MAP;
  MAP = new Map();
  for (const lang of NAME_LANGS) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(path.join(DIR, `${lang}.json`), 'utf8')); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    for (const [id, name] of Object.entries(raw.names || {})) {
      let o = MAP.get(id);
      if (!o) MAP.set(id, (o = {}));
      o[lang] = name;
    }
  }
  return MAP;
}

module.exports = { byId: (id) => load().get(id) || null, count: () => load().size, all: () => load(), _reset: () => { MAP = null; } };
