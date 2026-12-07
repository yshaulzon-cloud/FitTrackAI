// One-time migration (Dec 2026): the equipment item "pull-up & dip bars" was split in two. Everyone
// who had picked it owned both as far as the app knew, so they get 'dip_bars' as well.
//
//   node scripts/add-dip-bars.js            counts only, writes nothing
//   node scripts/add-dip-bars.js --apply    adds 'dip_bars', once
//
// Run it right after the server that knows 'dip_bars' is deployed and BEFORE the client with the two
// separate buttons: afterwards "pull-up bar without dip bars" is a real answer. A marker in the
// `migrations` collection stops a second run from undoing that answer.
const path = require('path');
const mongoose = require('mongoose');

const MARKER = 'add-dip-bars';
const FILTER = { $and: [{ 'profile.equipment': 'pullup_bar' }, { 'profile.equipment': { $ne: 'dip_bars' } }] };

async function addDipBars(db, { apply = false } = {}) {
  const users = db.collection('users');
  const migrations = db.collection('migrations');
  if (await migrations.findOne({ _id: MARKER })) return { alreadyDone: true, matched: 0, changed: 0 };
  const matched = await users.countDocuments(FILTER);
  if (!apply) return { alreadyDone: false, matched, changed: 0 };
  const { modifiedCount } = await users.updateMany(FILTER, { $addToSet: { 'profile.equipment': 'dip_bars' } });
  await migrations.insertOne({ _id: MARKER, at: new Date(), changed: modifiedCount });
  return { alreadyDone: false, matched, changed: modifiedCount };
}

async function main() {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const apply = process.argv.includes('--apply');
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const r = await addDipBars(mongoose.connection.db, { apply });
    if (r.alreadyDone) console.log('Already done (marker found). Nothing was changed.');
    else if (!apply) console.log(`Dry run: ${r.matched} profile(s) would get 'dip_bars'. Add --apply to write.`);
    else console.log(`Done: 'dip_bars' added to ${r.changed} profile(s).`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => { console.error('Migration failed:', err.message); process.exit(1); });
}

module.exports = { addDipBars };
