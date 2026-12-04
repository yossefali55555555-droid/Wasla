import { PriceBadges } from '../common/Feedback.jsx';
import { formatMoney, formatKm } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';

/** Approved offer as seen by a contractor while browsing. */
export default function OfferCard({ offer, onOrder, showDistance }) {
  return (
    <article className="card offer-card" data-testid="offer-card">
      <div className="offer-card__top">
        <div style={{ minWidth: 0 }}>
          <span className="offer-card__cat">
            {offer.categoryIcon} {offer.categoryName}
          </span>
          <h3 className="offer-card__title">{offer.itemName}</h3>
        </div>
        <span className="badge badge-class" title="فئة الجودة">
          فئة {offer.classType}
        </span>
      </div>

      <PriceBadges badges={offer.badges} />

      <div className="offer-card__price">
        {formatMoney(offer.price)} <small>/ {offer.unit}</small>
      </div>

      <div className="offer-card__meta">
        <span>
          <Icon name="store" size={16} /> <span><strong>{offer.supplier.company || offer.supplier.name}</strong>
          {offer.supplier.company ? <span className="muted"> — {offer.supplier.name}</span> : null}</span>
        </span>
        <span><Icon name="clipboard" size={16} /> الخامة: {offer.material}</span>
        {offer.supplier.address ? <span><Icon name="pin" size={16} /> {offer.supplier.address}</span> : null}
        {showDistance && typeof offer.distanceKm === 'number' ? (
          <span className="distance" data-testid="offer-distance">
            <Icon name="locate" size={16} /> {formatKm(offer.distanceKm)}
          </span>
        ) : null}
        {offer.description ? <span className="small">{offer.description}</span> : null}
      </div>

      <button type="button" className="btn btn-cta btn-block mt-2" onClick={() => onOrder(offer)} data-testid="order-button">
        <Icon name="cart" size={18} /> اطلب دلوقتي
      </button>
    </article>
  );
}
