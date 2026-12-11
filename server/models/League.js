const mongoose = require('mongoose');

// A private league of the weekly XP table: a code that lets people in. Who is in it is kept in
// LeagueMember. A league has no name of its own (it is called after the member who has been in it the
// longest) and is deleted when the last member leaves.
const leagueSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('League', leagueSchema);
