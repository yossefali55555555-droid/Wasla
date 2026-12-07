import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, EmptyState } from '../../components/common/Feedback.jsx';
import OrderCard from '../../components/orders/OrderCard.jsx';
import { formatMoney } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';
import StatLink from '../../components/common/StatLink.jsx';
import Money from '../../components/common/Money.jsx';
import { hasHandoff } from '../../utils/quantityCalc.js';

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

      {hasHandoff() ? (
        <div className="alert alert-info calc-handoff">
          <Icon name="clipboard" size={18} />
          <span>عندك كميات من حاسبة الكميات مستنياك.</span>
          <Link to="/contractor/boq" className="btn btn-primary btn-sm">قارن أسعارها</Link>
        </div>
      ) : null}

      <nav className="quick-actions" aria-label="اختصارات">
        <Link to="/contractor/browse" className="quick-action">
          <Icon name="search" size={26} />
          <span>دوّر على منتج</span>
        </Link>
        <Link to="/contractor/boq" className="quick-action">
          <Icon name="clipboard" size={26} />
          <span>ارفع مقايسة</span>
        </Link>
        <Link to="/contractor/orders" className="quick-action">
          <Icon name="receipt" size={26} />
          <span>طلباتي</span>
        </Link>
        <Link to="/contractor/reports" className="quick-action">
          <Icon name="chart" size={26} />
          <span>صرفت كام</span>
        </Link>
      </nav>

      {summary.loading && !summary.data ? <Loading /> : null}
      {summary.error ? <ErrorState error={summary.error} onRetry={summary.reload} /> : null}
      {summary.data ? (
        <div className="stats-grid">
          <StatLink to="/contractor/orders?status=pending" icon="clock" label="مستنية تأكيد المورد" value={summary.data.orders.pending} accent="gold" hint="شوفها" />
          <StatLink to="/contractor/orders?status=confirmed" icon="truck" label="في الطريق ليك" value={summary.data.orders.confirmed} accent="sky" hint="تابعها" />
          <StatLink to="/contractor/orders?status=completed" icon="box" label="اتسلمت" value={summary.data.orders.completed} accent="success" hint="شوفها" />
          <StatLink to="/contractor/reports" icon="banknote" label="اللي اتصرف (على المستلم)" value={<Money value={summary.data.completedValue} />} valueText={formatMoney(summary.data.completedValue)} accent="blue" hint="تقرير المشاريع" />
        </div>
      ) : null}

      <section className="section">
        <div className="section-title">
          <h2>طلبات في الطريق ليك</h2>
          <Link to="/contractor/orders" className="see-all">
            كل طلباتي <Icon name="chevronLeft" size={16} />
          </Link>
        </div>
        {active.loading && !active.data ? <Loading /> : null}
        {active.error ? <ErrorState error={active.error} onRetry={active.reload} /> : null}
        {active.data && active.data.length === 0 ? (
          <EmptyState
            icon="truck"
            title="مفيش طلبات في الطريق"
            action={
              <Link to="/contractor/browse" className="btn btn-cta">
                <Icon name="search" size={18} /> اطلب مواد
              </Link>
            }
          >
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
