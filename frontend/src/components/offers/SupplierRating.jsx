import Icon from '../common/Icon.jsx';
import { formatQty } from '../../utils/format.js';

const pct = (v) => (v === null || v === undefined ? '—' : `${formatQty(Math.round(v * 100))}٪`);

/**
 * Compact supplier rating: "★ ٤٫٦ · ٢٣ طلب اتسلم" or "مورد جديد".
 * The score comes only from Wasla's own delivery records.
 */
export default function SupplierRating({ rating, compact = false }) {
  if (!rating || rating.score === null || rating.score === undefined) {
    return (
      <span className="rating rating--new" title="المورد لسه مكملش ٣ طلبات اتسلمت، فمفيش تقييم كفاية." data-testid="supplier-rating">
        <Icon name="star" size={14} /> مورد جديد
        {rating?.completedOrders ? <span className="muted"> ({formatQty(rating.completedOrders)} طلب اتسلم)</span> : null}
      </span>
    );
  }
  const level = rating.score >= 4.5 ? 'top' : rating.score >= 3.5 ? 'good' : 'low';
  const details = `تسليم كامل ${pct(rating.fullDeliveryRate)}، في الميعاد ${pct(rating.onTimeRate)}، من ${formatQty(rating.completedOrders)} طلب اتسلم على وصلة`;
  return (
    <span className={`rating rating--${level}`} title={details} data-testid="supplier-rating">
      <Icon name="star" size={14} />
      <strong>{rating.score.toLocaleString('ar-EG', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</strong>
      {compact ? null : (
        <span className="muted">
          {' '}
          ({formatQty(rating.completedOrders)} طلب، تسليم كامل {pct(rating.fullDeliveryRate)})
        </span>
      )}
    </span>
  );
}

export { pct as ratingPercent };
