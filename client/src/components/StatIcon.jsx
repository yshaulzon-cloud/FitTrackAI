// Small line icons in the style of the nav bar (see NavTabIcon in Dashboard.jsx): the stat rows,
// the streak cards, the reward card and the badge medals all draw from this one set.
const PATHS = {
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /></>,
  dumbbell: <path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11" />,
  scale: <path d="M12 3v18M7 21h10M5 7h6M5 7l-3 6a3 3 0 0 0 6 0zM17 7l-3 6a3 3 0 0 0 6 0zM12 3l5 4M12 3 7 7" />,
  moon: <path d="M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10z" />,
  flame: <path d="M12 3c1 3.5 5 5.5 5 9.5a5 5 0 0 1-10 0C7 10 8.5 8.5 9.5 7c.5 1.5 1.3 2.4 2.8 3-.8-2.3-.8-4.7-.3-7z" />,
  salad: <><path d="M12 8c-1.8-1.8-4.5-2-6-.3-2 2.2-1.8 6.5.5 9.8C8.3 20 10.2 21 12 21s3.7-1 5.5-3.5c2.3-3.3 2.5-7.6.5-9.8-1.5-1.7-4.2-1.5-6 .3z" /><path d="M12 8V5.5" /><path d="M12 6c0-1.5 1-2.5 2.5-2.8" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  // Week streak: a calendar with a tick, so it is not just "a calendar".
  calendarCheck: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4M8.5 15.5l2.5 2.5 4.5-4.5" /></>,
  levels: <path d="M6 12l6-6 6 6M6 18l6-6 6 6" />,
  spark: <path d="M12 4l1.9 5.1L19 11l-5.1 1.9L12 18l-1.9-5.1L5 11l5.1-1.9z" />,
  egg: <><path d="M12 3.5C9 3.5 6 9 6 13.5a6 6 0 0 0 12 0C18 9 15 3.5 12 3.5z" /><circle cx="12" cy="14" r="2.5" /></>,
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3.2 4M16 6h3a3 3 0 0 1-3.2 4M12 13v4M8.5 20h7M10 20v-3h4v3" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
};

export default function StatIcon({ type, color = 'currentColor', size = 17 }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  // Calorie-goal streak: a bullseye with a dart in the middle reads as "you hit the goal".
  if (type === 'bullseye') return <svg {...p}><circle cx="11" cy="13" r="8" /><circle cx="11" cy="13" r="4.5" /><circle cx="11" cy="13" r="1" fill={color} /><path d="M11 13l8-8M15.5 4.5h4v4" /></svg>;
  return PATHS[type] ? <svg {...p}>{PATHS[type]}</svg> : null;
}
