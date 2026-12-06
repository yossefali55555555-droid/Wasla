import { useState } from 'react';
import { useAsync } from '../../hooks/useAsync.js';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, EmptyState } from '../../components/common/Feedback.jsx';
import OrderCard from '../../components/orders/OrderCard.jsx';
import { ConfirmOrderModal, RejectOrderModal } from '../../components/orders/SupplierDecisionModals.jsx';

const FILTERS = [
  { value: '', label: 'الكل' },
  { value: 'pending', label: 'جديدة' },
  { value: 'confirmed', label: 'في الطريق' },
  { value: 'completed', label: 'اتسلمت' },
  { value: 'rejected', label: 'مرفوضة' }
];

export default function SupplierOrders() {
  useDocumentTitle('الطلبات الواردة');
  const [status, setStatus] = useUrlParam('status', '', ['pending', 'confirmed', 'completed', 'rejected']);
  const { data, error, loading, reload, setData } = useAsync(() => orderService.list(status), [status]);
  const [active, setActive] = useState(null);

  const onDone = (updated) => {
    setData((list) => (list || []).map((order) => (order.id === updated.id ? updated : order)));
    setActive(null);
  };

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>الطلبات الواردة</h1>
          <p>أكّد الطلبات وحدد ميعاد التسليم، أو ارفض اللي مش متاح.</p>
        </div>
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
        <EmptyState icon="inbox" title="مفيش طلبات هنا">
          {status ? 'مفيش طلبات بالحالة دي.' : 'أول ما مقاول يطلب من عروضك هيظهر هنا.'}
        </EmptyState>
      ) : null}
      {data && data.length > 0 ? (
        <div className="offer-grid">
          {data.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              viewerRole="supplier"
              actions={
                order.status === 'pending' ? (
                  <>
                    <button type="button" className="btn btn-success btn-sm" onClick={() => setActive({ type: 'confirm', order })}>
                      أكّد
                    </button>
                    <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setActive({ type: 'reject', order })}>
                      ارفض
                    </button>
                  </>
                ) : null
              }
            />
          ))}
        </div>
      ) : null}

      {active?.type === 'confirm' ? <ConfirmOrderModal order={active.order} open onClose={() => setActive(null)} onDone={onDone} /> : null}
      {active?.type === 'reject' ? <RejectOrderModal order={active.order} open onClose={() => setActive(null)} onDone={onDone} /> : null}
    </div>
  );
}
