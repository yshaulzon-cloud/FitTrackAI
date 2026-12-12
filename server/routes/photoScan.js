// POST /nutrition/photo: a photo of a meal → a draft estimate (utils/photoScan.js). Mounted on the same
// prefix as routes/nutrition.js. It saves nothing: the app shows the draft, the person checks or edits it,
// and the confirmed numbers go to POST /nutrition/log like a hand-typed meal.
const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const auth = require('../middleware/auth');
const { strictBody, fail } = require('../utils/validate');
const { logError, securityEvent } = require('../utils/securityLog');
const scan = require('../utils/photoScan');
const premium = require('../utils/premium');
const { SCANS_PER_MINUTE } = require('../utils/premiumPlans');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: SCANS_PER_MINUTE,
  keyGenerator: (req) => `scan:${req.userId}`,
  message: { code: 'TOO_MANY', message: 'יותר מדי סריקות, נסה שוב בעוד דקה', messageHe: 'יותר מדי סריקות, נסה שוב בעוד דקה', messageEn: 'Too many scans, try again in a minute' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post(
  '/photo',
  auth,
  limiter,
  strictBody(['image', 'mediaType', 'lang']),
  [body('image').isString(), body('mediaType').isString(), body('lang').optional().isIn(['he', 'en'])],
  async (req, res) => {
    const refuse = (status, code, he, en, extra = {}) => res.status(status).json({ code, message: he, messageHe: he, messageEn: en, ...extra });
    try {
      if (fail(req, res)) return;
      if (!scan.scanAvailable()) return refuse(503, 'SCAN_OFF', 'סריקת תמונה עוד לא זמינה', 'Photo scan is not available yet');
      const { image, mediaType } = req.body;
      if (!scan.checkImage(image, mediaType).ok) return refuse(400, 'IMAGE_INVALID', 'התמונה לא תקינה או גדולה מדי', 'The photo is not valid or is too large');

      // A safety net on the day's spending (utils/photoScan.js dailyBudgetUsd).
      if (await scan.spentTodayUsd() >= scan.dailyBudgetUsd()) {
        securityEvent(req, 'scan.budget');
        return refuse(503, 'SCAN_BUSY', 'הסריקה עמוסה כרגע, נסה שוב מחר', 'Scanning is busy right now, try again tomorrow');
      }

      const taken = await premium.consumeScan(req.userId);
      if (!taken.ok) {
        return refuse(403, 'SCAN_LIMIT',
          taken.premium ? 'ניצלת את כל הסריקות של החודש' : 'ניצלת את הסריקות החינמיות של החודש',
          taken.premium ? 'You used all of this month\'s scans' : 'You used this month\'s free scans',
          { premium: taken.premium, used: taken.used, limit: taken.limit });
      }

      const out = await scan.scanPhoto({ image, mediaType, lang: req.body.lang === 'he' ? 'he' : 'en' });
      let used = taken.used;
      if (out.status === 'failed' || out.status === 'refused') {
        await premium.refundScan(req.userId, taken.month); // the person got nothing
        used -= 1;
      }
      const scans = { used, limit: taken.limit, left: Math.max(0, taken.limit - used) };

      if (out.status === 'ok') return res.json({ result: out.result, scans });
      if (out.status === 'notFood') return refuse(422, 'NOT_FOOD', 'לא זיהינו אוכל בתמונה', 'We could not find food in this photo', { scans });
      if (out.status === 'refused') return refuse(422, 'SCAN_REFUSED', 'לא הצלחנו לנתח את התמונה', 'We could not analyse this photo', { scans });
      return refuse(502, 'SCAN_FAILED', 'הסריקה נכשלה, נסה שוב', 'The scan failed, please try again', { scans });
    } catch (error) {
      logError('Photo scan route error:', error);
      refuse(500, 'SCAN_ERROR', 'שגיאה בסריקה', 'Scan error');
    }
  }
);

module.exports = router;
