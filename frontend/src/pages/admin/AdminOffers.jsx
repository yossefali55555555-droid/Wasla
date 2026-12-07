import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState, OfferStatus } from '../../components/common/Feedback.jsx';
import { formatMoney, formatDateTime } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';

export default function AdminOffers() {
  useDocumentTitle('مراجعة العروض');
  const toast = useToast();
  const { refreshStats } = useOutletContext();
  const pending = useAsync(() => adminService.offers({ status: 'pending' }), []);
  const [statusFilter, setStatusFilter] = useUrlParam('status', '', ['pending', 'approved', 'rejected']);
  const all = useAsync(() => adminService.offers({ status: statusFilter }), [statusFilter]);
  const [busyId, setBusyId] = useState(null);
  const prices = useAsync(() => adminService.priceChanges(), []);
  const [reasons, setReasons] = useState({});

  // Links like /admin/offers#prices or ?status=… open the right part of the page.
  useEffect(() => {
    if (!prices.data) return;
    const target = window.location.hash === '#prices' ? 'prices' : statusFilter ? 'all-offers' : null;
    if (target) document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [prices.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const decidePrice = async (offer, decision) => {
    setBusyId(offer.id);
    try {
      await adminService.decidePrice(offer.id, decision, (reasons[offer.id] || '').trim());
      await Promise.all([prices.reload(), all.reload(), refreshStats()]);
      toast.success(decision === 'approve' ? 'السعر الجديد اتطبّق على العرض.' : 'السعر الجديد اترفض والعرض لسه بسعره القديم.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const decide = async (offer, status) => {
    setBusyId(offer.id);
    try {
      await adminService.setOfferStatus(offer.id, status);
      await Promise.all([pending.reload(), all.reload(), refreshStats()]);
      toast.success(status === 'approved' ? 'العرض اتعتمد وبقى ظاهر للمقاولين.' : 'العرض اترفض وبلّغنا المورد.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="stack">
      {prices.data && prices.data.length > 0 ? (
        <section id="prices">
          <div className="section-title">
            <h2>تعديلات أسعار مستنية الموافقة</h2>
            <span className="muted small">{prices.data.length}</span>
          </div>
          <div className="offer-grid">
            {prices.data.map((offer) => {
              const to = offer.pendingPrice.price;
              const change = Math.round(((to - offer.price) / offer.price) * 1000) / 10;
              const m = offer.market;
              const outside = m && m.count > 1 && (to < m.min * 0.8 || to > m.max * 1.2);
              return (
                <article className="card stack-sm" key={offer.id} data-testid="price-change">
                  <div className="row-between">
                    <h3 className="mb-0">
                      {offer.categoryIcon} {offer.itemName}
                    </h3>
                    <span className="badge badge-class">فئة {offer.classType}</span>
                  </div>
                  <p className="mb-0 muted small">
                    {offer.supplier.company || offer.supplier.name}، {formatDateTime(offer.pendingPrice.requestedAt)}
                  </p>
                  <div className="price-change-row">
                    <span className="money-strike">{formatMoney(offer.price)}</span>
                    <span aria-hidden="true">←</span>
                    <strong className="money-final">{formatMoney(to)}</strong>
                    <span className={change > 0 ? 'text-danger' : 'text-success'}>
                      ({change > 0 ? '+' : ''}
                      {change.toLocaleString('ar-EG')}٪)
                    </span>
                    <span className="muted small">/ {offer.unit}</span>
                  </div>
                  {m ? (
                    <p className={`small mb-0 ${outside ? 'text-danger' : 'muted'}`}>
                      السوق لنفس المنتج والفئة: من {formatMoney(m.min)} لـ {formatMoney(m.max)} (المتوسط {formatMoney(m.avg)}، {m.count.toLocaleString('ar-EG')} عرض)
                      {outside ? '. السعر الجديد بعيد عن السوق.' : '.'}
                    </p>
                  ) : null}
                  {offer.pendingPrice.note ? <p className="small mb-0">سبب المورد: {offer.pendingPrice.note}</p> : null}
                  <input
                    className="input"
                    maxLength={200}
                    placeholder="سبب الرفض (اختياري، بيوصل للمورد)"
                    aria-label={`سبب رفض سعر ${offer.itemName}`}
                    value={reasons[offer.id] || ''}
                    onChange={(e) => setReasons((r) => ({ ...r, [offer.id]: e.target.value }))}
                  />
                  <div className="btn-group">
                    <button type="button" className="btn btn-success btn-sm" disabled={busyId === offer.id} onClick={() => decidePrice(offer, 'approve')} data-testid="approve-price">
                      <Icon name="check" size={16} /> وافق على السعر
                    </button>
                    <button type="button" className="btn btn-danger-outline btn-sm" disabled={busyId === offer.id} onClick={() => decidePrice(offer, 'reject')}>
                      ارفض
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
      {prices.error ? <ErrorState error={prices.error} onRetry={prices.reload} /> : null}

      <section>
        <div className="section-title">
          <h2>عروض مستنية الموافقة</h2>
        </div>
        {pending.loading && !pending.data ? <Loading /> : null}
        {pending.error ? <ErrorState error={pending.error} onRetry={pending.reload} /> : null}
        {pending.data && pending.data.length === 0 ? (
          <EmptyState icon="checkCircle" title="مفيش عروض مستنية">
            أول ما مورد يضيف عرض جديد هيظهر هنا وهيوصلك إشعار.
          </EmptyState>
        ) : null}
        {pending.data && pending.data.length > 0 ? (
          <div className="offer-grid">
            {pending.data.map((offer) => (
              <article className="card stack-sm" key={offer.id} data-testid="pending-offer">
                <div className="row-between">
                  <h3 className="mb-0">
                    {offer.categoryIcon} {offer.itemName}
                  </h3>
                  <span className="badge badge-class">فئة {offer.classType}</span>
                </div>
                <dl className="kv">
                  <div>
                    <dt>المورد</dt>
                    <dd>
                      <Link to={`/admin/accounts/${offer.supplier.id}`}>{offer.supplier.company || offer.supplier.name}</Link>
                    </dd>
                  </div>
                  <div>
                    <dt>السعر</dt>
                    <dd>
                      {formatMoney(offer.price)} / {offer.unit}
                        {offer.pendingPrice ? <div className="price-pending">مطلوب: {formatMoney(offer.pendingPrice.price)}</div> : null}
                    </dd>
                  </div>
                  <div>
                    <dt>الخامة</dt>
                    <dd>{offer.material}</dd>
                  </div>
                  {offer.description ? (
                    <div>
                      <dt>الوصف</dt>
                      <dd>{offer.description}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>اتضاف</dt>
                    <dd>{formatDateTime(offer.createdAt)}</dd>
                  </div>
                </dl>
                <div className="btn-group">
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    disabled={busyId === offer.id}
                    onClick={() => decide(offer, 'approved')}
                    data-testid="approve-offer"
                  >
                    <Icon name="check" size={16} /> اعتمد
                  </button>
                  <button type="button" className="btn btn-danger-outline btn-sm" disabled={busyId === offer.id} onClick={() => decide(offer, 'rejected')}>
                    <Icon name="x" size={16} /> ارفض
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </section>

      <section id="all-offers">
        <div className="section-title">
          <h2>كل العروض</h2>
          <select className="select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="فلتر الحالة">
            <option value="">الكل</option>
            <option value="pending">مستنية</option>
            <option value="approved">معتمدة</option>
            <option value="rejected">مرفوضة</option>
          </select>
        </div>
        {all.loading && !all.data ? <Loading /> : null}
        {all.error ? <ErrorState error={all.error} onRetry={all.reload} /> : null}
        {all.data && all.data.length === 0 ? <EmptyState icon="tag" title="مفيش عروض" /> : null}
        {all.data && all.data.length > 0 ? (
          <div className="table-wrap">
            <table className="table" data-testid="offers-table">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>القسم</th>
                  <th>المورد</th>
                  <th>الفئة</th>
                  <th>الخامة</th>
                  <th>السعر</th>
                  <th>الحالة</th>
                  <th>التاريخ</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {all.data.map((offer) => (
                  <tr key={offer.id}>
                    <td className="bold">
                      <Link to={`/admin/offers/${offer.id}`}>{offer.itemName}</Link>
                    </td>
                    <td>{offer.categoryName}</td>
                    <td>
                      <Link to={`/admin/accounts/${offer.supplier.id}`}>{offer.supplier.company || offer.supplier.name}</Link>
                    </td>
                    <td>{offer.classType}</td>
                    <td>{offer.material}</td>
                    <td className="nowrap">
                      {formatMoney(offer.price)} / {offer.unit}
                        {offer.pendingPrice ? <div className="price-pending">مطلوب: {formatMoney(offer.pendingPrice.price)}</div> : null}
                    </td>
                    <td>
                      <OfferStatus status={offer.status} active={offer.active} />
                    </td>
                    <td className="nowrap">{formatDateTime(offer.createdAt)}</td>
                    <td>
                      <div className="btn-group" style={{ flexWrap: 'nowrap' }}>
                        {offer.status !== 'approved' ? (
                          <button type="button" className="btn btn-success btn-sm" disabled={busyId === offer.id} onClick={() => decide(offer, 'approved')}>
                            اعتمد
                          </button>
                        ) : null}
                        {offer.status !== 'rejected' ? (
                          <button type="button" className="btn btn-danger-outline btn-sm" disabled={busyId === offer.id} onClick={() => decide(offer, 'rejected')}>
                            ارفض
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}
