import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState } from '../../components/common/Feedback.jsx';
import SecureImage from '../../components/common/SecureImage.jsx';
import { formatQty, formatDateTime, linesText } from '../../utils/format.js';
import Money from '../../components/common/Money.jsx';

/**
 * Informational list of orders delivered with a shortage.
 * There is intentionally NO dispute or mediation flow here.
 */
export default function AdminShortages() {
  useDocumentTitle('طلبات بعجز');
  const { data, error, loading, reload } = useAsync(() => adminService.orders({ shortage: '1' }), []);

  return (
    <section>
      <div className="section-title">
        <h2>طلبات اتسلمت بعجز</h2>
        <span className="muted small">للمتابعة والاطلاع فقط</span>
      </div>
      {loading && !data ? <Loading /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? (
        <EmptyState icon="checkCircle" title="مفيش طلبات بعجز">
          كل الطلبات اللي اتسلمت لحد دلوقتي وصلت بالكمية كاملة.
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <div className="table-wrap">
          <table className="table table-fit" data-testid="shortage-table">
            <thead>
              <tr>
                <th>الطلب</th>
                <th>المقاول ← المورد</th>
                <th>المطلوب ← المستلم</th>
                <th className="num">الفاتورة</th>
                <th>إثبات الاستلام</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((order) => (
                <tr key={order.id} data-testid="shortage-row">
                  <td className="cell-title">
                    <span className="bold">{order.itemName}</span>
                    <div className="xsmall muted">اتسلّم {formatDateTime(order.deliveredAt)}</div>
                  </td>
                  <td className="cell-parties">
                    {order.contractor.company || order.contractor.name}{' '}
                    <a href={`tel:${order.contractor.phone}`} className="ltr small">
                      {order.contractor.phone}
                    </a>
                    <div className="small muted">
                      من {order.supplier.company || order.supplier.name}{' '}
                      <a href={`tel:${order.supplier.phone}`} className="ltr">
                        {order.supplier.phone}
                      </a>
                    </div>
                  </td>
                  <td className="cell-lines small">
                    {linesText(order)}
                    <div className="text-danger bold">اتسلّم: {linesText(order, 'deliveredQuantity')}</div>
                  </td>
                  <td className="num">
                    <span className="bold text-success">
                      <Money value={order.finalInvoice} />
                    </span>
                    <div className="money-strike xsmall">
                      <Money value={order.originalTotal} />
                    </div>
                  </td>
                  <td className="cell-proof">
                    <div className="small">السواق: {order.driverName || '—'}</div>
                    <div className="proof-thumbs">
                      <SecureImage id={order.driverSignatureId} alt="توقيع السواق" thumb />
                      {order.driverPhotoId ? <SecureImage id={order.driverPhotoId} alt="صورة البضاعة" thumb /> : <span className="muted xsmall">مفيش صورة</span>}
                    </div>
                  </td>
                  <td>
                    <Link to={`/orders/${order.id}`} className="btn btn-outline btn-sm">
                      تفاصيل
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
