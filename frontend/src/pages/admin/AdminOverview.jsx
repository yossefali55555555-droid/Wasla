import { Link, useOutletContext } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import { formatMoney } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';

export default function AdminOverview() {
  useDocumentTitle('لوحة الإدارة');
  const { stats } = useOutletContext();

  if (stats.loading && !stats.data) return <Loading />;
  if (stats.error) return <ErrorState error={stats.error} onRetry={stats.reload} />;
  const s = stats.data;

  return (
    <div className="stack">
      <div className="stats-grid six" data-testid="admin-stats">
        <div className="card stat-card accent-blue">
          <span className="stat-card__icon"><Icon name="hardhat" /></span>
          <span className="stat-card__label">عدد المقاولين</span>
          <span className="stat-card__value">{s.contractors}</span>
        </div>
        <div className="card stat-card accent-sky">
          <span className="stat-card__icon"><Icon name="store" /></span>
          <span className="stat-card__label">عدد الموردين</span>
          <span className="stat-card__value">{s.suppliers}</span>
        </div>
        <div className="card stat-card accent-success">
          <span className="stat-card__icon"><Icon name="tag" /></span>
          <span className="stat-card__label">عروض معتمدة</span>
          <span className="stat-card__value">{s.approvedOffers}</span>
        </div>
        <div className="card stat-card accent-gold">
          <span className="stat-card__icon"><Icon name="receipt" /></span>
          <span className="stat-card__label">إجمالي الطلبات</span>
          <span className="stat-card__value">{s.totalOrders}</span>
        </div>
        <div className="card stat-card accent-success">
          <span className="stat-card__icon"><Icon name="banknote" /></span>
          <span className="stat-card__label">قيمة الطلبات المكتملة (حسب المستلم)</span>
          <span className="stat-card__value" data-testid="completed-value">
            {formatMoney(s.completedValue)}
          </span>
        </div>
        <div className="card stat-card accent-danger">
          <span className="stat-card__icon"><Icon name="alert" /></span>
          <span className="stat-card__label">طلبات اتسلمت بعجز</span>
          <span className="stat-card__value" data-testid="shortage-count">
            {s.shortageOrders}
          </span>
        </div>
      </div>

      <div className="grid three">
        <div className="card">
          <h3>حسابات مستنية المراجعة</h3>
          <p className="stat-card__value">{s.pendingAccounts}</p>
          <Link to="/admin/accounts" className="btn btn-primary btn-sm">
            راجع الحسابات
          </Link>
        </div>
        <div className="card">
          <h3>عروض مستنية الموافقة</h3>
          <p className="stat-card__value">{s.pendingOffers}</p>
          {s.pendingPriceChanges ? <p className="small">+ {s.pendingPriceChanges.toLocaleString('ar-EG')} تعديل سعر</p> : null}
          <Link to="/admin/offers" className="btn btn-primary btn-sm">
            راجع العروض
          </Link>
        </div>
        <div className="card">
          <h3>طلبات بعجز</h3>
          <p className="stat-card__value">{s.shortageOrders}</p>
          <Link to="/admin/shortages" className="btn btn-outline btn-sm">
            شوف التفاصيل
          </Link>
        </div>
      </div>
    </div>
  );
}
