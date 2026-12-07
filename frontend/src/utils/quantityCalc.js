// Rough material estimate for a reinforced-concrete residential building.
// These are the usual Egyptian site rules of thumb. They are for planning and
// budgeting only; the structural drawings are always the reference.

export const SYSTEMS = {
  beams: { label: 'بلاطات وكمرات', concretePerM2: 0.33, steelPerM3: 110 },
  flat: { label: 'فلات سلاب', concretePerM2: 0.3, steelPerM3: 125 }
};

export const WALLS = {
  12: { label: 'نص طوبة ١٢ سم', bricksPerM2: 55, mortarPerM2: 0.025 },
  25: { label: 'طوبة ٢٥ سم', bricksPerM2: 110, mortarPerM2: 0.06 }
};

export const DEFAULT_ASSUMPTIONS = {
  cementPerM3Concrete: 350, // kg per m³ of reinforced concrete (7 bags)
  sandPerM3Concrete: 0.4, // m³
  gravelPerM3Concrete: 0.8, // m³
  cementPerM3Mortar: 300, // kg per m³ of wall mortar
  sandPerM3Mortar: 1, // m³
  wallsPerFloorM2: 1.1, // wall area as a multiple of floor area, after openings
  waste: 5 // % added to steel, cement and bricks
};

export const LIMITS = { area: [10, 20000], floors: [1, 40], wallArea: [0, 100000] };

const clamp = (n, [lo, hi]) => Math.min(hi, Math.max(lo, n));
const num = (v) => {
  const n = Number(String(v ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٬,]/g, '').replace('٫', '.'));
  return Number.isFinite(n) ? n : NaN;
};

export function suggestedWallArea(area, floors, a = DEFAULT_ASSUMPTIONS) {
  return Math.round(num(area) * num(floors) * a.wallsPerFloorM2) || 0;
}

/**
 * input: { area, floors, system, walls (bool), wallArea, wallThickness }
 * returns null when the input is not usable.
 */
export function estimate(input, a = DEFAULT_ASSUMPTIONS) {
  const area = num(input.area);
  const floors = Math.round(num(input.floors));
  if (!(area >= LIMITS.area[0] && area <= LIMITS.area[1])) return null;
  if (!(floors >= LIMITS.floors[0] && floors <= LIMITS.floors[1])) return null;
  const sys = SYSTEMS[input.system] || SYSTEMS.beams;
  const w = 1 + clamp(num(a.waste) || 0, [0, 30]) / 100;

  const concrete = area * floors * sys.concretePerM2;
  let steelT = (concrete * sys.steelPerM3 * w) / 1000;
  let cementT = (concrete * a.cementPerM3Concrete) / 1000;
  let sand = concrete * a.sandPerM3Concrete;
  const gravel = concrete * a.gravelPerM3Concrete;

  let bricks = 0;
  let wallArea = 0;
  if (input.walls) {
    const wall = WALLS[input.wallThickness] || WALLS[12];
    wallArea = clamp(num(input.wallArea) || 0, LIMITS.wallArea);
    bricks = wallArea * wall.bricksPerM2 * w;
    const mortar = wallArea * wall.mortarPerM2;
    cementT += (mortar * a.cementPerM3Mortar) / 1000;
    sand += mortar * a.sandPerM3Mortar;
  }
  cementT *= w;

  const r1 = (n) => Math.round(n * 10) / 10;
  return {
    concrete: Math.round(concrete),
    steelT: r1(steelT),
    cementT: r1(cementT),
    cementBags: Math.ceil((cementT * 1000) / 50),
    sand: Math.ceil(sand),
    gravel: Math.ceil(gravel),
    bricks: Math.ceil(bricks / 100) * 100,
    wallArea: Math.round(wallArea),
    totalArea: Math.round(area * floors)
  };
}

/** Lines in the shape /boq/match expects. */
export function toBoqLines(r) {
  if (!r) return [];
  const lines = [
    { name: 'حديد تسليح', quantity: r.steelT, unit: 'طن', note: 'من حاسبة الكميات: وزّعه على الأقطار حسب الرسومات' },
    { name: 'أسمنت بورتلاندي', quantity: r.cementT, unit: 'طن', note: 'من حاسبة الكميات' },
    { name: 'رمل', quantity: r.sand, unit: 'متر مكعب', note: 'من حاسبة الكميات' },
    { name: 'زلط', quantity: r.gravel, unit: 'متر مكعب', note: 'من حاسبة الكميات' }
  ];
  if (r.bricks > 0) lines.push({ name: 'طوب أحمر', quantity: r.bricks, unit: 'قطعة', note: 'من حاسبة الكميات' });
  return lines.filter((l) => l.quantity > 0);
}

/** Handoff from the public calculator to the BOQ page (survives sign-up). */
export const CALC_HANDOFF_KEY = 'wasla:calc-boq';
export function saveHandoff(lines) {
  try {
    localStorage.setItem(CALC_HANDOFF_KEY, JSON.stringify({ lines, at: Date.now() }));
  } catch {
    /* storage may be blocked */
  }
}
export function hasHandoff() {
  try {
    const raw = JSON.parse(localStorage.getItem(CALC_HANDOFF_KEY) || 'null');
    return Boolean(raw?.lines?.length) && Date.now() - raw.at <= 14 * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}
export function takeHandoff() {
  try {
    const raw = JSON.parse(localStorage.getItem(CALC_HANDOFF_KEY) || 'null');
    localStorage.removeItem(CALC_HANDOFF_KEY);
    if (!raw || !Array.isArray(raw.lines) || !raw.lines.length) return null;
    if (Date.now() - raw.at > 14 * 24 * 3600 * 1000) return null;
    return raw.lines;
  } catch {
    return null;
  }
}

/** Find today's price range for a material from /public/prices. */
export function priceFor(prices, keywords, unit) {
  if (!prices?.categories) return null;
  const items = prices.categories.flatMap((c) => c.items).filter((i) => keywords.some((k) => i.name.includes(k)) && (!unit || i.unit === unit));
  if (!items.length) return null;
  return { min: Math.min(...items.map((i) => i.min)), max: Math.max(...items.map((i) => i.max)) };
}
