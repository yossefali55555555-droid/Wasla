import Icon from '../common/Icon.jsx';
import { deliveryTexts } from '../../utils/delivery.js';

/** "يوصل بكرة من التأكيد · النقل حوالي ٤٥٠ ج.م" for one supplier's offer. */
export default function DeliveryInfo({ delivery, estimate = null, compact = false }) {
  const t = deliveryTexts(delivery, estimate);
  if (compact) {
    return (
      <span className={`delivery-info delivery-info--compact${t.known ? '' : ' muted'}`}>
        <Icon name="truck" size={14} /> {t.known ? `${t.lead}، ${t.transport}` : t.transport}
      </span>
    );
  }
  return (
    <span className={`delivery-info${t.known ? '' : ' muted'}`} data-testid="delivery-info">
      <Icon name="truck" size={16} />
      <span>
        {t.known ? <strong>{t.lead}</strong> : null}
        {t.known ? <br /> : null}
        {t.transport}
        {t.known ? <span className="muted"> (منفصل عن سعر البضاعة)</span> : null}
      </span>
    </span>
  );
}
