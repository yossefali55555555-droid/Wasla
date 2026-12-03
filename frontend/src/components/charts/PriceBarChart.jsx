import { formatMoney } from '../../utils/format.js';

/**
 * Pure-CSS horizontal bar chart of every offer's price for one master item.
 * Bar length is proportional to price / highest price. No chart library.
 */
export default function PriceBarChart({ item }) {
  const minPrice = item.cheapest?.price;
  const maxPrice = item.priciest?.price;
  const showExtremes = item.comparable && minPrice !== maxPrice;

  return (
    <div className="bar-chart" role="img" aria-label={`مقارنة أسعار ${item.itemName}`}>
      {item.bars.map((bar) => {
        let tone = '';
        if (showExtremes && bar.price === minPrice) tone = 'cheap';
        else if (showExtremes && bar.price === maxPrice) tone = 'pricey';
        return (
          <div className="bar-row" key={bar.offerId}>
            <span className="bar-row__label" title={bar.supplierName}>
              {bar.supplierName} <span className="muted xsmall">({bar.classType})</span>
            </span>
            <div className="bar-row__track">
              <div className={`bar-row__fill ${tone}`} style={{ width: `${bar.percent}%` }} />
              <span className="bar-row__value">{formatMoney(bar.price)}</span>
            </div>
          </div>
        );
      })}
      <div className="bar-row">
        <span className="bar-row__label muted">المتوسط</span>
        <div className="bar-row__track">
          <div
            className="bar-row__fill"
            style={{
              width: `${maxPrice ? Math.max(4, Math.round((item.average.price / maxPrice) * 100)) : 0}%`,
              opacity: 0.45
            }}
          />
          <span className="bar-row__value">{formatMoney(item.average.price)}</span>
        </div>
      </div>
    </div>
  );
}
