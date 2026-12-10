import { PriceBadges } from '../common/Feedback.jsx';
import { formatKm } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';
import FounderBadge from './FounderBadge.jsx';
import SupplierRating from './SupplierRating.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import Money from '../common/Money.jsx';
import ProductThumb from '../common/ProductThumb.jsx';
import DeliveryInfo from './DeliveryInfo.jsx';

/** Approved offer as seen by a contractor while browsing. */
export default function OfferCard({ offer, onOrder, showDistance }) {
  const cart = useCart();
  const toast = useToast();
  const inCart = cart.has(offer.id);

  const addToCart = () => {
    const result = cart.add(offer, 1);
    if (result === 'full') toast.error('السلة فيها ٣٠ منتج من المورد ده، ودي أقصى عدد للطلب الواحد.');
    else if (result === 'updated') toast.success(`زوّدنا ${offer.itemName} في السلة.`);
    else toast.success(`اتضاف ${offer.itemName} للسلة.`);
  };

  return (
    <article className="card offer-card" data-testid="offer-card">
      <div className="offer-card__top">
        <ProductThumb imageId={offer.imageId} name={offer.itemName} size={56} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <span className="offer-card__cat">
            {offer.categoryIcon} {offer.categoryName}
          </span>
          <h3 className="offer-card__title">{offer.itemName}</h3>
          {offer.brand ? <span className="brand-tag">ماركة {offer.brand}</span> : null}
        </div>
        <span className="badge badge-class" title="فئة الجودة">
          فئة {offer.classType}
        </span>
      </div>

      <PriceBadges badges={offer.badges} />

      <div className="offer-card__price">
        <Money value={offer.price} /> <small>/ {offer.unit}</small>
      </div>

      <div className="offer-card__meta">
        <span>
          <Icon name="store" size={16} /> <span><strong>{offer.supplier.company || offer.supplier.name}</strong>
          {offer.supplier.company ? <span className="muted"> — {offer.supplier.name}</span> : null}</span>
          <FounderBadge show={offer.supplier.founder} />
        </span>
        <span>
          <SupplierRating rating={offer.supplier.rating} />
        </span>
        <span><Icon name="clipboard" size={16} /> الخامة: {offer.material}</span>
        <DeliveryInfo delivery={offer.supplier.delivery} estimate={offer.transportEstimate} />
        {offer.supplier.address ? <span><Icon name="pin" size={16} /> {offer.supplier.address}</span> : null}
        {showDistance && typeof offer.distanceKm === 'number' ? (
          <span className="distance" data-testid="offer-distance">
            <Icon name="locate" size={16} /> {formatKm(offer.distanceKm)}
          </span>
        ) : null}
        {offer.description ? <span className="small">{offer.description}</span> : null}
      </div>

      <div className="offer-card__actions mt-2">
        <button type="button" className="btn btn-cta" onClick={() => onOrder(offer)} data-testid="order-button">
          اطلب دلوقتي
        </button>
        {cart.enabled ? (
          <button
            type="button"
            className={`btn ${inCart ? 'btn-success' : 'btn-outline'}`}
            onClick={addToCart}
            data-testid="add-to-cart"
            aria-label={inCart ? `زوّد ${offer.itemName} في السلة` : `ضيف ${offer.itemName} للسلة`}
          >
            <Icon name={inCart ? 'check' : 'cart'} size={18} /> {inCart ? 'في السلة' : 'ضيف للسلة'}
          </button>
        ) : null}
      </div>
    </article>
  );
}
