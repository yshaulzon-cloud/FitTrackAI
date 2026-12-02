const mongoose = require('mongoose');

// The stored part of the long-term training program, one document per user.
// Everything else (current block, week, phase, deload, plateau) is computed from
// the workouts by server/utils/trainingProgram.js — only what cannot be derived
// lives here. A separate model rather than a User field because `reviews` grows
// with every block and `auth` loads the whole User on every request.
//
// Created lazily by server/utils/programService.js: a user who already has
// workouts starts block 1 on the NEXT local Sunday (nobody falls into a deload
// right after go-live); a user without workouts gets startedAt null, and the
// first /workout/complete sets it to the Sunday of that week.
const reviewSchema = new mongoose.Schema(
  {
    blockIndex: { type: Number, required: true },
    createdAt: { type: Date, default: Date.now },
    dismissedAt: { type: Date, default: null },
    // The block summary as built by server/utils/blockReview.js (real data only).
    summary: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const trainingProgramSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    // Local Sunday 00:00 of block 1, week 1 (null until the first workout).
    startedAt: { type: Date, default: null },
    // The block whose deload was postponed by a week (allowed once per block).
    deloadPostponedBlock: { type: Number, default: null },
    // Local Sunday of a week in which the user accepted an early / plateau deload.
    deloadAcceptedWeek: { type: Date, default: null },
    upgradeOffer: {
      level: { type: String, enum: ['intermediate', 'advanced', null], default: null },
      status: { type: String, enum: ['none', 'pending', 'later', 'accepted'], default: 'none' },
      fromLevel: { type: String, default: null },
      respondedAtBlock: { type: Number, default: null },
      effectiveBlock: { type: Number, default: null },
    },
    reviews: { type: [reviewSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('TrainingProgram', trainingProgramSchema);
