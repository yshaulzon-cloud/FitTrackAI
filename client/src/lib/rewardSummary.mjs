// What the XP card shows for one or more XP events that arrived together (a meal can meet both the
// calorie and the protein goal; a workout brings one). Pure, so the edge cases are tested.
// `from` / `to` are the thin bar's position (0..1) before and after; null when the server did not send
// the level thresholds, and then no bar is drawn.
const clamp = (n) => Math.min(1, Math.max(0, n));

export function rewardView(events) {
  const list = (Array.isArray(events) ? events : [events]).filter((e) => e && Number(e.xpGained) > 0);
  if (!list.length) return null;
  const xp = list.reduce((sum, e) => sum + Number(e.xpGained), 0);
  const latest = list.reduce((a, b) => ((Number(b.totalXP) || 0) >= (Number(a.totalXP) || 0) ? b : a));
  const leveledUp = list.some((e) => e.leveledUp);
  const level = Number(latest.level) || null;
  const total = Number(latest.totalXP);
  const floor = Number(latest.xpForCurrentLevel);
  const next = Number(latest.xpForNextLevel);
  const hasBar = latest.xpForCurrentLevel != null && latest.xpForNextLevel != null && next > floor && Number.isFinite(total);
  return {
    xp,
    level,
    leveledUp,
    from: hasBar ? (leveledUp ? 0 : clamp((total - xp - floor) / (next - floor))) : null,
    to: hasBar ? clamp((total - floor) / (next - floor)) : null,
    toNext: hasBar ? Math.max(0, next - total) : null,
  };
}
