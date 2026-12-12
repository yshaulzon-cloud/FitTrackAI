// The app's filled icon set: colorful gradient drawings built in code, in the spirit of the streak
// flame (public/streak-logo.png). Everything sits on a 24×24 box; the pale shapes (egg, calendar, silver)
// carry an edge so they still read on the light theme. Settings and the Journey tab use the line set in
// LineIcon.jsx instead.
import { useId } from 'react';

const GRADIENTS = {
  fire: ['#FFD23F', '#FF7A18', '#DE2B1D'],
  ember: ['#FFF6BF', '#FFC531'],
  gold: ['#FFE57A', '#FFB300', '#DE7F00'],
  silver: ['#F4F7FC', '#AFBCCE', '#77869E'],
  bronze: ['#F8C493', '#C9783B', '#935023'],
  teal: ['#63F0D2', '#0FAE92'],
  blue: ['#7DCBFF', '#2866DE'],
  violet: ['#BFB0FF', '#6246DE'],
  pink: ['#FF9FBC', '#DD336A'],
  green: ['#AEEF6C', '#239545'],
  slate: ['#C6CFDD', '#6F7C93'],
  cream: ['#FFFCF2', '#F4D99F'],
};

const MEDALS = { 1: ['gold', '#B06A00', '#6B3F00'], 2: ['silver', '#6A7890', '#33415A'], 3: ['bronze', '#7C421A', '#4A2408'] };

// Each icon gets `g(name)` (a gradient fill of its own) and the props that change its drawing.
const ICONS = {
  flame: (g) => (<>
    <path d="M12 1.6c.5 3.3 2.7 4.9 4.5 7 1.8 2 3 4 3 6.5 0 4.2-3.3 7.3-7.5 7.3s-7.5-3.100-7.500-7.300c0-2.100.8-4 2.200-5.500.3 1.300 1 2.300 2.100 2.900C8.300 8.500 9.400 4.500 12 1.600z" fill={g('fire')} />
    <path d="M12.300 11c.4 1.900 3.500 3.400 3.500 6.400a3.800 3.800 0 0 1-7.600 0c0-1.500.7-2.700 1.600-3.500.1.8.5 1.400 1.100 1.700 0-1.700.4-3.300 1.400-4.600z" fill={g('ember')} />
  </>),
  bolt: (g) => (<>
    <path d="M13.900 1.800 4.500 13.300c-.4.5 0 1.300.6 1.300h5.100l-1.600 7.200c-.2.800.8 1.300 1.300.6l9.600-11.900c.4-.5 0-1.300-.6-1.300h-5.200l1.500-6.800c.2-.8-.8-1.200-1.300-.6z" fill={g('gold')} stroke="#C77800" strokeWidth="0.800" strokeLinejoin="round" />
    <path d="M12.600 4.600 7 11.600h2.600z" fill="#fff" opacity="0.550" />
  </>),
  shield: (g) => (<>
    <path d="M12 1.600 20.800 4.800v6.400c0 5.100-3.600 9.300-8.800 11.300-5.200-2-8.800-6.200-8.800-11.300V4.800z" fill={g('violet')} />
    <path d="M8 12.200l4-3.900 4 3.900M8 16.600l4-3.900 4 3.900" fill="none" stroke="#fff" strokeWidth="2.300" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  dumbbell: (g, { tone = 'teal' }) => (
    <g transform="rotate(-35 12 12)">
      <rect x="6.500" y="10.400" width="11" height="3.200" rx="1" fill={g('slate')} />
      <rect x="1.600" y="8.200" width="3" height="7.600" rx="1.400" fill={g(tone)} />
      <rect x="19.400" y="8.200" width="3" height="7.600" rx="1.400" fill={g(tone)} />
      <rect x="4.600" y="5.800" width="4" height="12.400" rx="1.700" fill={g(tone)} />
      <rect x="15.400" y="5.800" width="4" height="12.400" rx="1.700" fill={g(tone)} />
      <path d="M6 8v4M16.800 8v4" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.600" />
    </g>
  ),
  target: (g, { tone = 'teal' }) => (<>
    <circle cx="12" cy="12" r="10.600" fill={g(tone)} />
    <circle cx="12" cy="12" r="7.300" fill="#fff" />
    <circle cx="12" cy="12" r="4.600" fill={g(tone)} />
    <circle cx="12" cy="12" r="1.800" fill="#fff" />
  </>),
  bullseye: (g) => (<>
    <circle cx="11" cy="13" r="9.800" fill={g('blue')} />
    <circle cx="11" cy="13" r="6.500" fill="#fff" />
    <circle cx="11" cy="13" r="3.600" fill={g('blue')} />
    <path d="M11 13l8.200-8.200" stroke="#E8590C" strokeWidth="2.200" strokeLinecap="round" />
    <path d="M16.600 4.600 19.800 1.400l.5 2.300 2.300.5-3.200 3.200-2.300-.5z" fill={g('fire')} />
  </>),
  scale: (g) => (<>
    <rect x="2.400" y="2.600" width="19.200" height="18.800" rx="5" fill={g('gold')} />
    <path d="M6.400 11.400a5.600 5.600 0 0 1 11.200 0z" fill="#fff" />
    <path d="M12 11.400l2.600-3.600" stroke="#DE2B1D" strokeWidth="1.600" strokeLinecap="round" />
    <path d="M7.500 17.200h2.800M13.700 17.200h2.800" stroke="#8A5300" strokeWidth="1.600" strokeLinecap="round" />
  </>),
  moon: (g) => (<>
    <path d="M21.400 14.900A9.700 9.700 0 0 1 9.100 2.600a9.700 9.700 0 1 0 12.300 12.300z" fill={g('violet')} />
    <circle cx="16.200" cy="5" r="1.500" fill={g('gold')} />
    <circle cx="20.600" cy="9.600" r="1" fill={g('gold')} />
  </>),
  calendar: (g) => (<>
    <rect x="2.800" y="4" width="18.400" height="17.800" rx="3.800" fill="#fff" stroke="#8D99AF" strokeWidth="0.900" />
    <path d="M2.800 7.800C2.800 5.700 4.500 4 6.600 4h10.800c2.100 0 3.800 1.700 3.800 3.800v2.600H2.800z" fill={g('pink')} />
    <path d="M7.800 2.200v3.600M16.200 2.200v3.600" stroke="#515E75" strokeWidth="2.200" strokeLinecap="round" />
    <path d="M7.500 14h1M11.500 14h1M15.500 14h1M7.500 18h1M11.500 18h1" stroke="#6F7C93" strokeWidth="2" strokeLinecap="round" />
  </>),
  calendarCheck: (g) => (<>
    <rect x="2.800" y="4" width="18.400" height="17.800" rx="3.800" fill="#fff" stroke="#8D99AF" strokeWidth="0.900" />
    <path d="M2.800 7.800C2.800 5.700 4.500 4 6.600 4h10.800c2.100 0 3.800 1.700 3.800 3.800v2.600H2.800z" fill={g('teal')} />
    <path d="M7.800 2.200v3.600M16.200 2.200v3.600" stroke="#515E75" strokeWidth="2.200" strokeLinecap="round" />
    <path d="M7.600 15.800l3 2.900 5.800-5.600" fill="none" stroke="#0E9A81" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  salad: (g) => (<>
    <circle cx="7.600" cy="10" r="4.200" fill={g('green')} />
    <circle cx="13.200" cy="8" r="4.600" fill={g('green')} />
    <circle cx="17.600" cy="10.600" r="3.600" fill={g('green')} />
    <circle cx="10.600" cy="10.200" r="2.600" fill={g('pink')} />
    <path d="M2 11.600h20c0 5.600-4.500 10-10 10s-10-4.400-10-10z" fill={g('blue')} />
    <path d="M5.400 14.400c.5 2 1.8 3.600 3.600 4.500" fill="none" stroke="#fff" strokeWidth="1.200" strokeLinecap="round" opacity="0.600" />
  </>),
  egg: (g) => (<>
    <path d="M12 1.800c-4.100 0-8.200 7.200-8.200 12.700 0 4.600 3.700 7.700 8.200 7.700s8.200-3.100 8.200-7.700C20.200 9 16.100 1.800 12 1.800z" fill={g('cream')} stroke="#C79A4B" strokeWidth="0.900" />
    <circle cx="12" cy="14.600" r="4.600" fill={g('gold')} />
    <circle cx="10.500" cy="13.100" r="1.200" fill="#fff" opacity="0.750" />
  </>),
  trophy: (g) => (<>
    <path d="M7 4.600H3.800v1.600c0 2.600 1.9 4.500 4.500 4.600M17 4.600h3.2v1.6c0 2.600-1.9 4.500-4.5 4.6" fill="none" stroke={g('gold')} strokeWidth="2" strokeLinecap="round" />
    <rect x="10.500" y="13.600" width="3" height="5" fill={g('gold')} />
    <path d="M6.200 2.200h11.600v7a5.800 5.800 0 0 1-11.6 0z" fill={g('gold')} />
    <rect x="6.600" y="17.800" width="10.800" height="4" rx="1.200" fill={g('bronze')} />
    <path d="M12 4.600l1.05 2.15 2.35.35-1.7 1.65.4 2.35L12 10l-2.1 1.100.4-2.35-1.7-1.65 2.35-.35z" fill="#fff" opacity="0.900" />
  </>),
  medal: (g, { rank = 1 }) => {
    const [tone, edge, ink] = MEDALS[rank] || MEDALS[3];
    return (<>
      <path d="M5.600 1.400h5l3.600 8h-5z" fill={g('blue')} />
      <path d="M18.400 1.400h-5l-3.600 8h5z" fill={g('pink')} />
      <circle cx="12" cy="15" r="7.800" fill={g(tone)} stroke={edge} strokeWidth="0.900" />
      <circle cx="12" cy="15" r="5.700" fill="none" stroke="#fff" strokeWidth="0.700" opacity="0.750" />
      <text x="12" y="18.300" direction="ltr" textAnchor="middle" fontSize="9.500" fontWeight="800" fill={ink} style={{ fontFamily: 'var(--font-display, sans-serif)' }}>{rank}</text>
    </>);
  },
  crown: (g) => (<>
    <path d="M3.200 17.600 1.800 6.400l5.700 4.4L12 3.200l4.5 7.600 5.700-4.4-1.4 11.2z" fill={g('gold')} stroke="#C77800" strokeWidth="0.700" strokeLinejoin="round" />
    <rect x="3.400" y="18.600" width="17.200" height="3" rx="1.200" fill={g('gold')} stroke="#C77800" strokeWidth="0.700" />
    <circle cx="12" cy="13.400" r="1.700" fill={g('pink')} />
  </>),
  lock: (g) => (<>
    <path d="M7.600 11V7.600a4.4 4.400 0 0 1 8.8 0V11" fill="none" stroke="#8693AA" strokeWidth="2.600" strokeLinecap="round" />
    <rect x="4.200" y="10" width="15.600" height="12" rx="3.200" fill={g('slate')} />
    <circle cx="12" cy="15" r="1.900" fill="#fff" />
    <path d="M12 15.500v3" stroke="#fff" strokeWidth="1.600" strokeLinecap="round" />
  </>),
  clock: (g) => (<>
    <rect x="10.200" y="1.200" width="3.600" height="3.600" rx="1" fill={g('slate')} />
    <path d="M18.400 6.200l1.6-1.6" stroke="#8693AA" strokeWidth="2.400" strokeLinecap="round" />
    <circle cx="12" cy="13.400" r="9.200" fill={g('blue')} />
    <circle cx="12" cy="13.400" r="6.700" fill="#fff" />
    <path d="M12 9.600v3.8l2.800 1.800" fill="none" stroke="#1D3B66" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  check: (g) => (<>
    <circle cx="12" cy="12" r="10.800" fill={g('teal')} />
    <path d="M7 12.4l3.300 3.300 6.600-6.8" fill="none" stroke="#fff" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  sunrise: (g) => (<>
    <path d="M12 2.400v3M3.800 6.800l2.1 2.1M20.200 6.800l-2.1 2.1" stroke="#FF9A1F" strokeWidth="2" strokeLinecap="round" />
    <path d="M5.600 17.200a6.4 6.400 0 0 1 12.8 0z" fill={g('gold')} />
    <rect x="1.800" y="17.200" width="20.400" height="2.600" rx="1.300" fill={g('fire')} />
  </>),
  apple: (g) => (<>
    <path d="M12 7.4c-1.7-1.5-4.7-1.9-6.5.1-2.1 2.3-1.9 6.8.5 10.3 1.8 2.700 3.8 4.2 6 3 2.200 1.200 4.2-.3 6-3 2.400-3.5 2.6-8 .5-10.3-1.8-2-4.8-1.600-6.500-.1z" fill={g('pink')} />
    <path d="M12 7.400V4.6" stroke="#7A4B22" strokeWidth="1.600" strokeLinecap="round" />
    <path d="M12.600 4.8c.3-2.100 2.1-3.100 4.1-2.800-.1 2.100-1.9 3.200-4.1 2.8z" fill={g('green')} />
  </>),
  plate: (g) => (<>
    <circle cx="14.800" cy="12" r="8" fill="#fff" stroke="#8D99AF" strokeWidth="0.900" />
    <circle cx="14.800" cy="12" r="4.800" fill={g('green')} />
    <circle cx="16.200" cy="10.600" r="2.2" fill={g('fire')} />
    <path d="M2.200 3.400v4.800a2 2 0 0 0 4 0V3.400M4.200 3.400v17.200" fill="none" stroke="#6F7C93" strokeWidth="1.600" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  search: (g) => (<>
    <path d="M15.200 15.2l5.6 5.6" stroke="#515E75" strokeWidth="3.400" strokeLinecap="round" />
    <circle cx="10.200" cy="10.2" r="8" fill={g('blue')} />
    <circle cx="10.200" cy="10.2" r="5.200" fill="#E8F4FF" />
  </>),
  camera: (g) => (<>
    <path d="M8.200 4.400h7.600l1.400 2.200h2.600a2 2 0 0 1 2 2v9.200a2 2 0 0 1-2 2H4.200a2 2 0 0 1-2-2V8.600a2 2 0 0 1 2-2h2.600z" fill={g('slate')} />
    <circle cx="12" cy="13" r="4.800" fill={g('blue')} />
    <circle cx="12" cy="13" r="2.600" fill="#E8F4FF" />
  </>),
  download: (g) => (<>
    <rect x="3" y="15.600" width="18" height="6" rx="2.400" fill={g('slate')} />
    <path d="M9.400 2.400h5.2v7.800h3.600L12 17.4l-6.2-7.2h3.6z" fill={g('teal')} />
  </>),
  user: (g) => (<>
    <circle cx="12" cy="7.2" r="5" fill={g('blue')} />
    <path d="M2.8 21.800c0-5 4.1-8 9.2-8s9.2 3 9.2 8z" fill={g('blue')} />
    <path d="M9.400 5.4a3.2 3.2 0 0 1 2.4-1.4" fill="none" stroke="#fff" strokeWidth="1.300" strokeLinecap="round" opacity="0.600" />
  </>),
  mail: (g) => (<>
    <rect x="1.800" y="4.200" width="20.4" height="15.600" rx="3.4" fill={g('blue')} />
    <path d="M3.600 7.2 12 13.4l8.4-6.2" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  bell: (g) => (<>
    <circle cx="12" cy="19.2" r="2.9" fill={g('bronze')} />
    <path d="M12 2.200c-4 0-6.700 3-6.700 7 0 4.500-1.500 6.200-2.500 7.100-.6.6-.2 1.700.7 1.700h17c.9 0 1.3-1.100.7-1.700-1-.9-2.500-2.6-2.5-7.100 0-4-2.700-7-6.700-7z" fill={g('gold')} />
    <path d="M8.100 9.2c0-2 1.200-3.500 2.9-3.900" fill="none" stroke="#fff" strokeWidth="1.400" strokeLinecap="round" opacity="0.700" />
  </>),
  globe: (g) => (<>
    <circle cx="12" cy="12" r="10.600" fill={g('blue')} />
    <path d="M1.8 12h20.400M12 1.8c-6 6-6 14.400 0 20.4 6-6 6-14.400 0-20.4z" fill="none" stroke="#fff" strokeWidth="1.300" strokeLinejoin="round" />
  </>),
  sliders: (g) => (<>
    <path d="M2.800 7h18.400M2.800 17h18.400" stroke="#8693AA" strokeWidth="2.600" strokeLinecap="round" />
    <circle cx="15.400" cy="7" r="4.200" fill={g('teal')} stroke="#fff" strokeWidth="1.200" />
    <circle cx="8.600" cy="17" r="4.200" fill={g('violet')} stroke="#fff" strokeWidth="1.200" />
  </>),
  shieldCheck: (g) => (<>
    <path d="M12 1.600 20.800 4.800v6.400c0 5.100-3.600 9.300-8.800 11.300-5.2-2-8.8-6.2-8.8-11.3V4.8z" fill={g('green')} />
    <path d="M7.700 11.800l3 3 5.7-5.9" fill="none" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  logout: (g) => (<>
    <rect x="2.400" y="2.400" width="11.600" height="19.2" rx="3" fill={g('slate')} />
    <path d="M9 9.600h6.200V5.8L22.4 12l-7.2 6.2v-3.800H9z" fill={g('pink')} />
  </>),
  chat: (g) => (<>
    <path d="M6.4 3h11.2A4.4 4.400 0 0 1 22 7.4v5.2a4.4 4.400 0 0 1-4.4 4.4H11l-5.400 4.400c-.6.5-1.4.1-1.4-.7v-4a4.4 4.400 0 0 1-2.2-3.8V7.4A4.4 4.4 0 0 1 6.4 3z" fill={g('teal')} />
    <path d="M7.800 10h.2M12 10h.2M16.200 10h.2" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" />
  </>),
  star: (g) => (<>
    <path d="M12 1.800l3 6.400 6.800.9c.6.1.9.8.4 1.300l-5 4.700 1.300 6.800c.1.7-.5 1.2-1.1.9L12 19.400l-5.4 3.400c-.6.300-1.3-.2-1.100-.9l1.300-6.800-5-4.700c-.5-.5-.2-1.200.4-1.300L9 8.2z" fill={g('gold')} stroke="#C77800" strokeWidth="0.700" strokeLinejoin="round" />
    <path d="M9.4 10.2 12 5l.2 4.4z" fill="#fff" opacity="0.550" />
  </>),
  play: (g, { tone = 'teal' }) => (<>
    <circle cx="12" cy="12" r="10.800" fill={g(tone)} />
    <path d="M9.200 7.4c0-.8.9-1.3 1.6-.9l6.4 4.600c.6.4.6 1.400 0 1.8l-6.4 4.6c-.7.4-1.600-.1-1.6-.9z" fill="#fff" />
  </>),
  pause: (g, { tone = 'blue' }) => (<>
    <circle cx="12" cy="12" r="10.800" fill={g(tone)} />
    <rect x="7.800" y="7" width="3" height="10" rx="1.200" fill="#fff" />
    <rect x="13.2" y="7" width="3" height="10" rx="1.200" fill="#fff" />
  </>),
  chart: (g) => (<>
    <rect x="2.400" y="13" width="5" height="9" rx="1.600" fill={g('blue')} />
    <rect x="9.500" y="8.400" width="5" height="13.6" rx="1.600" fill={g('violet')} />
    <rect x="16.600" y="2" width="5" height="20" rx="1.600" fill={g('teal')} />
  </>),
  link: (g) => (<>
    <circle cx="8.400" cy="12" r="6" fill="none" stroke={g('teal')} strokeWidth="3.4" />
    <circle cx="15.600" cy="12" r="6" fill="none" stroke={g('violet')} strokeWidth="3.4" />
  </>),
  swap: (g) => (<>
    <path d="M2.6 5.8h11.6V2.400L21.4 8l-7.200 5.6v-3.400H2.6z" fill={g('teal')} />
    <path d="M21.4 13.8H9.8v-3.4L2.6 16l7.2 5.600v-3.400h11.600z" fill={g('blue')} />
  </>),
  home: (g) => (<>
    <path d="M4.2 10h15.600v9.400a2.4 2.400 0 0 1-2.4 2.4H6.600a2.4 2.400 0 0 1-2.4-2.400z" fill={g('blue')} />
    <path d="M12 2.200 1.600 11.200c-.7.6-.3 1.600.6 1.6h19.600c.9 0 1.3-1 .6-1.600z" fill={g('fire')} />
    <rect x="9.600" y="14.600" width="4.800" height="7.2" rx="1.2" fill="#fff" />
  </>),
  up: (g) => (<>
    <circle cx="12" cy="12" r="10.800" fill={g('green')} />
    <path d="M12 17.4V7.4M7.2 11.6 12 6.8l4.8 4.800" fill="none" stroke="#fff" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" />
  </>),
  down: (g) => (<>
    <circle cx="12" cy="12" r="10.800" fill={g('violet')} />
    <path d="M12 6.6v10M7.2 12.4 12 17.2l4.800-4.8" fill="none" stroke="#fff" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" />
  </>),
};

export const ICON_NAMES = Object.keys(ICONS);

export default function AppIcon({ name, size = 18, className = '', style, ...options }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const draw = ICONS[name];
  if (!draw) return null;
  const used = new Set();
  const body = draw((gradient) => { used.add(gradient); return `url(#ai${uid}-${gradient})`; }, options);
  return (
    <svg className={`app-icon ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={style}>
      <defs>
        {[...used].map((gradient) => (
          <linearGradient key={gradient} id={`ai${uid}-${gradient}`} x1="0" y1="0" x2="0.35" y2="1">
            {GRADIENTS[gradient].map((color, i, all) => <stop key={color} offset={i / (all.length - 1)} stopColor={color} />)}
          </linearGradient>
        ))}
      </defs>
      {body}
    </svg>
  );
}
