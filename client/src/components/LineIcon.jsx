// The line drawings of the settings screens and of the Journey tab, in the same hand as the bottom bar's
// icons (NavTabIcon in pages/Dashboard.jsx): 24×24 box, no fill, one colour, 2.1 stroke, round ends. The
// colour is the text colour of whatever holds the icon. The rest of the app uses the filled set in
// AppIcon.jsx.
const ICONS = {
  user: (<>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7" />
  </>),
  target: (<>
    <circle cx="12" cy="12" r="9.500" />
    <circle cx="12" cy="12" r="5.500" />
    <circle cx="12" cy="12" r="1.500" />
  </>),
  // the bar's own dumbbell
  dumbbell: (<>
    <path d="M2 9v6M22 9v6M8 12h8" />
    <rect x="4" y="7" width="4" height="10" rx="1.500" />
    <rect x="16" y="7" width="4" height="10" rx="1.500" />
  </>),
  mail: (<>
    <rect x="3" y="5" width="18" height="14" rx="2.500" />
    <path d="m4 7.500 8 5.500 8-5.500" />
  </>),
  bell: (<>
    <path d="M6 8.500a6 6 0 0 1 12 0c0 6.500 2.500 8.500 2.500 8.500h-17S6 15 6 8.500" />
    <path d="M10.200 20.500a2 2 0 0 0 3.600 0" />
  </>),
  moon: <path d="M12 3a6.500 6.500 0 0 0 9 9 9 9 0 1 1-9-9z" />,
  globe: (<>
    <circle cx="12" cy="12" r="9.500" />
    <path d="M2.500 12h19" />
    <path d="M12 2.500c2.500 2.600 3.800 5.800 3.800 9.500s-1.300 6.900-3.800 9.500c-2.500-2.600-3.800-5.800-3.800-9.500S9.500 5.100 12 2.500z" />
  </>),
  sliders: (<>
    <path d="M3 7h9M18 7h3M3 17h3M12 17h9" />
    <circle cx="15" cy="7" r="2.800" />
    <circle cx="9" cy="17" r="2.800" />
  </>),
  lock: (<>
    <rect x="4" y="11" width="16" height="10" rx="2.500" />
    <path d="M8 11V7.500a4 4 0 0 1 8 0V11" />
  </>),
  shieldCheck: (<>
    <path d="M12 22s8-3.500 8-10V5.500L12 2.500l-8 3V12c0 6.500 8 10 8 10z" />
    <path d="m8.500 11.800 2.500 2.500 4.500-4.600" />
  </>),
  logout: (<>
    <path d="M9 21H5.500a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2H9" />
    <path d="m16 17 5-5-5-5M21 12H9.500" />
  </>),
  search: (<>
    <circle cx="10.500" cy="10.500" r="7" />
    <path d="m20.500 20.500-5-5" />
  </>),
  flame: <path d="M12.500 2.500c.5 4 6.500 6.500 6.500 12a7 7 0 0 1-14 0c0-2.500 1-4.300 2.500-5.500.2 1.700 1 2.800 2.300 3.300-.5-3.600.5-7 2.700-9.800z" />,
  check: <path d="m4.500 12.500 5 5 10-11" />,
  // a target with an arrow in it, so it is not read as `target`
  bullseye: (<>
    <circle cx="12" cy="12" r="1" />
    <path d="M12 7a5 5 0 1 0 5 5" />
    <path d="M12 2.500a9.500 9.500 0 1 0 9.500 9.500" />
    <path d="m12 12 3.500-3.500V5.500l3-3v3h3l-3 3h-3" />
  </>),
  calendarCheck: (<>
    <rect x="3" y="4.500" width="18" height="17" rx="2.500" />
    <path d="M3 10h18M8 2.500v4M16 2.500v4" />
    <path d="m8.800 15.600 2.300 2.300 4.300-4.300" />
  </>),
  scale: (<>
    <rect x="3" y="3" width="18" height="18" rx="4.500" />
    <path d="M7 11.500a5 5 0 0 1 10 0z" />
    <path d="m12 11.500 2-3M8 16.500h2M14 16.500h2" />
  </>),
  shield: (<>
    <path d="M12 22s8-3.500 8-10V5.500L12 2.500l-8 3V12c0 6.500 8 10 8 10z" />
    <path d="m8.500 11.500 3.500-3 3.500 3M8.500 15.500l3.500-3 3.500 3" />
  </>),
  bolt: <path d="M13 2.500 4.500 13.500H11l-1 8 8.500-11H12z" />,
  egg: (<>
    <path d="M12 2.500c-3.800 0-7.500 6.500-7.500 11.500a7.500 7.500 0 0 0 15 0c0-5-3.700-11.500-7.500-11.500z" />
    <circle cx="12" cy="14" r="3.200" />
  </>),
  salad: (<>
    <path d="M2.500 12.500h19a9.500 9 0 0 1-19 0z" />
    <path d="M5.500 12.500C4 9.500 6.200 6.800 9.200 7.800c.6-4 6.300-4.300 6.800-.3 3-.3 4.300 2.500 2.800 5" />
    <path d="m11 12.500 2.500-3.500" />
  </>),
  trophy: (<>
    <path d="M7 3.500h10V9a5 5 0 0 1-10 0z" />
    <path d="M7 5.500H3.500V7A4 4 0 0 0 7.500 11M17 5.500h3.500V7a4 4 0 0 1-4 4" />
    <path d="M12 14v6.500M8 20.500h8" />
  </>),
  crown: (<>
    <path d="M4.500 16.500 3 6.500l5.200 4L12 4l3.800 6.500 5.200-4-1.500 10z" />
    <path d="M4.500 20.500h15" />
  </>),
  // `rank` is written inside the disc
  medal: ({ rank }) => (<>
    <path d="M8.500 9.500 5.500 2.500H10l2 4.500 2-4.500h4.500l-3 7" />
    <circle cx="12" cy="15" r="7" />
    {rank && (
      <text x="12" y="18.200" direction="ltr" textAnchor="middle" fontSize="9" fontWeight="800" fill="currentColor" stroke="none" style={{ fontFamily: 'var(--font-display, sans-serif)' }}>{rank}</text>
    )}
  </>),
  clock: (<>
    <circle cx="12" cy="13.500" r="8" />
    <path d="M10 2.500h4M12 9.500v4l2.500 1.500M18 7.500 19.500 6" />
  </>),
};

export default function LineIcon({ name, size = 24, className = '', ...options }) {
  const entry = ICONS[name];
  if (!entry) return null;
  const drawing = typeof entry === 'function' ? entry(options) : entry;
  return (
    <svg
      className={`line-icon ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {drawing}
    </svg>
  );
}
