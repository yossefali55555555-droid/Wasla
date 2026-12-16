import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import OrderCard from '../../components/orders/OrderCard.jsx';

/** Home customer: his orders, newest first. */
export default function CustomerOrders() {
  useDocumentTitle('طلباتي');
  const orders = useAsync(() => orderService.list(), []);
  const list = orders.data || [];
  return (
    <div className="container">
      <div className="page-header">
        <h1>طلباتي</h1>
        <p>افتح أي طلب عشان تتابع العربية وتأكد الاستلام لما توصل.</p>
      </div>
      {orders.loading && !orders.data ? <Loading /> : null}
      {orders.error ? <ErrorState error={orders.error} onRetry={orders.reload} /> : null}
      {orders.data && !list.length ? (
        <div className="card text-center">
          <p className="mb-3">لسه ما طلبتش حاجة.</p>
          <Link to="/customer" className="btn btn-cta">
            اختار باقة
          </Link>
        </div>
      ) : null}
      <div className="offer-grid">
        {list.map((o) => (
          <OrderCard key={o.id} order={o} />
        ))}
      </div>
    </div>
  );
}
