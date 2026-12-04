import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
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
  const [statusFilter, setStatusFilter] = useState('');
  const all = useAsync(() => adminService.offers({ status: statusFilter }), [statusFilter]);
  const [busyId, setBusyId] = useState(null);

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
                    <dd>{offer.supplier.company || offer.supplier.name}</dd>
                  </div>
                  <div>
                    <dt>السعر</dt>
                    <dd>
                      {formatMoney(offer.price)} / {offer.unit}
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

      <section>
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
                    <td className="bold">{offer.itemName}</td>
                    <td>{offer.categoryName}</td>
                    <td>{offer.supplier.company || offer.supplier.name}</td>
                    <td>{offer.classType}</td>
                    <td>{offer.material}</td>
                    <td className="nowrap">
                      {formatMoney(offer.price)} / {offer.unit}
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
