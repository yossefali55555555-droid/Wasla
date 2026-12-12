import Icon from '../common/Icon.jsx';
import { deliveryTexts } from '../../utils/delivery.js';

/** Supplier's lead time, and a note that Wasla prices the transport. */
export default function DeliveryInfo({ delivery, compact = false }) {
  const t = deliveryTexts(delivery);
  if (compact) {
    return (
      <span className="delivery-info delivery-info--compact">
        <Icon name="truck" size={14} /> {t.known ? `${t.lead}. ${t.transport}` : t.transport}
      </span>
    );
  }
  return (
    <span className="delivery-info" data-testid="delivery-info">
      <Icon name="truck" size={16} />
      <span>
        {t.known ? <strong>{t.lead}</strong> : null}
        {t.known ? <br /> : null}
        <span className="muted">{t.transport}</span>
      </span>
    </span>
  );
}
