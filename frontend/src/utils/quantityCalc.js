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

/** What the calculator hands to the BOQ: one line per material, in its base unit. */
export function toBoqLines(r) {
  if (!r) return [];
  const lines = [
    { kind: 'steel', name: 'حديد تسليح', quantity: r.steelT, unit: 'طن', note: 'من حاسبة الكميات: وزّعه على الأقطار حسب الرسومات' },
    { kind: 'cement', name: 'أسمنت', quantity: r.cementT, unit: 'طن', note: 'من حاسبة الكميات' },
    { kind: 'sand', name: 'رمل', quantity: r.sand, unit: 'متر مكعب', note: 'من حاسبة الكميات' },
    { kind: 'gravel', name: 'زلط', quantity: r.gravel, unit: 'متر مكعب', note: 'من حاسبة الكميات' }
  ];
  if (r.bricks > 0) lines.push({ kind: 'bricks', name: 'طوب أحمر', quantity: r.bricks, unit: 'قطعة', note: 'من حاسبة الكميات' });
  return lines.filter((l) => l.quantity > 0);
}

// ---- Matching calculator lines to the real catalog ----

const norm = (t) =>
  String(t || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/³/g, '3')
    .toLowerCase()
    .trim();
const tokens = (t) => norm(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const BAG_KG = 50;
// For each material: words that identify it, words that rule an item out, words
// that make an item a better fit, and how to turn the base quantity into a unit.
const KINDS = {
  steel: {
    any: ['حديد'],
    not: ['شبك', 'مشكل', 'كانات', 'سلك', 'مسامير', 'زوايا', 'علب', 'مواسير', 'زراجين', 'قمط', 'جكات'],
    prefer: ['تسليح', '12'],
    units: { طن: 1, كجم: 1000, كيلو: 1000, كيلوجرام: 1000 }
  },
  cement: {
    any: ['اسمنت'],
    not: ['ابيض', 'لاصق', 'طوب', 'بلوك', 'سيراميك'],
    prefer: ['بورتلاندي', 'رمادي'],
    units: { طن: 1, شكاره: 1000 / BAG_KG, شيكاره: 1000 / BAG_KG, كيس: 1000 / BAG_KG, قطعه: 1000 / BAG_KG, كجم: 1000 },
    bagUnits: ['قطعه']
  },
  sand: { any: ['رمل'], not: ['ورق'], prefer: [], units: { 'متر مكعب': 1, م3: 1, متر3: 1 } },
  gravel: { any: ['زلط', 'سن'], not: [], prefer: ['زلط'], units: { 'متر مكعب': 1, م3: 1, متر3: 1 } },
  bricks: {
    any: ['طوب'],
    not: ['اسمنتي', 'فلين', 'حراري', 'بلوك', 'خفيف', 'انترلوك'],
    prefer: ['احمر', 'مصمت'],
    units: { قطعه: 1, طوبه: 1, 'الف طوبه': 0.001, الف: 0.001 }
  }
};

const factorFor = (kind, unit) => {
  const u = norm(unit).replace(/\s+/g, ' ');
  const table = KINDS[kind].units;
  const hit = Object.keys(table).find((k) => norm(k) === u);
  return hit ? table[hit] : null;
};

/** Handoffs saved by an older version have names only. */
export function inferKind(name) {
  const tk = tokens(name);
  if (tk.includes('حديد')) return 'steel';
  if (tk.includes('اسمنت')) return 'cement';
  if (tk.includes('رمل')) return 'sand';
  if (tk.includes('زلط')) return 'gravel';
  if (tk.includes('طوب')) return 'bricks';
  return null;
}

/**
 * Turn calculator lines into reviewed BOQ lines using the catalog directly
 * (no fuzzy guessing), converting quantities to each product's own unit.
 */
export function linesFromCalc(calcLines, catalog) {
  return calcLines.map((l, index) => {
    const spec = KINDS[l.kind];
    const base = { index, text: l.name, quantity: l.quantity, unit: l.unit, note: l.note || '', alternatives: [] };
    if (!spec) return { ...base, confidence: 'none', match: null, chosen: '' };
    const candidates = catalog
      .map((item) => {
        const tk = tokens(item.name);
        if (!spec.any.some((w) => tk.includes(norm(w)))) return null;
        if (spec.not.some((w) => tk.includes(norm(w)))) return null;
        const factor = factorFor(l.kind, item.defaultUnit);
        const score = (factor ? 10 : 0) + (factor === 1 ? 5 : 0) + spec.prefer.filter((w) => tk.includes(norm(w))).length;
        return { item, factor, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score);
    if (!candidates.length) return { ...base, confidence: 'none', match: null, chosen: '' };

    const toMatch = ({ item }) => ({ id: item.id, name: item.name, unit: item.defaultUnit, categoryName: item.categoryName });
    const best = candidates[0];
    const alternatives = candidates.slice(1).map(toMatch);
    if (!best.factor) {
      // The product is sold in a unit we can't convert to: keep our unit so the warning shows.
      return { ...base, confidence: 'medium', match: toMatch(best), alternatives, chosen: best.item.id };
    }
    const quantity = Math.max(0.001, Math.round(l.quantity * best.factor * 1000) / 1000);
    const asBag = l.kind === 'cement' && best.factor === 1000 / BAG_KG;
    const qty = asBag ? Math.ceil(quantity) : l.kind === 'bricks' && best.factor === 1 ? Math.ceil(quantity) : quantity;
    const note = asBag && (spec.bagUnits || []).includes(norm(best.item.defaultUnit)) ? `${base.note}: القطعة محسوبة شكارة ${BAG_KG} كجم` : base.note;
    return {
      ...base,
      quantity: qty,
      unit: best.item.defaultUnit,
      note,
      confidence: 'calc',
      match: toMatch(best),
      alternatives,
      chosen: best.item.id
    };
  });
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
export function peekHandoff() {
  try {
    const raw = JSON.parse(localStorage.getItem(CALC_HANDOFF_KEY) || 'null');
    if (!raw?.lines?.length || Date.now() - raw.at > 14 * 24 * 3600 * 1000) return null;
    return raw;
  } catch {
    return null;
  }
}
export function clearHandoff() {
  try {
    localStorage.removeItem(CALC_HANDOFF_KEY);
  } catch {
    /* ignore */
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

/** Ready-made jobs people ask about most; each one is just calculator inputs. */
export const PACKAGES = [
  { id: 'roof100', name: 'باقة سقف', desc: 'سقف ١٠٠ م² بلاطات وكمرات، من غير مباني', input: { area: '100', floors: '1', system: 'beams', walls: false, wallThickness: '12' } },
  { id: 'floor150', name: 'باقة دور كامل', desc: 'دور ١٥٠ م²: خرسانة ومباني طوب ١٢ سم', input: { area: '150', floors: '1', system: 'beams', walls: true, wallThickness: '12' } },
  { id: 'villa', name: 'باقة بيت دورين', desc: 'دورين × ٢٠٠ م² بالمباني', input: { area: '200', floors: '2', system: 'beams', walls: true, wallThickness: '12' } },
  { id: 'building', name: 'باقة عمارة', desc: '٥ أدوار × ٢٠٠ م² بالمباني', input: { area: '200', floors: '5', system: 'beams', walls: true, wallThickness: '12' } }
];

/** Estimate for a package (wall area suggested from the floor area). */
export function packageEstimate(pkg) {
  return estimate({ ...pkg.input, wallArea: String(suggestedWallArea(pkg.input.area, pkg.input.floors)) });
}

/** Steel + cement cost range at today's public prices, or null without prices. */
export function costRange(prices, result) {
  if (!result) return null;
  const steel = priceFor(prices, ['حديد تسليح'], 'طن');
  const cement = priceFor(prices, ['أسمنت', 'اسمنت'], 'طن');
  const parts = [
    [steel, result.steelT],
    [cement, result.cementT]
  ].filter(([p]) => p);
  if (!parts.length) return null;
  return {
    min: parts.reduce((s, [p, q]) => s + p.min * q, 0),
    max: parts.reduce((s, [p, q]) => s + p.max * q, 0),
    what: parts.length === 2 ? 'الحديد والأسمنت' : steel ? 'الحديد' : 'الأسمنت'
  };
}
