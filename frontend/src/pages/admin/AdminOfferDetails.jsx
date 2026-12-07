import { useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState, OrderStatus, OfferStatus, BackLink, Spinner } from '../../components/common/Feedback.jsx';
import { formatDateTime, linesText } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';
import Money from '../../components/common/Money.jsx';

const n = (v) => Number(v || 0).toLocaleString('ar-EG');

/** One offer: details, price history, and every order placed on it. */
export default function AdminOfferDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { refreshStats } = useOutletContext() || {};
  const { data, error, loading, reload } = useAsync(() => adminService.offerDetails(id), [id]);
  const [busy, setBusy] = useState('');
  const offer = data?.offer;
  useDocumentTitle(offer ? offer.itemName : 'العرض');

  const decide = async (status) => {
    setBusy(status);
    try {
      await adminService.setOfferStatus(offer.id, status);
      await Promise.all([reload(), refreshStats?.()]);
      toast.success(status === 'approved' ? 'العرض اتعتمد وبقى ظاهر للمقاولين.' : 'العرض اترفض وبلّغنا المورد.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const decidePrice = async (decision) => {
    setBusy(decision);
    try {
      await adminService.decidePrice(offer.id, decision, '');
      await Promise.all([reload(), refreshStats?.()]);
      toast.success(decision === 'approve' ? 'السعر الجديد اتطبّق على العرض.' : 'السعر الجديد اترفض والعرض لسه بسعره القديم.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!offer) return null;

  const orders = data.orders || [];
  const supplier = offer.supplier || {};
  // Quantity of this offer across its orders (an order can hold several products).
  const lineOf = (o) => (o.items || []).find((l) => l.offerId === offer.id);
  const completed = orders.filter((o) => o.status === 'completed');
  const soldValue = completed.reduce((sum, o) => sum + (lineOf(o)?.finalLine ?? 0), 0);

  return (
    <div className="stack" data-testid="offer-details">
      <nav className="crumbs" aria-label="مكانك">
        <BackLink to={supplier.id ? `/admin/accounts/${supplier.id}?tab=offers` : '/admin/offers'}>{supplier.company || supplier.name || 'العروض'}</BackLink>
      </nav>

      <section className="card account-head">
        <div className="account-head__main">
          <span className="account-head__avatar" aria-hidden="true" style={{ fontSize: '1.6rem' }}>
            {offer.categoryIcon || <Icon name="tag" size={26} />}
          </span>
          <div>
            <h1 className="mb-1">{offer.itemName}</h1>
            <p className="muted mb-1">
              {offer.categoryName} · فئة {offer.classType} · <OfferStatus status={offer.status} active={offer.active} />
            </p>
            <p className="mb-0">
              المورد:{' '}
              {supplier.id ? (
                <Link to={`/admin/accounts/${supplier.id}`}>{supplier.company || supplier.name}</Link>
              ) : (
                '—'
              )}
              {supplier.phone ? (
                <>
                  {' · '}
                  <a className="ltr" href={`tel:${supplier.phone}`}>
                    {supplier.phone}
                  </a>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <dl className="kv account-head__kv">
          <div>
            <dt>السعر</dt>
            <dd className="bold">
              <Money value={offer.price} /> / {offer.unit}
            </dd>
          </div>
          <div>
            <dt>المواصفات</dt>
            <dd>{offer.material || '—'}</dd>
          </div>
          {offer.description ? (
            <div>
              <dt>ملاحظات</dt>
              <dd>{offer.description}</dd>
            </div>
          ) : null}
          <div>
            <dt>اتضاف</dt>
            <dd>{formatDateTime(offer.createdAt)}</dd>
          </div>
        </dl>
      </section>

      {offer.status !== 'approved' || offer.pendingPrice ? (
        <section className="card stack-sm">
          {offer.status !== 'approved' ? (
            <div className="row-between">
              <strong>{offer.status === 'pending' ? 'العرض ده مستني قرارك.' : 'العرض ده مرفوض.'}</strong>
              <div className="btn-group">
                <button type="button" className="btn btn-success btn-sm" disabled={Boolean(busy)} onClick={() => decide('approved')}>
                  {busy === 'approved' ? <Spinner small /> : <Icon name="check" size={16} />} اعتمد
                </button>
                {offer.status === 'pending' ? (
                  <button type="button" className="btn btn-danger-outline btn-sm" disabled={Boolean(busy)} onClick={() => decide('rejected')}>
                    {busy === 'rejected' ? <Spinner small /> : <Icon name="x" size={16} />} ارفض
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
          {offer.pendingPrice ? (
            <div className="row-between">
              <span>
                المورد طالب يغيّر السعر من <strong><Money value={offer.price} /></strong> إلى <strong><Money value={offer.pendingPrice.price} /></strong>
                {offer.pendingPrice.note ? <span className="muted"> ({offer.pendingPrice.note})</span> : null}
              </span>
              <div className="btn-group">
                <button type="button" className="btn btn-success btn-sm" disabled={Boolean(busy)} onClick={() => decidePrice('approve')}>
                  {busy === 'approve' ? <Spinner small /> : <Icon name="check" size={16} />} وافق على السعر
                </button>
                <button type="button" className="btn btn-danger-outline btn-sm" disabled={Boolean(busy)} onClick={() => decidePrice('reject')}>
                  {busy === 'reject' ? <Spinner small /> : <Icon name="x" size={16} />} ارفض السعر
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="grid stats-row">
        <div className="stat-tile">
          <span className="stat-tile__value">{n(orders.length)}</span>
          <span className="stat-tile__label">طلب على العرض ده</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile__value">{n(completed.length)}</span>
          <span className="stat-tile__label">اتسلّم</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile__value"><Money value={soldValue} /></span>
          <span className="stat-tile__label">قيمة اللي اتسلّم منه</span>
        </div>
      </div>

      {offer.priceHistory?.length ? (
        <section>
          <h2 className="h3">تغييرات السعر</h2>
          <ul className="price-timeline">
            {[...offer.priceHistory].reverse().map((h, i) => (
              <li key={`${h.approvedAt}-${i}`}>
                <span className="nowrap">
                  <Money value={h.from} /> ← <Money value={h.to} />
                </span>
                <span className={h.to > h.from ? 'text-danger small' : 'text-success small'}>
                  {h.to > h.from ? 'زيادة' : 'تخفيض'} {Math.abs(Math.round(((h.to - h.from) / h.from) * 1000) / 10).toLocaleString('ar-EG')}٪
                </span>
                <span className="muted small">{h.approvedAt ? formatDateTime(h.approvedAt) : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="h3">الطلبات على العرض ده</h2>
        {orders.length === 0 ? (
          <EmptyState icon="receipt" title="مفيش طلبات لسه">
            لما مقاول يطلب العرض ده، الطلب هيظهر هنا.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table" data-testid="offer-orders">
              <thead>
                <tr>
                  <th>#</th>
                  <th>المقاول</th>
                  <th>الكمية</th>
                  <th>القيمة</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const line = lineOf(o);
                  return (
                    <tr key={o.id} className="row-link" onClick={(e) => !e.target.closest('a,button') && navigate(`/orders/${o.id}`)}>
                      <td className="ltr">
                        <Link to={`/orders/${o.id}`}>{o.id.slice(-6)}</Link>
                      </td>
                      <td>{o.contractor?.id ? <Link to={`/admin/accounts/${o.contractor.id}`}>{o.contractor.company || o.contractor.name}</Link> : '—'}</td>
                      <td className="nowrap small">
                        {line ? `${Number(line.quantity).toLocaleString('ar-EG')} ${line.unit}` : linesText(o)}
                        {line && o.status === 'completed' && line.deliveredQuantity != null && line.deliveredQuantity !== line.quantity ? (
                          <div className="xsmall text-danger">اتسلّم {Number(line.deliveredQuantity).toLocaleString('ar-EG')}</div>
                        ) : null}
                      </td>
                      <td className="nowrap"><Money value={line ? (line.finalLine ?? line.lineTotal) : o.finalInvoice ?? o.originalTotal} /></td>
                      <td>
                        <OrderStatus status={o.status} cancelled={o.cancelledBy === 'contractor'} />
                      </td>
                      <td className="nowrap">{formatDateTime(o.createdAt)}</td>
                      <td>
                        <Icon name="chevronLeft" size={18} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
