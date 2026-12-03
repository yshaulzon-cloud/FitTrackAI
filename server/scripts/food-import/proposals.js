// Mapping proposals (task 5): how a legacy entry of curated.json becomes a food copied from an official
// record. Used by try-map.js (to test proposals before they are merged) and by merge-proposals.js.
//
// A proposal file is a JSON array; one object per food:
//   { id,                       existing id in data/foods/curated.json
//     action: 'map' | 'unverified',
//     primary: { db, recordId, allowAsPurchased? },        (map) the record the values are copied from
//     primaryReason,                                      (map) why this record: state, cut, variety (Hebrew)
//     checks: [{ db, recordId }],                          independent records to cross-check against (0..n)
//     decisions: [{ db, recordId, text }],                 a written reason for each check that fails the threshold
//     state,                                               'raw'|'cooked'|'dry'|'fried'|'baked'|'prepared'|null
//     atwaterNote,                                         why kcal differs from 4/4/9 (only when the rule fails)
//     sugarsNote,                                          why sugars exceed carbs in the source record (only when the rule fails)
//     addNames: { he: [], en: [] },                        only to fill a missing language
//     unverifiedReason,                                    (unverified) what was searched and why nothing fits
//     comment }                                            free text for the orchestrator, not stored
//
// Applying a 'map' proposal: sets primary / primaryReason / checks / decisions / state / atwaterNote, keeps the
// old values as `previous` (for the change report), and drops legacy, waivers, confidence and unverifiedReason.
// Applying 'unverified': keeps the legacy values and waivers, and replaces unverifiedReason.
const STATES = ['raw', 'cooked', 'dry', 'fried', 'baked', 'prepared'];
const DBS = ['moh', 'fdc-foundation', 'fdc-sr', 'fndds', 'bls', 'cofid', 'cnf', 'afcd', 'label'];

function validate(p) {
  const bad = [];
  if (!p || typeof p.id !== 'string') return ['proposal without id'];
  if (!['map', 'unverified'].includes(p.action)) bad.push(`action "${p.action}"`);
  if (p.action === 'map') {
    if (!p.primary || !DBS.includes(p.primary.db) || !String(p.primary.recordId || '').trim()) bad.push('map without a valid primary {db, recordId}');
    if (!(p.primaryReason || '').trim()) bad.push('map without primaryReason');
  }
  if (p.action === 'unverified' && !(p.unverifiedReason || '').trim()) bad.push('unverified without unverifiedReason');
  for (const c of p.checks || []) if (!DBS.includes(c.db) || !String(c.recordId || '').trim()) bad.push(`bad check ${JSON.stringify(c)}`);
  for (const d of p.decisions || []) if (!d.db || !d.recordId || !(d.text || '').trim()) bad.push(`bad decision ${JSON.stringify(d)}`);
  if (p.state !== undefined && p.state !== null && !STATES.includes(p.state)) bad.push(`state "${p.state}"`);
  return bad;
}

// Returns { curated, problems } where curated is a NEW object (input untouched).
function applyProposals(curated, proposals) {
  const out = JSON.parse(JSON.stringify(curated));
  const byId = new Map(out.foods.map((f) => [f.id, f]));
  const problems = [];
  const seen = new Set();
  for (const p of proposals) {
    const bad = validate(p);
    if (bad.length) { problems.push({ id: p && p.id, message: bad.join('; ') }); continue; }
    if (seen.has(p.id)) { problems.push({ id: p.id, message: 'two proposals for one food' }); continue; }
    seen.add(p.id);
    const f = byId.get(p.id);
    if (!f) { problems.push({ id: p.id, message: 'no such id in curated.json' }); continue; }
    if (p.addNames) {
      for (const lang of ['he', 'en']) for (const n of p.addNames[lang] || []) {
        const name = String(n).trim().toLowerCase();
        if (name && !f.names[lang].includes(name)) f.names[lang].push(name);
      }
    }
    if (p.action === 'map') {
      if (f.legacy) f.previous = { ...f.legacy, from: 'utils/calculations.js@fce0525' };
      delete f.legacy; delete f.waivers; delete f.unverifiedReason; delete f.confidence;
      f.primary = { db: p.primary.db, recordId: String(p.primary.recordId), ...(p.primary.allowAsPurchased ? { allowAsPurchased: true } : {}) };
      if (p.primary.db === 'label') Object.assign(f.primary, p.primary);
      f.primaryReason = p.primaryReason.trim();
      f.checks = (p.checks || []).map((c) => ({ db: c.db, recordId: String(c.recordId) }));
      if (p.decisions && p.decisions.length) f.decisions = p.decisions.map((d) => ({ db: d.db, recordId: String(d.recordId), text: d.text.trim() })); else delete f.decisions;
      f.state = p.state ?? null;
      if ((p.atwaterNote || '').trim()) f.atwaterNote = p.atwaterNote.trim(); else delete f.atwaterNote;
      if ((p.sugarsNote || '').trim()) f.sugarsNote = p.sugarsNote.trim(); else delete f.sugarsNote;
    } else {
      f.unverifiedReason = p.unverifiedReason.trim();
      if (p.checks) f.checks = p.checks.map((c) => ({ db: c.db, recordId: String(c.recordId) }));
      if (p.state !== undefined) f.state = p.state;
    }
  }
  return { curated: out, problems };
}

module.exports = { applyProposals, validate, STATES, DBS };
