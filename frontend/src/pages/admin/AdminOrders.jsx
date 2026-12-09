import Icon from '../../components/common/Icon.jsx';
import { Link, useNavigate } from 'react-router-dom';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState, OrderStatus, WhatsappBadge } from '../../components/common/Feedback.jsx';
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
          <table className="table table-fit" data-testid="orders-table">
            <thead>
              <tr>
                <th>الطلب</th>
                <th>المقاول ← المورد</th>
                <th>الكميات</th>
                <th className="num">القيمة</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((order) => (
                <tr key={order.id} className="row-link" onClick={(e) => !e.target.closest('a,button') && navigate(`/orders/${order.id}`)}>
                  <td className="cell-title">
                    <Link to={`/orders/${order.id}`} className="bold">
                      {order.itemName}
                    </Link>
                    <div className="xsmall muted">
                      <span className="ltr">#{order.id.slice(-6)}</span> · {formatDateTime(order.createdAt)}
                    </div>
                  </td>
                  <td className="cell-parties">
                    <Link to={`/admin/accounts/${order.contractor.id}`}>{order.contractor.company || order.contractor.name}</Link>
                    <div className="xsmall muted">
                      من <Link to={`/admin/accounts/${order.supplier.id}`}>{order.supplier.company || order.supplier.name}</Link>
                    </div>
                  </td>
                  <td className="cell-lines small">
                    {linesText(order)}
                    {order.status === 'completed' ? (
                      <div className={order.hasShortage ? 'text-danger bold' : 'muted'}>اتسلّم: {linesText(order, 'deliveredQuantity')}</div>
                    ) : null}
                  </td>
                  <td className="num">
                    {order.finalInvoice !== null && order.finalInvoice !== order.originalTotal ? (
                      <>
                        <Money value={order.finalInvoice} />
                        <div className="money-strike xsmall">
                          <Money value={order.originalTotal} />
                        </div>
                      </>
                    ) : (
                      <Money value={order.finalInvoice ?? order.originalTotal} />
                    )}
                  </td>
                  <td>
                    <span className="stack-xs">
                      <OrderStatus status={order.status} cancelled={order.cancelledBy === 'contractor'} />
                      <WhatsappBadge order={order} />
                    </span>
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
