import Icon from '../../components/common/Icon.jsx';
import { Link, useNavigate } from 'react-router-dom';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState, OrderStatus } from '../../components/common/Feedback.jsx';
import { formatQty, formatDateTime, linesText } from '../../utils/format.js';
import Money from '../../components/common/Money.jsx';

export default function AdminOrders() {
  const navigate = useNavigate();
  useDocumentTitle('كل الطلبات');
  const [status, setStatus] = useUrlParam('status', '', ['pending', 'confirmed', 'completed', 'rejected']);
  const { data, error, loading, reload } = useAsync(() => adminService.orders({ status }), [status]);

  return (
    <section>
      <div className="section-title">
        <Link to="/admin/shortages" className="btn btn-outline btn-sm">
          <Icon name="alert" size={16} /> اللي اتسلمت بعجز
        </Link>
        <select className="select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="فلتر الحالة">
          <option value="">الكل</option>
          <option value="pending">مستنية التأكيد</option>
          <option value="confirmed">متأكدة</option>
          <option value="completed">اتسلمت</option>
          <option value="rejected">مرفوضة</option>
        </select>
      </div>
      {loading && !data ? <Loading /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? (
        <EmptyState icon="receipt" title="مفيش طلبات">
          {status ? 'مفيش طلبات بالحالة دي.' : 'أول ما المقاولين يبدأوا يطلبوا، الطلبات هتظهر هنا.'}
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <div className="table-wrap">
          <table className="table" data-testid="orders-table">
            <thead>
              <tr>
                <th>#</th>
                <th>المنتج</th>
                <th>المقاول</th>
                <th>المورد</th>
                <th>المطلوب</th>
                <th>المستلم</th>
                <th>الإجمالي الأصلي</th>
                <th>الفاتورة النهائية</th>
                <th>الحالة</th>
                <th>التاريخ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((order) => (
                <tr key={order.id} className="row-link" onClick={(e) => !e.target.closest('a,button') && navigate(`/orders/${order.id}`)}>
                  <td className="ltr">{order.id.slice(-6)}</td>
                  <td className="bold">{order.itemName}</td>
                  <td>
                    <Link to={`/admin/accounts/${order.contractor.id}`}>{order.contractor.company || order.contractor.name}</Link>
                  </td>
                  <td>
                    <Link to={`/admin/accounts/${order.supplier.id}`}>{order.supplier.company || order.supplier.name}</Link>
                  </td>
                  <td className="nowrap">
                    {linesText(order)}
                  </td>
                  <td className={`nowrap ${order.hasShortage ? 'text-danger bold' : ''}`}>
                    {order.status === 'completed' ? linesText(order, 'deliveredQuantity') : '—'}
                  </td>
                  <td className="nowrap"><Money value={order.originalTotal} /></td>
                  <td className="nowrap">{order.finalInvoice !== null ? <Money value={order.finalInvoice} /> : '—'}</td>
                  <td>
                    <OrderStatus status={order.status} cancelled={order.cancelledBy === 'contractor'} />
                  </td>
                  <td className="nowrap">{formatDateTime(order.createdAt)}</td>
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
