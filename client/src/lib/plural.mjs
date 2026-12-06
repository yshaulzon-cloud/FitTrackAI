// Day counts and streak phrases. The words live in the catalogs as plural entries (`plural.*` in src/locales/*.json):
// each language lists the forms its own rules need (one / few / many / other…), picked by Intl.PluralRules from
// `count`, so "1 ימים" / "1 days" / "5 день" never appear. `tr` is the translator from useLang().
//
//   daysWord(5, tr)          "days"            / "ימים"
//   daysLabel(1, tr)         "1 day"           / "1 יום"
//   streakHeadline(5, tr)    "5-day streak"    / "רצף של 5 ימים"      (headline form)
//   streakChip(5, tr)        "5-day streak"    / "5 ימים ברצף"        (chip form)

export const daysWord = (n, tr) => tr('plural.daysWord', { count: Number(n) });
export const daysLabel = (n, tr) => tr('plural.daysCount', { count: Number(n) });
export const streakHeadline = (n, tr) => tr('plural.streakHeadline', { count: Number(n) });
export const streakChip = (n, tr) => tr('plural.streakChip', { count: Number(n) });
