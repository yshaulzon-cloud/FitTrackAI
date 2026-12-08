// Weekday names in the interface language (lib/format.mjs). Day 0 is Sunday, as in Date#getDay().
// 7 January 2024 is a Sunday, so day d of that week is weekday d.
import { fmtDate } from './format.mjs';

export const weekdayName = (day, style = 'long', locale) => fmtDate(new Date(2024, 0, 7 + day, 12), { weekday: style }, locale);

// The one-letter column headers of the week charts. Hebrew keeps its letters (א ב ג …, without the geresh
// that Intl adds); every other language takes its own narrow weekday from Intl.
const HEBREW = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
export const weekLetters = (isHe, locale) => (isHe ? HEBREW : HEBREW.map((_, day) => weekdayName(day, 'narrow', locale)));
