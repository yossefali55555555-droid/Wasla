import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { offerService } from '../../services/offers.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import { Figures, ReportTable } from '../../components/reports/ReportKit.jsx';
import SitesCard from '../../components/common/SitesCard.jsx';
import Money from '../../components/common/Money.jsx';
import StockModal, { StockPill } from '../../components/offers/StockModal.jsx';
import { formatDateTime } from '../../utils/format.js';
import { formatQty } from '../../utils/format.js';

const n = (v) => formatQty(v ?? 0);
const percent = (v) => (v === null || v === undefined ? '—' : `${n(Math.round(v * 100))}٪`);
const ACTION_TARGET = {
  missing: 'wh-missing',
  stock: 'wh-stock',
  prices: 'wh-prices',
  shortages: 'wh-shortages',
  paused: 'wh-waiting',
  pending: 'wh-waiting',
  warehouse: 'warehouses',
  orders: null,
  offers: null
};

function healthTone(h) {
  if (h === null || h === undefined) return '';
  if (h >= 75) return 'good';
  if (h >= 50) return 'mid';
  return 'low';
}

/** Supplier: manage warehouses, and a full analysis of each one (what's missing, offers, orders). */
export default function SupplierWarehouses() {
  useDocumentTitle('مخازني');
  const { user } = useAuth();
  const analysis = useAsync(() => offerService.warehousesAnalysis(), [JSON.stringify(user.warehouses || [])]);
  const list = analysis.data?.warehouses || [];
  const [selected, setSelected] = useUrlParam('w', '');
  const current = list.find((w) => w.id === selected) || list[0];

  return (
    <div className="container">
      <div className="page-header">
        <h1>مخازني</h1>
        <p>مخازنك، وتحليل كامل لكل مخزن: العروض اللي فيه، المنتجات الناقصة منه، أسعاره قدام السوق، وأداء الطلبات اللي طلعت منه.</p>
      </div>

      <div className="stack">
        <SitesCard kind="warehouse" />

        {analysis.loading && !analysis.data ? <Loading /> : null}
        {analysis.error ? <ErrorState error={analysis.error} onRetry={analysis.reload} /> : null}

        {list.length > 1 ? <Comparison list={list} onPick={setSelected} /> : null}

        {list.length ? (
          <section className="card" data-testid="warehouse-analysis">
            {list.length > 1 ? (
              <div className="tabs" role="tablist">
                {list.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    role="tab"
                    aria-selected={w.id === current.id}
                    className={w.id === current.id ? 'active' : ''}
                    onClick={() => setSelected(w.id)}
                  >
                    {w.name}
                  </button>
                ))}
              </div>
            ) : null}
            <WarehouseAnalysis w={current} days={analysis.data.demandDays} onChanged={analysis.reload} />
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Comparison({ list, onPick }) {
  return (
    <section className="card">
      <h2>مقارنة المخازن</h2>
      <ReportTable
        testId="warehouses-compare"
        rowLink={null}
        columns={[
          { header: 'المخزن', key: 'name', value: (r) => <button type="button" className="link-btn" onClick={() => onPick(r.id)}>{r.name}</button> },
          { header: 'التقييم من ١٠٠', value: (r) => (r.health == null ? '—' : n(r.health)) },
          { header: 'عروض شغالة', type: 'int', value: (r) => r.offers.live },
          { header: 'تغطية الكتالوج', value: (r) => (r.coverage.percent == null ? '—' : `${n(r.coverage.percent)}٪`) },
          { header: 'ناقص ومطلوب', type: 'int', value: (r) => r.missing.wanted },
          { header: 'طلبات آخر ٩٠ يوم', type: 'int', value: (r) => r.orders.recentTotal },
          { header: 'مبيعات آخر ٩٠ يوم', type: 'money', value: (r) => r.orders.recentSales },
          { header: 'في المعاد', type: 'percent', value: (r) => r.orders.onTimeRate }
        ]}
        rows={list}
      />
    </section>
  );
}

function jump(id) {
  if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function WarehouseAnalysis({ w, days, onChanged }) {
  const tone = healthTone(w.health);
  return (
    <div className="stack" data-testid={`wh-${w.id}`}>
      <div className="wh-head">
        <div>
          <h2 className="mb-0">{w.name}</h2>
          <p className="muted small mb-0">{w.address || 'من غير عنوان مكتوب'}</p>
        </div>
        {w.health !== null ? (
          <div className={`wh-health ${tone}`} title="تقييم المخزن من ١٠٠: التغطية، العروض الشغالة، الأسعار، والتسليم">
            <strong>{n(w.health)}</strong>
            <span>من ١٠٠</span>
          </div>
        ) : null}
      </div>

      <Figures
        items={[
          { label: 'عروض شغالة', value: w.offers.live, tone: 'main', hint: `من ${n(w.offers.total)} عرض في المخزن` },
          { label: 'نفد أو قرب يخلص', value: w.stock.out + w.stock.low, tone: w.stock.out ? 'warn' : '', hint: `${n(w.stock.out)} نفد، ${n(w.stock.low)} قرب يخلص` },
          { label: 'تغطية الكتالوج (٪)', value: w.coverage.percent ?? 0, hint: `${n(w.coverage.carried)} منتج من ${n(w.coverage.catalogItems)}` },
          { label: 'منتجات ناقصة', value: w.missing.total, tone: w.missing.wanted ? 'warn' : '', hint: `${n(w.missing.wanted)} منها اتطلب آخر ${n(days)} يوم` },
          { label: `طلبات آخر ${n(days)} يوم`, value: w.orders.recentTotal, hint: `${n(w.orders.total)} طلب من الأول` },
          { label: `مبيعات آخر ${n(days)} يوم`, value: w.orders.recentSales, money: true }
        ]}
      />

      <Alerts alerts={w.alerts} />
      <Stock w={w} onChanged={onChanged} />
      <Moves warehouseId={w.id} />
      <Missing w={w} days={days} />
      <Prices w={w} />
      <Orders w={w} days={days} />
      <Shortages w={w} />
      <Waiting w={w} />
    </div>
  );
}

function Alerts({ alerts }) {
  const more = useMore(alerts, 3);
  return (
    <div>
      <h3>الناقص والمحتاج انتباه</h3>
      {alerts.length ? (
        <div className="stack-sm">
          {more.shown.map((a) => (
            <div key={a.text} className={`alert alert-${a.level}`}>
              <span className="wh-alert-text">{a.text}</span>
              {ACTION_TARGET[a.action] ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => jump(ACTION_TARGET[a.action])}>
                  شوف
                </button>
              ) : a.action === 'orders' ? (
                <Link className="btn btn-ghost btn-sm" to="/supplier/orders?status=pending">
                  الطلبات
                </Link>
              ) : a.action === 'offers' ? (
                <Link className="btn btn-ghost btn-sm" to="/supplier/offers">
                  عروضي
                </Link>
              ) : null}
            </div>
          ))}
          {more.button}
        </div>
      ) : (
        <div className="alert alert-success">المخزن ده مفيهوش حاجة ناقصة دلوقتي.</div>
      )}
    </div>
  );
}

function Missing({ w, days }) {
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const cats = w.coverage.categories.filter((c) => c.missing > 0).sort((a, b) => b.missing - a.missing);
  const browsing = Boolean(category || query.trim());
  const rows = browsing
    ? w.missing.items.filter((it) => (!category || it.categoryId === category) && (!query.trim() || it.name.includes(query.trim())))
    : w.missing.items.filter((it) => it.demand > 0);
  const more = useMore(rows, 5, `${category}|${query}`);

  return (
    <div id="wh-missing" className="scroll-target">
      <h3>المنتجات الناقصة من المخزن</h3>
      {w.missing.total ? (
        <p className="small">
          ناقص <strong>{n(w.missing.total)}</strong> منتج من {n(w.coverage.catalogItems)} في الكتالوج،{' '}
          {w.missing.wanted ? (
            <>
              منهم <strong className="text-warning">{n(w.missing.wanted)}</strong> المقاولين طلبوهم آخر {n(days)} يوم.
            </>
          ) : (
            `ومحدش طلب أي واحد منهم آخر ${n(days)} يوم.`
          )}
        </p>
      ) : (
        <p className="small">المخزن ده فيه كل منتجات الكتالوج.</p>
      )}
      {cats.length ? (
        <div className="wh-chips" role="group" aria-label="الناقص حسب القسم">
          {cats.map((c) => (
            <button
              key={c.categoryId}
              type="button"
              className={`wh-chip${category === c.categoryId ? ' active' : ''}`}
              onClick={() => setCategory(category === c.categoryId ? '' : c.categoryId)}
              title={`معروض ${c.carried} من ${c.total}`}
            >
              {c.name} <b>{n(c.missing)}</b>
            </button>
          ))}
          <input className="input input-sm wh-chip-search" placeholder="دوّر على منتج" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="دوّر على منتج ناقص" />
        </div>
      ) : null}
      {browsing || rows.length ? (
        <>
          {!browsing ? <h4 className="mt-3">الأكتر طلبًا</h4> : null}
          <ReportTable
            testId="wh-missing-table"
            empty="مفيش منتجات ناقصة بالفلتر ده."
            columns={[
              { header: 'المنتج', key: 'name' },
              ...(category ? [] : [{ header: 'القسم', key: 'category' }]),
              { header: `طلبات (${n(days)} يوم)`, type: 'int', key: 'demand' },
              ...(w.missing.items.some((r) => r.inOtherWarehouses.length) ? [{ header: 'في مخزن تاني', value: (r) => r.inOtherWarehouses.join('، ') || '—' }] : []),
              {
                header: '',
                value: (r) => (
                  <Link className="btn btn-outline btn-sm" to={`/supplier/offers?category=${r.categoryId}&item=${r.masterItemId}&warehouse=${w.id}`}>
                    ضيف عرض
                  </Link>
                )
              }
            ]}
            rows={more.shown.map((r) => ({ ...r, id: r.masterItemId }))}
          />
          {more.button}
        </>
      ) : w.missing.total ? (
        <p className="muted small mb-0">اختار قسم عشان تشوف المنتجات الناقصة فيه.</p>
      ) : null}
    </div>
  );
}

/** First `limit` rows, and a button to show the rest. */
function useMore(rows, limit = 5, resetKey = '') {
  const [state, setState] = useState({ open: false, key: resetKey });
  const open = state.key === resetKey ? state.open : false;
  const shown = open ? rows : rows.slice(0, limit);
  const button =
    rows.length > limit ? (
      <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setState({ open: !open, key: resetKey })}>
        {open ? 'اعرض أقل' : `اعرض الكل (${n(rows.length)})`}
      </button>
    ) : null;
  return { shown, button };
}

function Prices({ w }) {
  const p = w.prices;
  const higherMore = useMore(p.higherList);
  return (
    <div id="wh-prices" className="scroll-target">
      <h3>أسعارك قدام السوق</h3>
      <p className="muted small">كل عرض شغال مقارن بأرخص مورد تاني بيعرض نفس المنتج بنفس الفئة.</p>
      <Figures
        items={[
          { label: 'أرخص من السوق', value: p.cheaper, tone: 'main' },
          { label: 'زي أرخص سعر', value: p.equal },
          { label: 'أغلى من السوق', value: p.higher, tone: p.higher ? 'warn' : '' },
          { label: 'مالوش منافس', value: p.noCompetitor, hint: 'محدش تاني بيعرضه' }
        ]}
      />
      {p.higherList.length ? (
        <>
        <ReportTable
          testId="wh-prices-table"
          columns={[
            { header: 'المنتج', key: 'name' },
            { header: 'الفئة', key: 'classType' },
            { header: 'سعرك', type: 'money', key: 'price' },
            { header: 'أرخص سعر في السوق', type: 'money', key: 'marketMin' },
            { header: 'الفرق', value: (r) => `+${n(r.diffPercent)}٪` }
          ]}
          rows={higherMore.shown}
        />
        {higherMore.button}
        </>
      ) : null}
    </div>
  );
}

function Orders({ w, days }) {
  const o = w.orders;
  const topMore = useMore(o.topProducts);
  return (
    <div>
      <h3>الطلبات اللي طلعت من المخزن</h3>
      <Figures
        items={[
          { label: 'قبول الطلبات (٪)', value: o.acceptanceRate == null ? 0 : Math.round(o.acceptanceRate * 100), hint: o.acceptanceRate == null ? 'لسه مفيش طلبات' : 'من الطلبات اللي رديت عليها' },
          { label: 'التسليم في المعاد (٪)', value: o.onTimeRate == null ? 0 : Math.round(o.onTimeRate * 100), hint: o.onTimeRate == null ? 'لسه مفيش تسليم' : 'في اليوم المتفق عليه أو قبله' },
          { label: 'تسليم كامل (٪)', value: o.fullDeliveryRate == null ? 0 : Math.round(o.fullDeliveryRate * 100), hint: o.fullDeliveryRate == null ? 'لسه مفيش تسليم' : 'من غير عجز' },
          { label: 'متوسط مسافة التوصيل', value: o.averageDistanceKm ?? 0, hint: 'كيلو' },
          { label: 'وقت الرد', value: o.medianResponseHours ?? 0, hint: 'ساعة (الوسيط)' }
        ]}
      />
      <div className="wh-status small">
        <span>كل الطلبات: {n(o.total)}</span>
        <span>مستنية ردّك: {n(o.all.pending)}</span>
        <span>متأكدة: {n(o.all.confirmed)}</span>
        <span>اتسلمت: {n(o.all.completed)}</span>
        <span>مرفوضة أو ملغية: {n(o.all.rejected)}</span>
        <span>
          المبيعات كلها: <Money value={o.sales} />
        </span>
        {o.oldestWaitingHours !== null ? <span className="text-warning">أقدم طلب مستني من {n(o.oldestWaitingHours)} ساعة</span> : null}
      </div>
      <h4 className="mt-3">أكتر المنتجات مبيعًا من المخزن</h4>
      <ReportTable
        testId="wh-top-table"
        empty="لسه مفيش طلبات اتسلمت من المخزن ده."
        columns={[
          { header: 'المنتج', key: 'name' },
          { header: 'الفئة', key: 'classType' },
          { header: 'طلبات', type: 'int', key: 'orders' },
          { header: 'الكمية', type: 'decimal', key: 'quantity' },
          { header: 'الوحدة', key: 'unit' },
          { header: 'المبيعات', type: 'money', key: 'sales' }
        ]}
        rows={topMore.shown}
      />
      {topMore.button}
      <p className="muted small mb-0">آخر {n(days)} يوم: {n(o.recentTotal)} طلب، منهم {n(o.recent.completed)} اتسلم.</p>
    </div>
  );
}

function Shortages({ w }) {
  const more = useMore(w.shortages);
  return (
    <div id="wh-shortages" className="scroll-target">
      <h3>عجز في التسليم</h3>
      <p className="muted small">منتجات اتسلمت أقل من المطلوب من المخزن ده. ده غالبًا معناه إن الكمية مكانتش موجودة كلها.</p>
      <ReportTable
        testId="wh-shortages-table"
        empty="مفيش عجز في أي تسليم من المخزن ده."
        columns={[
          { header: 'المنتج', key: 'name' },
          { header: 'الفئة', key: 'classType' },
          { header: 'كام مرة', type: 'int', key: 'times' },
          { header: 'الكمية الناقصة', type: 'decimal', key: 'quantity' },
          { header: 'الوحدة', key: 'unit' },
          { header: 'اتخصم', type: 'money', key: 'amount' }
        ]}
        rows={more.shown}
      />
      {more.button}
    </div>
  );
}

function Waiting({ w }) {
  const { pausedList, pendingList, pendingPrice, rejected } = w.offers;
  const more = useMore([...pausedList.map((r) => ({ ...r, state: 'موقوف' })), ...pendingList.map((r) => ({ ...r, state: 'مستني الموافقة' }))]);
  return (
    <div id="wh-waiting" className="scroll-target">
      <h3>عروض مش شغالة</h3>
      <div className="wh-status small">
        <span>موقوفة: {n(pausedList.length)}</span>
        <span>مستنية الموافقة: {n(pendingList.length)}</span>
        <span>سعر جديد مستني الموافقة: {n(pendingPrice)}</span>
        <span>مرفوضة: {n(rejected)}</span>
      </div>
      {pausedList.length || pendingList.length ? (
        <ReportTable
          testId="wh-waiting-table"
          columns={[
            { header: 'المنتج', key: 'name' },
            { header: 'الفئة', key: 'classType' },
            { header: 'السعر', type: 'money', key: 'price' },
            { header: 'الحالة', key: 'state' }
          ]}
          rows={more.shown}
        />
      ) : (
        <p className="muted mb-0">كل عروض المخزن شغالة.</p>
      )}
      {more.button}
      <Link to="/supplier/offers" className="btn btn-outline btn-sm mt-2">
        إدارة العروض
      </Link>
    </div>
  );
}

const STOCK_FILTERS = [
  ['', 'الكل'],
  ['attention', 'محتاج انتباه'],
  ['out', 'نفد'],
  ['low', 'قرب يخلص'],
  ['none', 'مالوش رصيد']
];

function Stock({ w, onChanged }) {
  const [filter, setFilter] = useState(w.stock.out + w.stock.low + w.stock.none ? 'attention' : '');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const rows = w.stock.rows.filter(
    (r) =>
      (!filter || (filter === 'attention' ? r.state !== 'ok' : r.state === filter)) && (!query.trim() || r.name.includes(query.trim()))
  );
  const more = useMore(rows, 5, `${filter}|${query}`);
  return (
    <div id="wh-stock" className="scroll-target">
      <h3>رصيد المخزون</h3>
      <p className="muted small">
        الرصيد بيقل لوحده بالكمية اللي اتسلمت لما الطلب يتسلم. الطلبات المفتوحة بتحجز كميتها، فالمتاح للمقاول = الرصيد ناقص المحجوز. «قرب يخلص» يعني فاضل ١٥٪ أو أقل من اللي دخل.
      </p>
      <div className="row wh-filters">
        <div className="segmented" role="group" aria-label="فلتر الرصيد">
          {STOCK_FILTERS.map(([k, label]) => (
            <button key={k} type="button" className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
        <input className="input" placeholder="دوّر على منتج" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="دوّر على منتج في الرصيد" />
      </div>
      <ReportTable
        testId="wh-stock-table"
        empty={filter ? 'مفيش منتجات بالفلتر ده.' : 'مفيش عروض في المخزن ده.'}
        columns={[
          { header: 'المنتج', key: 'name' },
          { header: 'الفئة', key: 'classType' },
          { header: 'الرصيد', type: 'decimal', value: (r) => r.stock ?? 0 },
          { header: 'محجوز لطلبات', type: 'decimal', key: 'reserved' },
          { header: 'الحالة', value: (r) => <StockPill offer={r} /> },
          { header: 'فاضل', value: (r) => (r.percentLeft === null ? '—' : `${n(r.percentLeft)}٪`) },
          {
            header: '',
            value: (r) => (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing({ ...r, itemName: r.name })} data-testid="wh-edit-stock">
                {r.stock === null ? 'اكتب الرصيد' : 'عدّل'}
              </button>
            )
          }
        ]}
        rows={more.shown}
      />
      {more.button}
      {editing ? (
        <StockModal
          offer={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

const MOVE_LABELS = { opening: 'رصيد مبدئي', add: 'بضاعة دخلت', adjust: 'جرد', delivery: 'طلب خرج', return: 'مرتجع (عجز)' };

function Moves({ warehouseId }) {
  const moves = useAsync(() => offerService.stockMoves(warehouseId), [warehouseId]);
  const [open, setOpen] = useState(false);
  const list = moves.data || [];
  const movesMore = useMore(list);
  return (
    <div>
      <div className="row-between">
        <h3 className="mb-0">حركة المخزون</h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? 'اخفي' : 'اعرض الحركة'}
        </button>
      </div>
      {open ? (
        <ReportTable
          testId="wh-moves-table"
          empty="لسه مفيش حركة على المخزن ده."
          columns={[
            { header: 'الوقت', value: (r) => formatDateTime(r.createdAt) },
            { header: 'المنتج', value: (r) => `${r.itemName} (${r.classType})` },
            { header: 'الحركة', value: (r) => (r.order ? <Link to={`/orders/${r.order}`}>{MOVE_LABELS[r.kind]}</Link> : MOVE_LABELS[r.kind]) },
            { header: 'الكمية', value: (r) => `${r.change > 0 ? '+' : ''}${n(r.change)} ${r.unit}` },
            { header: 'الرصيد بعدها', type: 'decimal', key: 'balance' },
            { header: 'ملاحظة', key: 'note' }
          ]}
          rows={movesMore.shown}
        />
      ) : null}
      {open ? movesMore.button : null}
    </div>
  );
}
