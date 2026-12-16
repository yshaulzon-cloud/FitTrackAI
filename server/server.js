const express = require('express');
const mongoose = require('mongoose');
const mongoSanitize = require('express-mongo-sanitize');
const path = require('path');
require('dotenv').config();

// Refuse to start in production without the variables the server cannot run safely without
// (JWT_SECRET of 32+ bytes, MONGODB_URI, GOOGLE_CLIENT_ID, CORS_ORIGIN). Names only, never values.
require('./utils/env').assertEnv();

// A query filter that names a path the schema does not have is an error instead of being silently
// dropped (which can turn a filter into "match everything"). 'throw' is the strict form of `true`.
mongoose.set('strictQuery', 'throw');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const workoutRoutes = require('./routes/workout');
const nutritionRoutes = require('./routes/nutrition');
const photoScanRoutes = require('./routes/photoScan');
const adminRoutes = require('./routes/admin');
const progressionRoutes = require('./routes/progression');
const sleepRoutes = require('./routes/sleep');

const { applyBaseMiddleware } = require('./utils/baseMiddleware');
const { logError } = require('./utils/securityLog');
const fs = require('fs');

const app = express();

// Trust Render's reverse proxy so express-rate-limit reads the real client IP
// from X-Forwarded-For instead of the internal proxy address.
app.set('trust proxy', 1);
// Mongoose's internal version counter (__v) is never part of an answer (security round 3, task 9):
// dropped for every res.json, including .lean() results that skip the schema's toJSON.
app.set('json replacer', (key, value) => (key === '__v' ? undefined : value));

// helmet → CORS → global rate limiter, in that order (see utils/baseMiddleware.js: CORS must come before the
// limiter so a 429 still carries CORS headers, and the limiter counts per signed-in user, else per IP).
// Auth-specific routes have their own stricter limiters in routes/auth.js.
// Production is API-only (the client is on Wangus); a local all-in-one run may also serve client/dist.
const clientDist = path.join(__dirname, '..', 'client', 'dist');
const servesClient = fs.existsSync(path.join(clientDist, 'index.html'));
applyBaseMiddleware(app, { servesClient });

app.use(express.json({ limit: '1mb' }));
app.use(mongoSanitize());

// API Routes
app.use('/auth', authRoutes);
app.use('/user', userRoutes);
app.use('/workout', workoutRoutes);
app.use('/nutrition', photoScanRoutes); // POST /nutrition/photo (Premium)
app.use('/nutrition', nutritionRoutes);
app.use('/admin', adminRoutes);
app.use('/progression', progressionRoutes);
app.use('/sleep', sleepRoutes);

// Bump on each release so a deployed build is verifiable from the health
// endpoints (poll GET / or /health after pushing to confirm Render redeployed).
const API_VERSION = '1.0.21';

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', version: API_VERSION, timestamp: new Date().toISOString() });
});

// Serve frontend static files only if a client/dist exists.
// In production the frontend is hosted on Wangus (app.digtal-c.co.il)
// so this server is API-only. Locally we keep serving so a single
// `npm start` still gives a working all-in-one app.
if (servesClient) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({ name: 'Areto API', status: 'ok', version: API_VERSION });
  });
}

// Global error handler
app.use(require('./utils/errorHandler').errorHandler);

// Connect to MongoDB and start server
const PORT = process.env.PORT || 3001;

// Start HTTP server immediately so Render sees a healthy process
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});

// Connect to MongoDB (retry on failure)
function connectDB() {
  mongoose
    .connect(process.env.MONGODB_URI)
    .then(() => console.log('Connected to MongoDB'))
    .catch((err) => {
      logError('MongoDB connection error (retrying in 5s):', err);
      setTimeout(connectDB, 5000);
    });
}
connectDB();
