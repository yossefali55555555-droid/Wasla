import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, EmptyState } from '../../components/common/Feedback.jsx';
import OrderCard from '../../components/orders/OrderCard.jsx';
import Icon from '../../components/common/Icon.jsx';

const FILTERS = [
  { value: '', label: 'الكل' },
  { value: 'pending', label: 'مستنية التأكيد' },
  { value: 'confirmed', label: 'في الطريق' },
  { value: 'completed', label: 'اتسلمت' },
  { value: 'rejected', label: 'مرفوضة' }
];

export default function ContractorOrders() {
  useDocumentTitle('طلباتي');
  const [status, setStatus] = useUrlParam('status', '', ['pending', 'confirmed', 'completed', 'rejected']);
  const { data, error, loading, reload } = useAsync(() => orderService.list(status), [status]);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>طلباتي</h1>
          <p>تابع كل طلب من لحظة الإرسال لحد التوقيع على الاستلام.</p>
        </div>
        <Link to="/contractor/browse" className="btn btn-cta">
          <Icon name="plus" size={18} /> طلب جديد
        </Link>
      </div>

      <div className="tabs" role="tablist">
        {FILTERS.map((filter) => (
          <button
            key={filter.value || 'all'}
            type="button"
            role="tab"
            aria-selected={status === filter.value}
            className={status === filter.value ? 'active' : ''}
            onClick={() => setStatus(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {loading && !data ? <Loading /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="مفيش طلبات هنا"
          action={
            <Link to="/contractor/browse" className="btn btn-primary">
              تصفح العروض
            </Link>
          }
        >
          {status ? 'مفيش طلبات بالحالة دي.' : 'لسه معملتش أي طلب. ابدأ من صفحة العروض.'}
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <div className="offer-grid">
          {data.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              viewerRole="contractor"
              actions={
                order.status === 'confirmed' ? (
                  <Link to={`/orders/${order.id}`} className="btn btn-cta btn-sm">
                    <Icon name="pen" size={16} /> أكد الاستلام
                  </Link>
                ) : null
              }
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
