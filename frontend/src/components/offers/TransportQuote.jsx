import Icon from '../common/Icon.jsx';
import Money from '../common/Money.jsx';
import { Spinner } from '../common/Feedback.jsx';
import { quoteDetails } from '../../utils/delivery.js';

/** One supplier's transport price from Wasla, before ordering. */
export default function TransportQuote({ quote, loading, needsSite = false }) {
  if (needsSite) {
    return (
      <span className="delivery-info delivery-info--compact muted">
        <Icon name="truck" size={14} /> حدد مكان التسليم وهنحسبلك النقل
      </span>
    );
  }
  if (loading && !quote) return <Spinner small label="بنحسب النقل" />;
  if (!quote || quote.amount === null) return null;
  return (
    <div className="transport-quote" data-testid="transport-quote">
      <div className="row-between">
        <span>
          <Icon name="truck" size={16} /> النقل <span className="muted small">(بتدفعه للسواق)</span>
        </span>
        <strong>
          <Money value={quote.amount} />
        </strong>
      </div>
      <span className="xsmall muted">{quoteDetails(quote)}. سعر وصلة الثابت، ومش بيتغير بعد الطلب.</span>
    </div>
  );
}
