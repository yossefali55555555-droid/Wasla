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
          <table className="table" style={{ minWidth: 1180 }} data-testid="shortage-table">
            <thead>
              <tr>
                <th>المنتج</th>
                <th>المطلوب</th>
                <th>المستلم</th>
                <th>الفاتورة الأصلية</th>
                <th>الفاتورة النهائية</th>
                <th>المقاول</th>
                <th>المورد</th>
                <th>السواق</th>
                <th>التوقيع</th>
                <th>الصورة</th>
                <th>وقت الاستلام</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((order) => (
                <tr key={order.id} data-testid="shortage-row">
                  <td className="bold">{order.itemName}</td>
                  <td className="nowrap">
                    {linesText(order)}
                  </td>
                  <td className="nowrap text-danger bold">
                    {linesText(order, 'deliveredQuantity')}
                  </td>
                  <td className="nowrap money-strike"><Money value={order.originalTotal} /></td>
                  <td className="nowrap bold text-success"><Money value={order.finalInvoice} /></td>
                  <td>
                    {order.contractor.company || order.contractor.name}
                    <br />
                    <a href={`tel:${order.contractor.phone}`} className="ltr small">
                      {order.contractor.phone}
                    </a>
                  </td>
                  <td>
                    {order.supplier.company || order.supplier.name}
                    <br />
                    <a href={`tel:${order.supplier.phone}`} className="ltr small">
                      {order.supplier.phone}
                    </a>
                  </td>
                  <td>{order.driverName}</td>
                  <td>
                    <SecureImage id={order.driverSignatureId} alt="توقيع السواق" thumb />
                  </td>
                  <td>{order.driverPhotoId ? <SecureImage id={order.driverPhotoId} alt="صورة البضاعة" thumb /> : <span className="muted small">مفيش</span>}</td>
                  <td className="nowrap">{formatDateTime(order.deliveredAt)}</td>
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
