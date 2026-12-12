import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState, AccountStatus, OrderStatus, OfferStatus, BackLink } from '../../components/common/Feedback.jsx';
import { ROLE_LABELS, formatDateTime, linesText } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';
import FounderBadge from '../../components/offers/FounderBadge.jsx';
import SupplierRating from '../../components/offers/SupplierRating.jsx';
import Money from '../../components/common/Money.jsx';
import AdminLicenseReview from '../../components/admin/AdminLicenseReview.jsx';

const n = (v) => Number(v || 0).toLocaleString('ar-EG');

const ORDER_FILTERS = [
  ['', 'الكل'],
  ['pending', 'مستنية التأكيد'],
  ['confirmed', 'في الطريق'],
  ['completed', 'اتسلمت'],
  ['rejected', 'مرفوضة / ملغية']
];
const OFFER_FILTERS = [
  ['', 'الكل'],
  ['approved', 'شغالة'],
  ['pending', 'مستنية المراجعة'],
  ['rejected', 'مرفوضة']
];

function FilterChips({ items, value, onChange, counts, label }) {
  return (
    <div className="chip-tabs chip-tabs--sm" role="tablist" aria-label={label}>
      {items.map(([v, text]) => (
        <button key={v || 'all'} type="button" role="tab" aria-selected={value === v} className={`chip-tab ${value === v ? 'is-active' : ''}`} onClick={() => onChange(v)}>
          {text}
          {counts ? <span className="chip-tab__count">{n(v ? counts[v] : counts.all)}</span> : null}
        </button>
      ))}
    </div>
  );
}

/**
 * Everything about one account: contact, departments it works in, and all its
 * offers and orders. Every row opens the offer or the order.
 */
export default function AdminAccountDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => adminService.userOverview(id), [id]);
  const [tab, setTab] = useUrlParam('tab', '', ['offers', 'orders']);
  const [dept, setDept] = useUrlParam('dept', '');
  const [orderStatus, setOrderStatus] = useUrlParam('ostatus', '', ['pending', 'confirmed', 'completed', 'rejected']);
  const [offerStatus, setOfferStatus] = useUrlParam('fstatus', '', ['pending', 'approved', 'rejected']);
  const [, setParams] = useSearchParams();
  // Several filters at once in one URL change (separate setters would overwrite each other).
  const showOrders = (status) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'orders');
      if (status) next.set('ostatus', status);
      else next.delete('ostatus');
      return next;
    });
  const user = data?.user;
  const toast = useToast();
  const [founderBusy, setFounderBusy] = useState(false);
  const toggleFounder = async () => {
    setFounderBusy(true);
    try {
      await api.patch(`/admin/users/${user.id}/founder`, { founder: !user.founder });
      toast.success(user.founder ? 'اتشالت العلامة.' : 'بقى «مورد مؤسس»، والعلامة ظاهرة على عروضه.');
      await reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setFounderBusy(false);
    }
  };
  useDocumentTitle(user ? user.company || user.name : 'الحساب');

  const isSupplier = user?.role === 'supplier';
  const activeTab = tab || (isSupplier ? 'offers' : 'orders');

  const offers = useMemo(() => (data?.offers || []).filter((o) => !dept || o.categoryName === dept), [data, dept]);
  const orders = useMemo(() => (data?.orders || []).filter((o) => !dept || (o.items || []).some((l) => l.categoryName === dept)), [data, dept]);
  const shownOffers = offers.filter((o) => !offerStatus || o.status === offerStatus);
  const shownOrders = orders.filter((o) => !orderStatus || o.status === orderStatus);
  const count = (list) => list.reduce((acc, x) => ((acc[x.status] = (acc[x.status] || 0) + 1), acc), { all: list.length });

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!user) return null;

  const otherSide = (o) => (isSupplier ? o.contractor : o.supplier);

  return (
    <div className="stack" data-testid="account-details">
      <nav className="crumbs" aria-label="مكانك">
        <BackLink to={`/admin/accounts?role=${user.role}`}>{{ supplier: 'الموردين', contractor: 'المقاولين', driver: 'السواقين' }[user.role] || 'الحسابات'}</BackLink>
      </nav>

      <section className="card account-head">
        <div className="account-head__main">
          <span className="account-head__avatar" aria-hidden="true">
            <Icon name={isSupplier ? 'store' : user.role === 'admin' ? 'shield' : user.role === 'driver' ? 'truck' : 'hardhat'} size={28} />
          </span>
          <div>
            <h1 className="mb-1">{user.company || user.name}</h1>
            <p className="muted mb-0">
              {user.company ? `${user.name} · ` : ''}
              {ROLE_LABELS[user.role]} · <AccountStatus status={user.status} />
            </p>
            {isSupplier && user.status === 'approved' ? <SupplierRating rating={user.rating} /> : null}
            {isSupplier ? (
              <div className="row gap-2 mt-2">
                <FounderBadge show={user.founder} />
                <button type="button" className="btn btn-outline btn-sm" onClick={toggleFounder} disabled={founderBusy} data-testid="toggle-founder">
                  {user.founder ? 'شيل علامة «مورد مؤسس»' : '🏅 اعمله «مورد مؤسس»'}
                </button>
              </div>
            ) : null}
            {data.invitedBy ? (
              <p className="small mb-0 mt-2">
                جه عن طريق دعوة <Link to={`/admin/accounts/${data.invitedBy.id}`}>{data.invitedBy.name}</Link>
              </p>
            ) : null}
            {user.role === 'driver' ? (
              <p className="small mb-0">
                {[user.vehicle?.type, user.vehicle?.plate, user.vehicle?.capacityTons ? `${user.vehicle.capacityTons} طن` : ''].filter(Boolean).join(' · ')}
                {user.driverRating?.score ? ` · ⭐ ${user.driverRating.score} (${user.driverRating.count})` : ' · لسه ملوش تقييم'}
                {user.driverAvailable === false ? ' · مش باخد طلبات دلوقتي' : ''}
              </p>
            ) : null}
          </div>
        </div>
        <dl className="kv account-head__kv">
          <div>
            <dt>الموبايل</dt>
            <dd className="ltr">
              <a href={`tel:${user.phone}`}>{user.phone}</a>
            </dd>
          </div>
          <div>
            <dt>الإيميل</dt>
            <dd className="ltr">{user.email}</dd>
          </div>
          <div>
            <dt>العنوان</dt>
            <dd>{user.address || '—'}</dd>
          </div>
          <div>
            <dt>اتسجل</dt>
            <dd>{formatDateTime(user.createdAt)}</dd>
          </div>
        </dl>
      </section>

      {user.role === 'driver' ? <AdminLicenseReview driver={user} onChanged={reload} /> : null}

      {user.role !== 'admin' ? (
        <div className="grid stats-row">
          {isSupplier ? (
            <button type="button" className="stat-tile" onClick={() => setTab('offers')}>
              <span className="stat-tile__value">{n(data.stats.offers)}</span>
              <span className="stat-tile__label">عرض</span>
            </button>
          ) : null}
          <button type="button" className="stat-tile" onClick={() => showOrders('')}>
            <span className="stat-tile__value">{n(data.stats.orders)}</span>
            <span className="stat-tile__label">طلب</span>
          </button>
          <button
            type="button"
            className="stat-tile"
            onClick={() => showOrders('completed')}
          >
            <span className="stat-tile__value">{n(data.stats.ordersByStatus.completed)}</span>
            <span className="stat-tile__label">طلب اتسلّم</span>
          </button>
          <div className="stat-tile">
            <span className="stat-tile__value"><Money value={data.stats.delivered} /></span>
            <span className="stat-tile__label">{isSupplier ? 'قيمة اللي سلّمه' : user.role === 'driver' ? 'قيمة اللي وصّله' : 'قيمة اللي استلمه'}</span>
          </div>
        </div>
      ) : null}

      {data.invited?.length ? (
        <section className="card">
          <h2 className="h3">سجّلوا من لينك دعوته ({n(data.invited.length)})</h2>
          <ul className="invited-list">
            {data.invited.map((u) => (
              <li key={u.id}>
                <Link to={`/admin/accounts/${u.id}`}>{u.name}</Link>
                <span className="small muted">
                  {' '}
                  · {ROLE_LABELS[u.role]} · <AccountStatus status={u.status} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.departments.length ? (
        <section>
          <h2 className="h3">الأقسام اللي شغال فيها</h2>
          <div className="dept-grid dept-grid--compact">
            <button type="button" className={`dept-chip ${!dept ? 'is-active' : ''}`} onClick={() => setDept('')}>
              <span className="dept-chip__icon">
                <Icon name="grid" size={20} />
              </span>
              <span className="dept-chip__name">كل الأقسام</span>
            </button>
            {data.departments.map((d) => (
              <button key={d.name} type="button" className={`dept-chip ${dept === d.name ? 'is-active' : ''}`} onClick={() => setDept(dept === d.name ? '' : d.name)} aria-pressed={dept === d.name}>
                <span className="dept-chip__icon" aria-hidden="true">
                  {d.icon || '📦'}
                </span>
                <span className="dept-chip__name">{d.name}</span>
                <span className="dept-chip__count">
                  {[d.offers ? `${n(d.offers)} عرض` : '', d.orders ? `${n(d.orders)} طلب` : ''].filter(Boolean).join(' · ')}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {user.role !== 'admin' ? (
        <section>
          {isSupplier ? (
            <div className="seg-tabs" role="tablist" aria-label="العروض والطلبات">
              <button type="button" role="tab" aria-selected={activeTab === 'offers'} className={activeTab === 'offers' ? 'is-active' : ''} onClick={() => setTab('offers')}>
                <Icon name="tag" size={18} /> العروض ({n(offers.length)})
              </button>
              <button type="button" role="tab" aria-selected={activeTab === 'orders'} className={activeTab === 'orders' ? 'is-active' : ''} onClick={() => setTab('orders')}>
                <Icon name="receipt" size={18} /> الطلبات ({n(orders.length)})
              </button>
            </div>
          ) : (
            <h2 className="h3">{user.role === 'driver' ? 'التوصيلات' : 'الطلبات'} ({n(orders.length)})</h2>
          )}

          {activeTab === 'offers' && isSupplier ? (
            <>
              <FilterChips items={OFFER_FILTERS} value={offerStatus} onChange={setOfferStatus} counts={count(offers)} label="حالة العرض" />
              {shownOffers.length === 0 ? (
                <EmptyState icon="tag" title="مفيش عروض هنا">
                  {dept || offerStatus ? 'جرّب تشيل الفلتر.' : 'المورد ده لسه مضافش عروض.'}
                </EmptyState>
              ) : (
                <div className="table-wrap">
                  <table className="table" data-testid="account-offers">
                    <thead>
                      <tr>
                        <th>المنتج</th>
                        <th>القسم</th>
                        <th>الفئة</th>
                        <th>المواصفات</th>
                        <th>السعر</th>
                        <th>الحالة</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {shownOffers.map((o) => (
                        <tr key={o.id} className="row-link" onClick={(e) => !e.target.closest('a,button') && navigate(`/admin/offers/${o.id}`)}>
                          <td className="bold">
                            <Link to={`/admin/offers/${o.id}`}>{o.itemName}</Link>
                          </td>
                          <td>
                            {o.categoryName}
                          </td>
                          <td>{o.classType}</td>
                          <td className="small">{o.material}</td>
                          <td className="nowrap">
                            <Money value={o.price} /> / {o.unit}
                            {o.pendingPrice ? <div className="price-pending">مطلوب: <Money value={o.pendingPrice.price} /></div> : null}
                          </td>
                          <td>
                            <OfferStatus status={o.status} active={o.active} />
                          </td>
                          <td>
                            <Icon name="chevronLeft" size={18} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <FilterChips items={ORDER_FILTERS} value={orderStatus} onChange={setOrderStatus} counts={count(orders)} label="حالة الطلب" />
              {shownOrders.length === 0 ? (
                <EmptyState icon="receipt" title="مفيش طلبات هنا">
                  {dept || orderStatus ? 'جرّب تشيل الفلتر.' : 'الحساب ده ملوش طلبات لسه.'}
                </EmptyState>
              ) : (
                <div className="table-wrap">
                  <table className="table" data-testid="account-orders">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>المنتجات</th>
                        <th>{isSupplier ? 'المقاول' : 'المورد'}</th>
                        <th>الكمية</th>
                        <th>القيمة</th>
                        <th>الحالة</th>
                        <th>التاريخ</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {shownOrders.map((o) => (
                        <tr key={o.id} className="row-link" onClick={(e) => !e.target.closest('a,button') && navigate(`/orders/${o.id}`)}>
                          <td className="ltr">{o.id.slice(-6)}</td>
                          <td className="bold">
                            <Link to={`/orders/${o.id}`}>{o.itemName}</Link>
                            {o.siteName ? <div className="xsmall muted">{o.siteName}</div> : null}
                          </td>
                          <td>
                            {otherSide(o)?.id ? <Link to={`/admin/accounts/${otherSide(o).id}`}>{otherSide(o).company || otherSide(o).name}</Link> : '—'}
                          </td>
                          <td className="cell-lines small">{linesText(o)}</td>
                          <td className="nowrap">
                            <Money value={o.finalInvoice ?? o.originalTotal} />
                            {o.hasShortage ? <div className="xsmall text-danger">فيه عجز</div> : null}
                          </td>
                          <td>
                            <OrderStatus status={o.status} cancelled={o.cancelledBy === 'contractor'} />
                          </td>
                          <td className="nowrap">{formatDateTime(o.createdAt)}</td>
                          <td>
                            <Icon name="chevronLeft" size={18} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
