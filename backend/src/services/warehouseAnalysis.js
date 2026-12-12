import { Offer, Order, MasterItem, Category } from '../models/index.js';
import { computeRating } from './supplierRating.js';

const DAY = 24 * 60 * 60 * 1000;
const DEMAND_DAYS = 90;
const MISSING_LIMIT = 300;
const round1 = (n) => Math.round(n * 10) / 10;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

/** Every item line of an order (new multi-item orders and old single-item ones). */
function linesOf(order) {
  if (order.items?.length) return order.items;
  if (!order.itemName) return [];
  return [
    {
      masterItemId: order.masterItemId,
      itemName: order.itemName,
      unit: order.unit,
      classType: order.classType,
      quantity: order.quantity,
      lineTotal: (order.unitPrice || 0) * (order.quantity || 0),
      deliveredQuantity: order.deliveredQuantity,
      shortageQuantity: 0,
      shortageAmount: 0
    }
  ];
}

/** Orders per product across the whole market in the last 90 days (how much contractors ask for it). */
async function marketDemand(since) {
  const orders = await Order.find({ createdAt: { $gte: since } })
    .select('items masterItemId itemName quantity unitPrice')
    .limit(20000)
    .lean();
  const demand = new Map();
  for (const o of orders) {
    for (const line of linesOf(o)) {
      if (!line.masterItemId) continue;
      const k = String(line.masterItemId);
      demand.set(k, (demand.get(k) || 0) + 1);
    }
  }
  return demand;
}

/**
 * Full analysis of each of a supplier's warehouses: offers, catalog coverage,
 * products it doesn't carry (ranked by market demand), prices against the
 * market, orders, delivery performance and shortages.
 */
export async function analyzeWarehouses(supplier) {
  const warehouses = supplier.warehouses || [];
  const firstId = warehouses[0] ? String(warehouses[0]._id) : null;
  const whOf = (id) => (id && warehouses.some((w) => String(w._id) === String(id)) ? String(id) : firstId);
  const since = new Date(Date.now() - DEMAND_DAYS * DAY);

  const [offers, items, categories, orders, demand, market] = await Promise.all([
    Offer.find({ supplier: supplier._id }).lean(),
    MasterItem.find().select('name category defaultUnit').lean(),
    Category.find().select('name').lean(),
    Order.find({ supplier: supplier._id }).sort({ createdAt: -1 }).limit(5000).lean(),
    marketDemand(since),
    Offer.find({ supplier: { $ne: supplier._id }, status: 'approved', active: true }).select('masterItem classType price supplier').lean()
  ]);

  const catName = new Map(categories.map((c) => [String(c._id), c.name]));
  const itemById = new Map(items.map((i) => [String(i._id), i]));

  // Cheapest live competitor price per product+class, and how many suppliers carry each product.
  const marketMin = new Map();
  const marketSuppliers = new Map();
  for (const o of market) {
    const k = `${o.masterItem}:${o.classType}`;
    if (!marketMin.has(k) || o.price < marketMin.get(k)) marketMin.set(k, o.price);
    const ik = String(o.masterItem);
    if (!marketSuppliers.has(ik)) marketSuppliers.set(ik, new Set());
    marketSuppliers.get(ik).add(String(o.supplier));
  }

  // Which warehouses carry each product (any offer that isn't rejected).
  const carriedIn = new Map();
  for (const o of offers) {
    if (o.status === 'rejected') continue;
    const ik = String(o.masterItem);
    if (!carriedIn.has(ik)) carriedIn.set(ik, new Set());
    carriedIn.get(ik).add(whOf(o.warehouse));
  }
  const whName = new Map(warehouses.map((w) => [String(w._id), w.name]));

  const result = warehouses.map((w) => {
    const id = String(w._id);
    const mine = offers.filter((o) => whOf(o.warehouse) === id);
    const live = mine.filter((o) => o.status === 'approved' && o.active);
    const paused = mine.filter((o) => o.status === 'approved' && !o.active);
    const pending = mine.filter((o) => o.status === 'pending');
    const rejected = mine.filter((o) => o.status === 'rejected');
    const withPendingPrice = mine.filter((o) => o.pendingPrice != null);
    const carried = new Set(mine.filter((o) => o.status !== 'rejected').map((o) => String(o.masterItem)));
    const liveItems = new Set(live.map((o) => String(o.masterItem)));

    // Warehouse stock per offer.
    const stockRows = mine
      .filter((o) => o.status !== 'rejected')
      .map((o) => {
        const set = o.stock !== null && o.stock !== undefined;
        const available = set ? Math.max(0, Math.round((o.stock - (o.reserved || 0)) * 1000) / 1000) : null;
        const ratio = set && o.stockIn > 0 ? available / o.stockIn : null;
        const state = !set ? 'none' : available <= 0 ? 'out' : ratio !== null && ratio <= 0.15 ? 'low' : 'ok';
        return {
          id: String(o._id),
          name: itemById.get(String(o.masterItem))?.name || 'منتج',
          classType: o.classType,
          unit: o.unit,
          status: o.status,
          active: o.active,
          stock: set ? o.stock : null,
          reserved: o.reserved || 0,
          available,
          stockIn: o.stockIn || 0,
          percentLeft: ratio === null ? null : Math.round(ratio * 100),
          state
        };
      });
    const order = { none: 0, out: 1, low: 2, ok: 3 };
    stockRows.sort((a, b) => order[a.state] - order[b.state] || (a.percentLeft ?? 999) - (b.percentLeft ?? 999) || a.name.localeCompare(b.name, 'ar'));
    const stockCount = (s) => stockRows.filter((r) => r.state === s).length;

    const offerView = (o) => ({
      id: String(o._id),
      name: itemById.get(String(o.masterItem))?.name || 'منتج',
      classType: o.classType,
      price: o.price,
      unit: o.unit
    });

    // Coverage per category.
    const byCat = new Map();
    for (const item of items) {
      const c = String(item.category);
      if (!byCat.has(c)) byCat.set(c, { categoryId: c, name: catName.get(c) || 'قسم', total: 0, carried: 0, live: 0, missing: 0 });
      const row = byCat.get(c);
      row.total += 1;
      if (carried.has(String(item._id))) row.carried += 1;
      else row.missing += 1;
      if (liveItems.has(String(item._id))) row.live += 1;
    }
    const coverage = [...byCat.values()]
      .map((r) => ({ ...r, percent: pct(r.carried, r.total) }))
      .sort((a, b) => a.percent - b.percent || b.missing - a.missing);

    // Products this warehouse doesn't carry, most wanted first.
    const missingAll = items
      .filter((item) => !carried.has(String(item._id)))
      .map((item) => {
        const ik = String(item._id);
        const others = [...(carriedIn.get(ik) || [])].filter((x) => x !== id).map((x) => whName.get(x));
        return {
          masterItemId: ik,
          categoryId: String(item.category),
          name: item.name,
          category: catName.get(String(item.category)) || '',
          unit: item.defaultUnit,
          demand: demand.get(ik) || 0,
          marketSuppliers: marketSuppliers.get(ik)?.size || 0,
          inOtherWarehouses: others
        };
      })
      .sort((a, b) => b.demand - a.demand || b.marketSuppliers - a.marketSuppliers || a.name.localeCompare(b.name, 'ar'));

    // Prices against the cheapest live competitor for the same product and class.
    let cheaper = 0;
    let equal = 0;
    let higher = 0;
    const higherList = [];
    for (const o of live) {
      const m = marketMin.get(`${o.masterItem}:${o.classType}`);
      if (m == null) continue;
      if (o.price < m) cheaper += 1;
      else if (o.price === m) equal += 1;
      else {
        higher += 1;
        higherList.push({ ...offerView(o), marketMin: m, diffPercent: round1(((o.price - m) / m) * 100) });
      }
    }
    higherList.sort((a, b) => b.diffPercent - a.diffPercent);
    const noCompetitor = live.length - cheaper - equal - higher;

    // Orders that left from this warehouse.
    const whOrders = orders.filter((o) => whOf(o.pickup?.warehouse) === id);
    const recent = whOrders.filter((o) => new Date(o.createdAt) >= since);
    const statusCount = (list) =>
      list.reduce((acc, o) => ({ ...acc, [o.status]: (acc[o.status] || 0) + 1 }), { pending: 0, confirmed: 0, completed: 0, rejected: 0 });
    const salesOf = (list) => list.filter((o) => o.status === 'completed').reduce((s, o) => s + (o.finalInvoice ?? o.originalTotal ?? 0), 0);
    const rating = computeRating(whOrders);

    const productSales = new Map();
    const shortages = new Map();
    for (const o of whOrders) {
      for (const line of linesOf(o)) {
        const k = `${line.itemName}|${line.classType || ''}`;
        if (o.status === 'completed') {
          const p = productSales.get(k) || { name: line.itemName, classType: line.classType, unit: line.unit, orders: 0, quantity: 0, sales: 0 };
          p.orders += 1;
          p.quantity += line.deliveredQuantity ?? line.quantity ?? 0;
          p.sales += line.finalLine ?? line.lineTotal ?? 0;
          productSales.set(k, p);
        }
        if (line.shortageQuantity > 0) {
          const s = shortages.get(k) || { name: line.itemName, classType: line.classType, unit: line.unit, times: 0, quantity: 0, amount: 0 };
          s.times += 1;
          s.quantity += line.shortageQuantity;
          s.amount += line.shortageAmount || 0;
          shortages.set(k, s);
        }
      }
    }
    const distances = whOrders.map((o) => o.transport?.distanceKm).filter((d) => typeof d === 'number' && d > 0);
    const waiting = whOrders.filter((o) => o.status === 'pending');
    const oldestWaitingHours = waiting.length
      ? round1((Date.now() - Math.min(...waiting.map((o) => new Date(o.createdAt).getTime()))) / 3600000)
      : null;

    // What's missing or needs attention, most important first.
    const alerts = [];
    const push = (level, text, action) => alerts.push({ level, text, action });
    if (!w.location?.coordinates?.length) push('danger', 'المخزن ده مالوش مكان على الخريطة، فالنقل مش هيتحسب صح.', 'warehouse');
    if (!w.address) push('warning', 'اكتب عنوان المخزن بالتفصيل عشان السواق يوصل بسهولة.', 'warehouse');
    if (!live.length) push('danger', 'مفيش ولا عرض شغال من المخزن ده، فالمقاولين مش شايفينه.', 'offers');
    if (stockCount('none')) push('danger', `${stockCount('none').toLocaleString('ar-EG')} عرض مالوش رصيد، فمش ظاهر للمقاولين لحد ما تكتب الرصيد.`, 'stock');
    if (stockCount('out')) push('danger', `${stockCount('out').toLocaleString('ar-EG')} منتج نفد من المخزن ومينفعش يتطلب.`, 'stock');
    if (stockCount('low')) push('warning', `${stockCount('low').toLocaleString('ar-EG')} منتج فاضل منه ١٥٪ أو أقل من اللي دخل.`, 'stock');
    const hotMissing = missingAll.filter((m) => m.demand > 0);
    if (hotMissing.length)
      push('warning', `فيه ${hotMissing.length.toLocaleString('ar-EG')} منتج المقاولين طلبوه آخر ${DEMAND_DAYS.toLocaleString('ar-EG')} يوم ومش عندك في المخزن ده.`, 'missing');
    if (paused.length) push('info', `${paused.length.toLocaleString('ar-EG')} عرض موقوف. شغّلهم لو البضاعة رجعت.`, 'paused');
    if (pending.length) push('info', `${pending.length.toLocaleString('ar-EG')} عرض مستني موافقة الإدارة.`, 'pending');
    if (higher) push('warning', `${higher.toLocaleString('ar-EG')} عرض سعره أغلى من أرخص مورد تاني لنفس المنتج والفئة.`, 'prices');
    if (shortages.size) push('warning', `حصل عجز في التسليم في ${shortages.size.toLocaleString('ar-EG')} منتج من المخزن ده.`, 'shortages');
    if (waiting.length) push('warning', `${waiting.length.toLocaleString('ar-EG')} طلب مستني ردّك من المخزن ده.`, 'orders');
    if (rating.onTimeRate != null && rating.onTimeRate < 0.8) push('warning', `التسليم في المعاد ${Math.round(rating.onTimeRate * 100)}% بس.`, null);
    const noBrand = live.filter((o) => !o.brand).length;
    if (noBrand) push('info', `${noBrand.toLocaleString('ar-EG')} عرض من غير ماركة. الماركة بتساعد المقاول يختار.`, 'offers');

    const coveragePercent = pct(carried.size, items.length);
    // Simple 0–100 health score: coverage, offers that are live, prices, delivery.
    const parts = [
      [0.35, coveragePercent == null ? null : coveragePercent / 100],
      [0.2, mine.length ? live.length / mine.length : 0],
      [0.2, cheaper + equal + higher ? (cheaper + equal) / (cheaper + equal + higher) : null],
      [0.15, rating.onTimeRate],
      [0.1, rating.fulfillmentRate]
    ].filter(([, v]) => v != null);
    const weight = parts.reduce((s, [wt]) => s + wt, 0);
    const health = weight ? Math.round((parts.reduce((s, [wt, v]) => s + wt * v, 0) / weight) * 100) : null;

    return {
      id,
      name: w.name,
      address: w.address || '',
      hasLocation: Boolean(w.location?.coordinates?.length),
      health,
      alerts,
      offers: {
        total: mine.length,
        live: live.length,
        paused: paused.length,
        pending: pending.length,
        rejected: rejected.length,
        pendingPrice: withPendingPrice.length,
        noBrand,
        noDescription: live.filter((o) => !o.description).length,
        pausedList: paused.map(offerView),
        pendingList: pending.map(offerView)
      },
      coverage: {
        catalogItems: items.length,
        carried: carried.size,
        live: liveItems.size,
        percent: coveragePercent,
        categories: coverage
      },
      stock: {
        rows: stockRows,
        none: stockCount('none'),
        out: stockCount('out'),
        low: stockCount('low'),
        ok: stockCount('ok'),
        reservedLines: stockRows.filter((r) => r.reserved > 0).length
      },
      missing: { total: missingAll.length, wanted: hotMissing.length, items: missingAll.slice(0, MISSING_LIMIT) },
      prices: { cheaper, equal, higher, noCompetitor, higherList: higherList.slice(0, 30) },
      orders: {
        all: statusCount(whOrders),
        recent: statusCount(recent),
        total: whOrders.length,
        recentTotal: recent.length,
        sales: salesOf(whOrders),
        recentSales: salesOf(recent),
        averageDistanceKm: distances.length ? round1(distances.reduce((s, d) => s + d, 0) / distances.length) : null,
        oldestWaitingHours,
        onTimeRate: rating.onTimeRate,
        fulfillmentRate: rating.fulfillmentRate,
        acceptanceRate: rating.acceptanceRate,
        fullDeliveryRate: rating.fullDeliveryRate,
        medianResponseHours: rating.medianResponseHours,
        topProducts: [...productSales.values()].sort((a, b) => b.sales - a.sales).slice(0, 10)
      },
      shortages: [...shortages.values()].sort((a, b) => b.amount - a.amount).slice(0, 20)
    };
  });

  return { demandDays: DEMAND_DAYS, warehouses: result };
}
