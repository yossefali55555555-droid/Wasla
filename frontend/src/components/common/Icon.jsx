// Wasla icon set: one consistent stroke style (24px grid, 1.8 stroke) used
// everywhere instead of emoji. Each icon is a list of SVG primitives.

const P = (d) => ({ t: 'path', d });
const C = (cx, cy, r) => ({ t: 'circle', cx, cy, r });
const R = (x, y, w, h, rx = 2) => ({ t: 'rect', x, y, w, h, rx });

const ICONS = {
  bell: [P('M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9'), P('M10.3 21a1.94 1.94 0 0 0 3.4 0')],
  bellOff: [P('M6 8a6 6 0 0 1 9.3-5'), P('M18 8c0 7 3 9 3 9H7'), P('M6.3 11.5C5.8 15.6 3 17 3 17h3'), P('M10.3 21a1.94 1.94 0 0 0 3.4 0'), P('M3 3l18 18')],
  sun: [C(12, 12, 4), P('M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4')],
  moon: [P('M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z')],
  menu: [P('M4 6h16M4 12h16M4 18h16')],
  x: [P('M18 6 6 18M6 6l12 12')],
  check: [P('M20 6 9 17l-5-5')],
  checkCircle: [C(12, 12, 10), P('m8.5 12.5 2.5 2.5 4.5-5')],
  alert: [P('M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'), P('M12 9v4M12 17h.01')],
  info: [C(12, 12, 10), P('M12 16v-4M12 8h.01')],
  ban: [C(12, 12, 10), P('m4.9 4.9 14.2 14.2')],
  pin: [P('M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z'), C(12, 10, 3)],
  map: [P('M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z'), P('M9 4v14M15 6v14')],
  store: [P('M3 9l2-5h14l2 5'), P('M3 9h18v1.5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z'), P('M5 13v7h14v-7'), P('M10 20v-4h4v4')],
  hardhat: [P('M2 18a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1z'), P('M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5'), P('M4 15v-3a6 6 0 0 1 6-6'), P('M14 6a6 6 0 0 1 6 6v3')],
  receipt: [P('M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z'), P('M9 8h6M9 12h6M9 16h3')],
  tag: [P('M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z'), C(7.5, 7.5, 1.5)],
  cart: [C(9, 20, 1.2), C(18, 20, 1.2), P('M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 7H6')],
  truck: [P('M2 6h12v11H2z'), P('M14 9h4l4 4v4h-8'), C(6, 18, 2), C(18, 18, 2)],
  box: [P('M21 8 12 3 3 8v8l9 5 9-5z'), P('M3 8l9 5 9-5M12 13v8')],
  wallet: [P('M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'), P('M3 7V6a2 2 0 0 1 2-2h11'), P('M16 13.5h2')],
  banknote: [R(2, 6, 20, 12, 2), C(12, 12, 2.5), P('M6 12h.01M18 12h.01')],
  chart: [P('M3 3v18h18'), P('M8 16v-5M13 16V7M18 16v-4')],
  scale: [P('M12 3v18M8 21h8M5 7h14'), P('M5 7l-3 7a3 3 0 0 0 6 0z'), P('M19 7l-3 7a3 3 0 0 0 6 0z')],
  printer: [P('M6 9V3h12v6'), P('M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2'), P('M6 14h12v7H6z')],
  star: [P('M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z')],
  trendDown: [P('M22 17l-8.5-8.5-5 5L2 7'), P('M16 17h6v-6')],
  trendUp: [P('M22 7l-8.5 8.5-5-5L2 17'), P('M16 7h6v6')],
  search: [C(11, 11, 7), P('m21 21-4.3-4.3')],
  plus: [P('M12 5v14M5 12h14')],
  refresh: [P('M21 12a9 9 0 0 1-15.5 6.2L3 16'), P('M3 21v-5h5'), P('M3 12a9 9 0 0 1 15.5-6.2L21 8'), P('M21 3v5h-5')],
  eye: [P('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z'), C(12, 12, 3)],
  eyeOff: [P('M2 12s3.5-7 10-7c1.6 0 3 .4 4.3 1M22 12s-3.5 7-10 7c-1.6 0-3-.4-4.3-1'), P('M3 3l18 18'), P('M9.9 9.9a3 3 0 0 0 4.2 4.2')],
  pen: [P('M12 20h9'), P('M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z')],
  camera: [P('M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'), C(12, 13, 3.5)],
  eraser: [P('M7 21h10'), P('M3.6 14.4 13 5a2 2 0 0 1 2.8 0l3.6 3.6a2 2 0 0 1 0 2.8L11 20H7.4z'), P('M9 10l5 5')],
  users: [C(9, 8, 4), P('M2 21v-1a6 6 0 0 1 12 0v1'), P('M16 3.2a4 4 0 0 1 0 7.6'), P('M22 21v-1a6 6 0 0 0-4-5.6')],
  user: [C(12, 8, 4), P('M4 21v-1a7 7 0 0 1 14 0v1')],
  layers: [P('M12 2 2 7l10 5 10-5z'), P('M2 17l10 5 10-5'), P('M2 12l10 5 10-5')],
  folder: [P('M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z')],
  inbox: [P('M22 12h-6l-2 3h-4l-2-3H2'), P('M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z')],
  compass: [C(12, 12, 10), P('m16 8-2 6-6 2 2-6z')],
  wrench: [P('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z')],
  phone: [P('M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z')],
  calendar: [R(3, 4, 18, 18, 2), P('M16 2v4M8 2v4M3 10h18')],
  clock: [C(12, 12, 10), P('M12 6v6l4 2')],
  grid: [R(3, 3, 7, 7, 1.5), R(14, 3, 7, 7, 1.5), R(3, 14, 7, 7, 1.5), R(14, 14, 7, 7, 1.5)],
  logout: [P('M15 21h4a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-4'), P('M8 17l-5-5 5-5'), P('M3 12h12')],
  chevronLeft: [P('M15 18l-6-6 6-6')],
  chevronRight: [P('m9 18 6-6-6-6')],
  minus: [P('M5 12h14')],
  chevronDown: [P('m6 9 6 6 6-6')],
  chevronUp: [P('m18 15-6-6-6 6')],
  home: [P('M3 11l9-8 9 8'), P('M5 10v10h14V10'), P('M10 20v-6h4v6')],
  back: [P('M5 12h14'), P('M12 5l7 7-7 7')],
  external: [P('M15 3h6v6'), P('M10 14 21 3'), P('M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6')],
  shield: [P('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z')],
  clipboard: [R(8, 2, 8, 4, 1), P('M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2')],
  trash: [P('M3 6h18'), P('M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'), P('M10 11v6M14 11v6'), P('M9 6V4h6v2')],
  locate: [C(12, 12, 3), C(12, 12, 8), P('M12 2v2M12 20v2M2 12h2M20 12h2')],
  download: [P('M12 3v12'), P('m7 10 5 5 5-5'), P('M5 21h14')],
  share: [P('M12 3v13'), P('m7 8 5-5 5 5'), P('M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7')],
  plusSquare: [R(3, 3, 18, 18, 3), P('M12 8v8M8 12h8')],
  smartphone: [R(6, 2, 12, 20, 2.5), P('M11 18h2')],
  moreVertical: [C(12, 5, 1), C(12, 12, 1), C(12, 19, 1)],
  chat: [P('M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5A8 8 0 1 1 21 12z'), P('M8.5 11h.01M12 11h.01M15.5 11h.01')],
  whatsapp: [P('M3.5 20.5l1.2-4.3A8.6 8.6 0 1 1 8 19.3z'), P('M9.2 7.8c-.6.2-1.1.9-.9 1.9.5 2.6 2.6 4.9 5.2 5.6 1 .3 1.8-.2 2.1-.9l.2-.7-2-1-.9.9a4.6 4.6 0 0 1-2.4-2.4l.9-.9-1-2z')],
  send: [P('M3 11.5 21 3l-8.5 18-2-7.5z'), P('M10.5 13.5 21 3')]
};

/**
 * <Icon name="truck" size={20} /> — decorative by default (aria-hidden).
 * Pass `label` to make it meaningful to screen readers.
 */
export default function Icon({ name, size = 20, strokeWidth = 1.8, className = '', label }) {
  const parts = ICONS[name];
  if (!parts) return null;
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : 'true'}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
    >
      {parts.map((p, i) => {
        if (p.t === 'circle') return <circle key={i} cx={p.cx} cy={p.cy} r={p.r} />;
        if (p.t === 'rect') return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.rx} />;
        return <path key={i} d={p.d} />;
      })}
    </svg>
  );
}

export const ICON_NAMES = Object.keys(ICONS);
