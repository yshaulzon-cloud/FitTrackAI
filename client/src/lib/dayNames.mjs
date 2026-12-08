// Plan days come from the generator in Hebrew ("יום א' - פלג גוף עליון (כוח)"). Hebrew shows them as they are;
// every other language gets the same words from the catalogs. One pass over the string, longest phrase first, so
// a replacement is never replaced again.

const PHRASES = {
  'Full Body קל / אירובי': 'dayName.lightFullBodyCardio',
  'אירובי קל + ליבה': 'dayName.lightCardioCore',
  'Full Body + ליבה': 'dayName.fullBodyCore',
  'פלג גוף עליון': 'dayName.upperBody',
  'פלג גוף תחתון': 'dayName.lowerBody',
  'אירובי קל': 'dayName.lightCardio',
  'היפרטרופיה': 'dayName.hypertrophy',
  'Full Body': 'dayName.fullBody',
  'ליבה': 'muscle.core',
  'כוח': 'dayName.strength',
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PHRASE_RE = new RegExp(`יום ([אבגדהוז])'|${Object.keys(PHRASES).map(escape).join('|')}`, 'g');
const DAY_LETTERS = 'אבגדהוז';

export function translateDayName(text, isHe, tr) {
  if (isHe || !text) return text;
  return String(text).replace(PHRASE_RE, (match, letter) => (
    letter ? tr('dayName.day', { n: DAY_LETTERS.indexOf(letter) + 1 }) : tr(PHRASES[match])
  ));
}
