// How the weekly table is laid out: the first three scoring rows stand on the podium, the others are a
// list, and my own row is set apart when the server added it under the top (or while I have no XP).
export const BOARD_TOP = 20; // TOP in server/utils/leaderboard.js

// `everyone` (a private league, which is small): the members without points are listed too, under the others.
export function layoutBoard(entries = [], { everyone = false } = {}) {
  if (everyone) {
    const scoring = entries.filter((e) => e.xp > 0);
    return { podium: scoring.slice(0, 3), rest: [...scoring.slice(3), ...entries.filter((e) => !(e.xp > 0))], apart: null };
  }
  const last = entries[entries.length - 1];
  const apart = last?.isMe && (last.xp <= 0 || entries.length > BOARD_TOP) ? last : null;
  const scoring = (apart ? entries.slice(0, -1) : entries).filter((e) => e.xp > 0);
  return { podium: scoring.slice(0, 3), rest: scoring.slice(3), apart };
}
