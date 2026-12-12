import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatKm, formatQty } from '../../utils/format.js';
import ProductThumb from '../common/ProductThumb.jsx';
import Icon from '../common/Icon.jsx';

const BADGE_TEXT = { cheapest: 'الأرخص', nearest: 'الأقرب', bestValue: 'أفضل قيمة' };

/**
 * One offer as a product tile (photo, name, supplier, price). The "+" puts
 * one unit in the cart; tapping the tile opens the details and the order.
 */
export default function OfferCard({ offer, onOrder, showDistance }) {
  const cart = useCart();
  const toast = useToast();
  const inCart = cart.has(offer.id);
  const badge = (offer.badges || []).map((b) => BADGE_TEXT[b] || null).find(Boolean);
  const supplier = offer.supplier.company || offer.supplier.name;
  const score = offer.supplier.rating?.score;

  const addToCart = (event) => {
    event.stopPropagation();
    const result = cart.add(offer, 1);
    if (result === 'full') toast.error('السلة فيها ٣٠ منتج من المورد ده، ودي أقصى عدد للطلب الواحد.');
    else if (result === 'updated') toast.success(`زوّدنا ${offer.itemName} في السلة.`);
    else toast.success(`اتضاف ${offer.itemName} للسلة.`);
  };

  return (
    <article className="tile" data-testid="offer-card">
      <div className="tile__media">
        <ProductThumb imageId={offer.imageId} name={offer.itemName} fill />
        {badge ? <span className="tile__badge">{badge}</span> : null}
        <button
          type="button"
          className={`tile__add${inCart ? ' is-in' : ''}`}
          onClick={cart.enabled ? addToCart : () => onOrder(offer)}
          aria-label={cart.enabled ? (inCart ? `زوّد ${offer.itemName} في السلة` : `ضيف ${offer.itemName} للسلة`) : `اطلب ${offer.itemName}`}
          data-testid="add-to-cart"
        >
          <Icon name={inCart ? 'check' : 'plus'} size={20} />
        </button>
      </div>
      <button type="button" className="tile__body" onClick={() => onOrder(offer)} data-testid="order-button">
        <span className="tile__name">{offer.itemName}</span>
        <span className="tile__sub">
          {offer.brand ? `${offer.brand} · ` : ''}فئة {offer.classType}
        </span>
        <span className="tile__sub">
          {supplier}
          {typeof score === 'number' ? ` · ★ ${formatQty(score)}` : ''}
          {showDistance && typeof offer.distanceKm === 'number' ? ` · ${formatKm(offer.distanceKm)}` : ''}
        </span>
        <span className="tile__price">
          {formatQty(offer.price)} <small>ج.م</small>
        </span>
        <span className="tile__unit">لكل {offer.unit}</span>
      </button>
    </article>
  );
}
