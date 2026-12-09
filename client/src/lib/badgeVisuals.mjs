// Every badge and how its medal looks: one icon (components/LineIcon.jsx) per family, the family's colour, and the number
// that tells the badges of a family apart. Names and descriptions are t.badge_<id> / _desc.
// The ids are the server's (BADGES in server/utils/progression.js); badgeVisuals.test.mjs keeps the
// two lists in step.
export const ALL_BADGES = [
  'first_workout', 'workout_10', 'workout_25', 'workout_50', 'workout_100', 'workout_200',
  'streak_3', 'streak_7', 'streak_14', 'streak_30', 'streak_60', 'streak_100',
  'level_3', 'level_5', 'level_10', 'level_15', 'level_20', 'level_30',
  'first_calorie_goal', 'first_protein_goal',
  'nutrition_streak_7', 'nutrition_streak_4', 'nutrition_streak_8', 'nutrition_streak_12',
  'xp_500', 'xp_1000', 'xp_2500', 'xp_5000', 'xp_10000', 'xp_25000',
  'first_sleep', 'sleep_7', 'sleep_14', 'sleep_30', 'sleep_logs_30', 'sleep_logs_100',
  'weekly_champion',
];

const FAMILIES = [
  [/^(first_workout|workout_\d+)$/, 'dumbbell', 'var(--accent)'],
  [/^streak_\d+$/, 'flame', 'var(--streak)'],
  [/^level_\d+$/, 'shield', 'var(--c-protein)'],
  [/^xp_\d+$/, 'bolt', 'var(--c-fat)'],
  [/^first_calorie_goal$/, 'bullseye', 'var(--c-carbs)'],
  [/^first_protein_goal$/, 'egg', 'var(--c-carbs)'],
  [/^nutrition_streak_\d+$/, 'salad', 'var(--c-carbs)'],
  [/^(first_sleep|sleep_\d+)$/, 'moon', 'var(--violet)'],
  [/^sleep_logs_\d+$/, 'calendarCheck', 'var(--violet)'],
  [/^weekly_champion$/, 'trophy', 'var(--c-fat)'],
];

// "nutrition_streak_7" is the one-week badge; the others of its family count weeks.
const TIERS = { nutrition_streak_7: '1' };

function tierOf(id) {
  if (id in TIERS) return TIERS[id];
  const n = Number(id.split('_').pop());
  if (!n) return '';
  return n >= 1000 ? `${n / 1000}K` : String(n);
}

export function badgeVisual(id) {
  const family = FAMILIES.find(([pattern]) => pattern.test(id));
  return { icon: family ? family[1] : null, tint: family ? family[2] : 'var(--accent)', tier: tierOf(id) };
}
