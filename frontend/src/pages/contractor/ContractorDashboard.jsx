import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, EmptyState } from '../../components/common/Feedback.jsx';
import OrderCard from '../../components/orders/OrderCard.jsx';
import { formatMoney } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';

export default function ContractorDashboard() {
  useDocumentTitle('لوحة المقاول');
  const { user } = useAuth();
  const summary = useAsync(() => orderService.contractorSummary(), []);
  const active = useAsync(() => orderService.list('confirmed'), []);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>أهلًا {user.name}</h1>
          <p>قارن الأسعار، اطلب، وتابع التسليم في مكان واحد.</p>
        </div>
        <Link to="/contractor/browse" className="btn btn-cta">
          <Icon name="search" size={18} /> تصفح العروض
        </Link>
      </div>

      {summary.loading && !summary.data ? <Loading /> : null}
      {summary.error ? <ErrorState error={summary.error} onRetry={summary.reload} /> : null}
      {summary.data ? (
        <div className="stats-grid">
          <div className="card stat-card accent-gold">
            <span className="stat-card__icon"><Icon name="clock" /></span>
            <span className="stat-card__label">مستنية تأكيد المورد</span>
            <span className="stat-card__value">{summary.data.orders.pending}</span>
          </div>
          <div className="card stat-card accent-sky">
            <span className="stat-card__icon"><Icon name="truck" /></span>
            <span className="stat-card__label">في الطريق</span>
            <span className="stat-card__value">{summary.data.orders.confirmed}</span>
          </div>
          <div className="card stat-card accent-success">
            <span className="stat-card__icon"><Icon name="box" /></span>
            <span className="stat-card__label">اتسلمت</span>
            <span className="stat-card__value">{summary.data.orders.completed}</span>
          </div>
          <div className="card stat-card accent-blue">
            <span className="stat-card__icon"><Icon name="banknote" /></span>
            <span className="stat-card__label">إجمالي المدفوع (حسب المستلم)</span>
            <span className="stat-card__value">{formatMoney(summary.data.completedValue)}</span>
          </div>
        </div>
      ) : null}

      <section className="section">
        <div className="section-title">
          <h2>طلبات في الطريق ليك</h2>
          <Link to="/contractor/orders">كل طلباتي</Link>
        </div>
        {active.loading && !active.data ? <Loading /> : null}
        {active.error ? <ErrorState error={active.error} onRetry={active.reload} /> : null}
        {active.data && active.data.length === 0 ? (
          <EmptyState icon="truck" title="مفيش طلبات في الطريق">
            لما مورد يأكد طلب ليك هيظهر هنا، ومنه تأكد الاستلام لما السواق يوصل.
          </EmptyState>
        ) : null}
        {active.data && active.data.length > 0 ? (
          <div className="offer-grid">
            {active.data.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                viewerRole="contractor"
                actions={
                  <Link to={`/orders/${order.id}`} className="btn btn-cta btn-sm">
                    <Icon name="pen" size={16} /> أكد الاستلام
                  </Link>
                }
              />
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
