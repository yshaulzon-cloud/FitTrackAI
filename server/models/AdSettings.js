// The single document that holds the owner's ad settings (see utils/adSettings.js).
// It belongs to the app, not to a user: no userId, so it is not part of USER_DATA_MODELS.
const mongoose = require('mongoose');
const { BOOLEANS, NUMBERS } = require('../utils/adSettings');

const fields = { key: { type: String, required: true, unique: true } };
for (const name of Object.keys(BOOLEANS)) fields[name] = { type: Boolean };
for (const [name, { min, max }] of Object.entries(NUMBERS)) fields[name] = { type: Number, min, max };

module.exports = mongoose.model('AdSettings', new mongoose.Schema(fields, { timestamps: true }));
