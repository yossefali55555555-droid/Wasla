import { Order, User } from '../models/index.js';
import { orderLines } from './orderItems.js';
import { fromPoint, haversineKm } from '../utils/geo.js';
import { roundMoney } from '../utils/money.js';

/**
 * Reports for contractors (spend per project), suppliers (sales per month)
 * and admins (the whole platform). Orders are grouped by the date they were
 * placed, in Cairo time. Money: completed orders count at their final
 * invoice; confirmed ones at their ordered total ("committed").
 */

export const TZ = 'Africa/Cairo';
const MAX_ORDERS = 5000;
const SITE_MATCH_KM = 0.5;

const monthFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' });
const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});

export const monthKey = (date) => monthFmt.format(new Date(date)).slice(0, 7); // YYYY-MM

/** UTC instant of 00:00 Cairo time on a YYYY-MM-DD day (handles daylight saving). */
export function cairoMidnight(day) {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return new Date(guess - (shown - guess));
}

/** Date filter on createdAt from optional YYYY-MM-DD bounds (inclusive, Cairo days). */
export function rangeFilter({ from, to } = {}) {
  const filter = {};
  if (from) filter.$gte = cairoMidnight(from);
  if (to) {
    const [y, m, d] = to.split('-').map(Number);
    const nextDay = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    filter.$lt = cairoMidnight(nextDay);
  }
  return Object.keys(filter).length ? { createdAt: filter } : {};
}

const add = (obj, key, value) => {
  obj[key] = roundMoney((obj[key] || 0) + value);
};

function moneyOf(order) {
  return {
    spent: order.status === 'completed' ? order.finalInvoice || 0 : 0,
    committed: order.status === 'confirmed' ? order.originalTotal || 0 : 0,
    waiting: order.status === 'pending' ? order.originalTotal || 0 : 0,
    shortage: order.status === 'completed' ? order.shortageAmount || 0 : 0
  };
}

const partyName = (u) => (u ? u.company || u.name : '—');
const STATUS_AR = { pending: 'مستني التأكيد', confirmed: 'متأكد', completed: 'اتسلم', rejected: 'مرفوض' };
const statusLabel = (o) => (o.status === 'rejected' && o.cancelledBy === 'contractor' ? 'ملغي' : STATUS_AR[o.status]);

function orderRow(o) {
  const lines = orderLines(o);
  return {
    id: o._id.toString(),
    number: `WS-${o._id.toString().slice(-8).toUpperCase()}`,
    createdAt: o.createdAt,
    deliveredAt: o.deliveredAt || null,
    status: o.status,
    statusLabel: statusLabel(o),
    contractor: partyName(o.contractor),
    supplier: partyName(o.supplier),
    site: o.siteLabel || o.siteName || '',
    items: lines.map((l) => `${l.quantity} ${l.unit} ${l.itemName}`).join('، '),
    originalTotal: o.originalTotal || 0,
    finalInvoice: o.status === 'completed' ? o.finalInvoice || 0 : null,
    shortageAmount: o.shortageAmount || 0
  };
}

function monthly(orders, extra = () => ({})) {
  const map = new Map();
  orders.forEach((o) => {
    const key = monthKey(o.createdAt);
    const row = map.get(key) || { month: key, orders: 0, completed: 0, spent: 0, committed: 0, shortage: 0, rejected: 0, ...extra() };
    const m = moneyOf(o);
    row.orders += 1;
    if (o.status === 'completed') row.completed += 1;
    if (o.status === 'rejected') row.rejected += 1;
    add(row, 'spent', m.spent);
    add(row, 'committed', m.committed);
    add(row, 'shortage', m.shortage);
    map.set(key, row);
  });
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}

function totalsOf(orders) {
  const t = { orders: orders.length, completed: 0, confirmed: 0, pending: 0, rejected: 0, cancelled: 0, spent: 0, committed: 0, waiting: 0, shortage: 0, shortageOrders: 0 };
  orders.forEach((o) => {
    const m = moneyOf(o);
    if (o.status === 'rejected' && o.cancelledBy === 'contractor') t.cancelled += 1;
    else t[o.status] += 1;
    add(t, 'spent', m.spent);
    add(t, 'committed', m.committed);
    add(t, 'waiting', m.waiting);
    add(t, 'shortage', m.shortage);
    if (o.status === 'completed' && o.hasShortage) t.shortageOrders += 1;
  });
  t.averageOrder = t.completed ? roundMoney(t.spent / t.completed) : 0;
  return t;
}

const ORDER_FIELDS =
  'contractor supplier status cancelledBy createdAt deliveredAt confirmedAt originalTotal finalInvoice hasShortage shortageAmount items itemName unit unitPrice quantity offer categoryName deliveryLocation deliveryAddress site siteName';

async function loadOrders(filter, range) {
  return Order.find({ ...filter, ...rangeFilter(range) })
    .select(ORDER_FIELDS)
    .populate('contractor', 'name company')
    .populate('supplier', 'name company rating')
    .sort({ createdAt: -1 })
    .limit(MAX_ORDERS)
    .lean();
}

/** Contractor: spend per project site, per supplier and per month. */
export async function contractorReport(userId, range) {
  const [orders, me] = await Promise.all([loadOrders({ contractor: userId }, range), User.findById(userId).select('sites').lean()]);
  const sites = (me?.sites || []).map((s) => ({ id: s._id.toString(), name: s.name, point: fromPoint(s.location) }));

  // Orders placed before sites were linked: nearest saved site within 0.5 km.
  const siteOf = (o) => {
    if (o.site) {
      const known = sites.find((s) => s.id === o.site.toString());
      return { key: o.site.toString(), name: known?.name || o.siteName || 'موقع اتمسح' };
    }
    const at = fromPoint(o.deliveryLocation);
    if (at && sites.length) {
      let best = null;
      sites.forEach((s) => {
        const km = haversineKm(at, s.point);
        if (km <= SITE_MATCH_KM && (!best || km < best.km)) best = { km, s };
      });
      if (best) return { key: best.s.id, name: best.s.name };
    }
    return { key: 'other', name: 'من غير موقع محفوظ' };
  };

  const bySite = new Map();
  const bySupplier = new Map();
  orders.forEach((o) => {
    const s = siteOf(o);
    o.siteLabel = s.name;
    const m = moneyOf(o);
    const row = bySite.get(s.key) || { siteId: s.key === 'other' ? null : s.key, name: s.name, orders: 0, completed: 0, spent: 0, committed: 0, waiting: 0, shortage: 0, lastOrderAt: null };
    row.orders += 1;
    if (o.status === 'completed') row.completed += 1;
    add(row, 'spent', m.spent);
    add(row, 'committed', m.committed);
    add(row, 'waiting', m.waiting);
    add(row, 'shortage', m.shortage);
    if (!row.lastOrderAt || o.createdAt > row.lastOrderAt) row.lastOrderAt = o.createdAt;
    bySite.set(s.key, row);

    const supKey = o.supplier?._id?.toString() || 'x';
    const sup = bySupplier.get(supKey) || { name: partyName(o.supplier), orders: 0, spent: 0, shortage: 0 };
    sup.orders += 1;
    add(sup, 'spent', m.spent);
    add(sup, 'shortage', m.shortage);
    bySupplier.set(supKey, sup);
  });

  return {
    totals: totalsOf(orders),
    bySite: [...bySite.values()].sort((a, b) => b.spent + b.committed - (a.spent + a.committed)),
    bySupplier: [...bySupplier.values()].sort((a, b) => b.spent - a.spent),
    byMonth: monthly(orders),
    orders: orders.map(orderRow),
    truncated: orders.length >= MAX_ORDERS
  };
}

/** Supplier: sales per month, per product and per contractor. */
export async function supplierReport(userId, range) {
  const orders = await loadOrders({ supplier: userId }, range);
  const byProduct = new Map();
  const byContractor = new Map();
  orders.forEach((o) => {
    const m = moneyOf(o);
    const cKey = o.contractor?._id?.toString() || 'x';
    const c = byContractor.get(cKey) || { name: partyName(o.contractor), orders: 0, completed: 0, sales: 0 };
    c.orders += 1;
    if (o.status === 'completed') c.completed += 1;
    add(c, 'sales', m.spent);
    byContractor.set(cKey, c);
    if (o.status !== 'completed') return;
    orderLines(o).forEach((l) => {
      const key = `${l.itemName}|${l.unit}`;
      const p = byProduct.get(key) || { itemName: l.itemName, unit: l.unit, orders: 0, quantity: 0, sales: 0, shortageQuantity: 0 };
      p.orders += 1;
      p.quantity = Math.round((p.quantity + (l.deliveredQuantity ?? 0)) * 1000) / 1000;
      p.shortageQuantity = Math.round((p.shortageQuantity + (l.shortageQuantity || 0)) * 1000) / 1000;
      add(p, 'sales', l.finalLine ?? 0);
      byProduct.set(key, p);
    });
  });
  const totals = totalsOf(orders);
  const decided = totals.confirmed + totals.completed + totals.rejected;
  totals.acceptanceRate = decided ? Math.round(((totals.confirmed + totals.completed) / decided) * 1000) / 1000 : null;
  return {
    totals,
    byMonth: monthly(orders),
    byProduct: [...byProduct.values()].sort((a, b) => b.sales - a.sales),
    byContractor: [...byContractor.values()].sort((a, b) => b.sales - a.sales),
    orders: orders.map(orderRow),
    truncated: orders.length >= MAX_ORDERS
  };
}

/** Admin: the whole platform. */
export async function adminReport(range) {
  const userFilter = rangeFilter(range);
  const [orders, newUsers] = await Promise.all([
    loadOrders({}, range),
    User.find({ role: { $in: ['contractor', 'supplier'] }, ...userFilter }).select('role createdAt').lean()
  ]);

  const byMonth = monthly(orders, () => ({ newContractors: 0, newSuppliers: 0 }));
  const monthIndex = new Map(byMonth.map((r) => [r.month, r]));
  newUsers.forEach((u) => {
    const key = monthKey(u.createdAt);
    let row = monthIndex.get(key);
    if (!row) {
      row = { month: key, orders: 0, completed: 0, spent: 0, committed: 0, shortage: 0, rejected: 0, newContractors: 0, newSuppliers: 0 };
      monthIndex.set(key, row);
      byMonth.push(row);
    }
    if (u.role === 'contractor') row.newContractors += 1;
    else row.newSuppliers += 1;
  });
  byMonth.sort((a, b) => a.month.localeCompare(b.month));

  const bySupplier = new Map();
  const byCategory = new Map();
  const activeContractors = new Set();
  orders.forEach((o) => {
    const m = moneyOf(o);
    if (o.contractor?._id) activeContractors.add(o.contractor._id.toString());
    const key = o.supplier?._id?.toString() || 'x';
    const s = bySupplier.get(key) || { name: partyName(o.supplier), orders: 0, completed: 0, rejected: 0, sales: 0, shortage: 0, rating: o.supplier?.rating?.score ?? null };
    s.orders += 1;
    if (o.status === 'completed') s.completed += 1;
    if (o.status === 'rejected' && o.cancelledBy !== 'contractor') s.rejected += 1;
    add(s, 'sales', m.spent);
    add(s, 'shortage', m.shortage);
    bySupplier.set(key, s);
    if (o.status !== 'completed') return;
    orderLines(o).forEach((l) => {
      const cat = l.categoryName || 'غير محدد';
      const c = byCategory.get(cat) || { name: cat, lines: 0, sales: 0 };
      c.lines += 1;
      add(c, 'sales', l.finalLine ?? 0);
      byCategory.set(cat, c);
    });
  });

  const totals = totalsOf(orders);
  totals.activeContractors = activeContractors.size;
  totals.activeSuppliers = [...bySupplier.keys()].filter((k) => k !== 'x').length;
  totals.newContractors = newUsers.filter((u) => u.role === 'contractor').length;
  totals.newSuppliers = newUsers.filter((u) => u.role === 'supplier').length;
  totals.shortageRate = totals.completed ? Math.round((totals.shortageOrders / totals.completed) * 1000) / 1000 : null;

  return {
    totals,
    byMonth,
    bySupplier: [...bySupplier.values()].sort((a, b) => b.sales - a.sales),
    byCategory: [...byCategory.values()].sort((a, b) => b.sales - a.sales),
    orders: orders.map(orderRow),
    truncated: orders.length >= MAX_ORDERS
  };
}
