import { Link, useOutletContext } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import { formatMoney } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';
import StatLink from '../../components/common/StatLink.jsx';
import DemoDataCard from '../../components/admin/DemoDataCard.jsx';
import PurgeDataCard from '../../components/admin/PurgeDataCard.jsx';
import Money from '../../components/common/Money.jsx';

export default function AdminOverview() {
  useDocumentTitle('لوحة الإدارة');
  const { stats, refreshStats } = useOutletContext();

  if (stats.loading && !stats.data) return <Loading />;
  if (stats.error) return <ErrorState error={stats.error} onRetry={stats.reload} />;
  const s = stats.data;
  const todo = [
    { count: s.pendingAccounts, label: 'حسابات جديدة مستنية الموافقة', action: 'راجعها', to: '/admin/accounts?status=pending', accent: 'gold', testId: 'todo-accounts' },
    { count: s.pendingOffers, label: 'عروض جديدة مستنية الموافقة', action: 'راجعها', to: '/admin/offers?status=pending', accent: 'gold', testId: 'todo-offers' },
    { count: s.pendingPriceChanges || 0, label: 'تعديلات أسعار مستنية الموافقة', action: 'راجعها', to: '/admin/offers#prices', accent: 'sky', testId: 'todo-prices' }
  ].filter((item) => item.count > 0);

  return (
    <div className="stack">
      <section className="todo-card card" aria-labelledby="todo-title">
        <h2 id="todo-title">محتاج منك النهارده</h2>
        {todo.length === 0 ? (
          <p className="mb-0 todo-done">
            <Icon name="checkCircle" size={20} /> مفيش حاجة مستنياك. كل الحسابات والعروض اتراجعت.
          </p>
        ) : (
          <ul className="todo-list">
            {todo.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="todo-item" data-testid={item.testId}>
                  <span className={`todo-item__count accent-${item.accent}`}>{item.count.toLocaleString('ar-EG')}</span>
                  <span className="todo-item__text">{item.label}</span>
                  <span className="todo-item__go">
                    {item.action} <Icon name="chevronLeft" size={16} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="stats-grid six seven eight" data-testid="admin-stats">
        <StatLink to="/admin/accounts?role=contractor" icon="hardhat" label="المقاولين" value={s.contractors} accent="blue" hint="كل المقاولين" />
        <StatLink to="/admin/accounts?role=supplier" icon="store" label="الموردين" value={s.suppliers} accent="sky" hint="كل الموردين" />
        <StatLink to="/admin/accounts?role=driver" icon="truck" label="السواقين" value={s.drivers ?? 0} accent="blue" hint="كل السواقين" valueTestId="drivers-count" />
        <StatLink to="/admin/accounts?role=customer" icon="home" label="العملاء" value={s.customers ?? 0} accent="blue" hint="كل العملاء" valueTestId="customers-count" />
        <StatLink to="/admin/offers?status=approved" icon="tag" label="عروض معتمدة" value={s.approvedOffers} accent="success" hint="كل العروض" />
        <StatLink to="/admin/orders" icon="receipt" label="كل الطلبات" value={s.totalOrders} accent="gold" hint="كل الطلبات" />
        <StatLink
          to="/admin/reports"
          icon="banknote"
          label="قيمة الطلبات اللي اتسلمت"
          value={<Money value={s.completedValue} />}
          valueText={formatMoney(s.completedValue)}
          accent="success"
          hint="التقارير"
          valueTestId="completed-value"
        />
        <StatLink to="/admin/shortages" icon="alert" label="طلبات اتسلمت بعجز" value={s.shortageOrders} accent="danger" hint="التفاصيل" valueTestId="shortage-count" />
      </div>

      <section className="card row-between wrap gap-2">
        <div>
          <h2 className="mb-1">جرّب المقايسة</h2>
          <p className="muted mb-0 small">ارفع مقايسة وشوف الأسعار والخطط زي ما المقاول بيشوفها.</p>
        </div>
        <Link to="/admin/boq" className="btn btn-outline">
          <Icon name="clipboard" size={18} /> افتح المقايسة
        </Link>
      </section>

      <DemoDataCard onChanged={refreshStats} />
      <PurgeDataCard onChanged={refreshStats} />
    </div>
  );
}
