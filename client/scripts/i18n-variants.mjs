#!/usr/bin/env node
// Writes src/locales/en-US.json, en-GB.json, en-AU.json and en-001.json from src/locales/en.json (the one English source)
// with the word table in src/lib/enVariants.mjs. Run it after any change to en.json: node scripts/i18n-variants.mjs
// (lib/i18nStructure.test.mjs fails when an override file is out of date.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN_VARIANTS, buildOverrides } from '../src/lib/enVariants.mjs';

const LOCALES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'locales');
const en = JSON.parse(fs.readFileSync(path.join(LOCALES, 'en.json'), 'utf8'));
for (const variant of EN_VARIANTS) {
  const overrides = buildOverrides(en, variant);
  fs.writeFileSync(path.join(LOCALES, `${variant}.json`), `${JSON.stringify(overrides, null, 2)}\n`);
  console.log(`${variant}.json: ${Object.keys(overrides).length} override(s)`);
}
