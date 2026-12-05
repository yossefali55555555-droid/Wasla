import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { offerService } from '../../services/offers.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, EmptyState } from '../../components/common/Feedback.jsx';
import OrderCard from '../../components/orders/OrderCard.jsx';
import { formatMoney, formatQty } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';
import { ratingPercent } from '../../components/offers/SupplierRating.jsx';

export default function SupplierDashboard() {
  useDocumentTitle('لوحة المورد');
  const { user } = useAuth();
  const summary = useAsync(() => offerService.supplierSummary(), []);
  const pending = useAsync(() => orderService.list('pending'), []);

  const missingProfile = !user.location || !user.paymentNumber;

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>أهلًا {user.name}</h1>
          <p>{user.company || 'لوحة المورد'} — تابع عروضك وطلباتك من هنا.</p>
        </div>
        <Link to="/supplier/offers" className="btn btn-cta">
          <Icon name="plus" size={18} /> ضيف عرض جديد
        </Link>
      </div>

      {missingProfile ? (
        <div className="alert alert-warning mb-4">
          بيانات حسابك ناقصة (المكان أو رقم الدفع). <Link to="/profile">كمّلها من هنا</Link> علشان تقدر تضيف عروض.
        </div>
      ) : null}

      {summary.loading && !summary.data ? <Loading /> : null}
      {summary.error ? <ErrorState error={summary.error} onRetry={summary.reload} /> : null}
      {summary.data ? (
        <div className="stats-grid">
          <div className="card stat-card accent-gold">
            <span className="stat-card__icon"><Icon name="inbox" /></span>
            <span className="stat-card__label">طلبات مستنية ردّك</span>
            <span className="stat-card__value">{summary.data.orders.pending}</span>
          </div>
          <div className="card stat-card accent-sky">
            <span className="stat-card__icon"><Icon name="truck" /></span>
            <span className="stat-card__label">طلبات في الطريق</span>
            <span className="stat-card__value">{summary.data.orders.confirmed}</span>
          </div>
          <div className="card stat-card accent-success">
            <span className="stat-card__icon"><Icon name="banknote" /></span>
            <span className="stat-card__label">قيمة الطلبات المستلمة</span>
            <span className="stat-card__value">{formatMoney(summary.data.completedValue)}</span>
          </div>
          <div className="card stat-card accent-blue">
            <span className="stat-card__icon"><Icon name="checkCircle" /></span>
            <span className="stat-card__label">عروض معتمدة</span>
            <span className="stat-card__value">{summary.data.offers.approved}</span>
          </div>
          <div className="card stat-card accent-gold">
            <span className="stat-card__icon"><Icon name="clock" /></span>
            <span className="stat-card__label">عروض مستنية الموافقة</span>
            <span className="stat-card__value">{summary.data.offers.pending}</span>
          </div>
          <div className="card stat-card accent-danger">
            <span className="stat-card__icon"><Icon name="box" /></span>
            <span className="stat-card__label">طلبات اتسلمت</span>
            <span className="stat-card__value">{summary.data.orders.completed}</span>
          </div>
        </div>
      ) : null}

      {summary.data?.rating ? <RatingCard rating={summary.data.rating} minimum={summary.data.ratingMinimum || 3} /> : null}

      <section className="section">
        <div className="section-title">
          <h2>طلبات جديدة مستنية ردّك</h2>
          <Link to="/supplier/orders">كل الطلبات</Link>
        </div>
        {pending.loading && !pending.data ? <Loading /> : null}
        {pending.error ? <ErrorState error={pending.error} onRetry={pending.reload} /> : null}
        {pending.data && pending.data.length === 0 ? (
          <EmptyState icon="inbox" title="مفيش طلبات جديدة">
            أول ما مقاول يطلب من عروضك هيظهر الطلب هنا وهيوصلك إشعار.
          </EmptyState>
        ) : null}
        {pending.data && pending.data.length > 0 ? (
          <div className="offer-grid">
            {pending.data.slice(0, 6).map((order) => (
              <OrderCard key={order.id} order={order} viewerRole="supplier" />
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function RatingCard({ rating, minimum }) {
  const rows = [
    { label: 'تسليم كامل', value: rating.fullDeliveryRate, hint: 'طلبات اتسلمت من غير عجز' },
    { label: 'قيمة اللي اتسلم', value: rating.fulfillmentRate, hint: 'الفواتير النهائية من قيمة الطلبات' },
    { label: 'في الميعاد', value: rating.onTimeRate, hint: 'اتسلمت لحد الميعاد اللي حددته + ٣ ساعات' },
    { label: 'قبول الطلبات', value: rating.acceptanceRate, hint: 'طلبات أكدتها من اللي رديت عليها' }
  ];
  const tips = [];
  if (rating.fullDeliveryRate !== null && rating.fullDeliveryRate < 0.9) tips.push('راجع الكمية قبل ما العربية تطلع: كل عجز بينزّل تقييمك.');
  if (rating.onTimeRate !== null && rating.onTimeRate < 0.9) tips.push('حدد ميعاد تسليم تقدر تلتزم بيه فعلًا.');
  if (rating.acceptanceRate !== null && rating.acceptanceRate < 0.8) tips.push('وقّف العروض اللي مش متوفرة بدل ما ترفض طلباتها.');
  return (
    <section className="card mt-4" data-testid="rating-card">
      <h2>تقييمك على وصلة</h2>
      <div className="rating-card">
        <div className="rating-card__score">
          <Icon name="star" size={36} />
          {rating.score !== null ? rating.score.toLocaleString('ar-EG', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'}
        </div>
        <p className="muted mb-0">
          {rating.score !== null
            ? `من ٥، محسوب من ${formatQty(rating.completedOrders)} طلب اتسلم. المقاولين بيشوفوه جنب كل عرض ليك، وبيقدروا يرتّبوا العروض بيه.`
            : `التقييم بيظهر بعد ${formatQty(minimum)} طلبات تتسلم. لحد دلوقتي اتسلم ${formatQty(rating.completedOrders)}، وعروضك ظاهرة بعلامة «مورد جديد».`}
          {rating.medianResponseHours !== null && rating.medianResponseHours !== undefined
            ? ` بتأكد الطلبات في حوالي ${formatQty(rating.medianResponseHours)} ساعة.`
            : ''}
        </p>
      </div>
      <div className="rating-bars mt-4">
        {rows.map((r) => (
          <div className="rating-bar" key={r.label} title={r.hint}>
            <span>{r.label}</span>
            <span className="rating-bar__track">
              <span className="rating-bar__fill" style={{ width: `${Math.round((r.value ?? 0) * 100)}%` }} />
            </span>
            <span className="rating-bar__value">{ratingPercent(r.value)}</span>
          </div>
        ))}
      </div>
      {tips.length ? (
        <ul className="small mt-3 mb-0">
          {tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      ) : null}
      <p className="xsmall muted mt-3 mb-0">التقييم بيتحسب أوتوماتيك من الاستلامات الموقّعة على وصلة: محدش يقدر يكتب تقييم بإيده.</p>
    </section>
  );
}
