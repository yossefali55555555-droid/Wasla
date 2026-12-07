import PriceBarChart from '../charts/PriceBarChart.jsx';
import { formatKm } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';
import Money from '../common/Money.jsx';

/**
 * Price comparison section. It is ALWAYS rendered: when nothing can be
 * compared it explains why instead of disappearing.
 */
export default function PriceAnalysis({ analysis, locationActive }) {
  const items = analysis?.items || [];
  const comparable = items.filter((item) => item.comparable);
  const single = items.filter((item) => !item.comparable);

  return (
    <section className="section" aria-labelledby="analysis-title" data-testid="price-analysis">
      <div className="section-title">
        <h2 id="analysis-title">تحليل ومقارنة الأسعار</h2>
        <span className="muted small">{comparable.length} منتج ينفع يتقارن</span>
      </div>

      {comparable.length === 0 ? (
        <div className="empty-state" data-testid="analysis-empty">
          <div className="empty-state__icon" aria-hidden="true">
            <Icon name="scale" size={24} />
          </div>
          <h3>مفيش مقارنة متاحة دلوقتي</h3>
          <p>
            {analysis?.summaryMessage ||
              'المقارنة بتظهر لما يكون فيه منتج واحد على الأقل متاح من موردين اتنين أو أكتر.'}
          </p>
          {single.length > 0 ? (
            <ul className="list-plain small">
              {single.slice(0, 6).map((item) => (
                <li key={item.masterItemId}>
                  {item.categoryIcon} <strong>{item.itemName}</strong>: {item.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <div className="stack">
          {comparable.map((item) => (
            <article className="analysis-item" key={item.masterItemId} data-testid="analysis-item">
              <div className="row-between">
                <h3 className="mb-0">
                  {item.categoryIcon} {item.itemName} <span className="muted small">/ {item.unit}</span>
                </h3>
                <span className="muted small">
                  {item.offerCount} عرض من {item.supplierCount} مورد
                </span>
              </div>

              {item.reason ? <div className="alert alert-info mt-2">{item.reason}</div> : null}

              <div className="analysis-cards">
                <div className="analysis-card cheapest">
                  <div className="analysis-card__label"><Icon name="trendDown" size={16} /> أرخص عرض</div>
                  <div className="analysis-card__price"><Money value={item.cheapest.price} /></div>
                  <div className="analysis-card__meta">
                    {item.itemName} — {item.cheapest.supplierName}
                  </div>
                </div>
                <div className="analysis-card priciest">
                  <div className="analysis-card__label"><Icon name="trendUp" size={16} /> أغلى عرض</div>
                  <div className="analysis-card__price"><Money value={item.priciest.price} /></div>
                  <div className="analysis-card__meta">
                    {item.itemName} — {item.priciest.supplierName}
                  </div>
                </div>
                <div className="analysis-card average">
                  <div className="analysis-card__label"><Icon name="scale" size={16} /> متوسط السعر</div>
                  <div className="analysis-card__price"><Money value={item.average.price} /></div>
                  <div className="analysis-card__meta">
                    {item.itemName} — متوسط {item.average.offerCount} عرض من {item.average.supplierCount} مورد
                  </div>
                </div>
              </div>

              {locationActive && (item.nearest || item.bestValue) ? (
                <div className="chip-list mb-3">
                  {item.nearest ? (
                    <span className="badge badge-nearest">
                      <Icon name="pin" size={14} /> الأقرب: {item.nearest.supplierName} ({formatKm(item.nearest.distanceKm)})
                    </span>
                  ) : null}
                  {item.bestValue ? (
                    <span className="badge badge-bestValue">
                      <Icon name="star" size={14} /> أفضل قيمة: {item.bestValue.supplierName} — <Money value={item.bestValue.price} />
                    </span>
                  ) : null}
                </div>
              ) : null}

              <PriceBarChart item={item} />
            </article>
          ))}

          {single.length > 0 ? (
            <div className="alert alert-info">
              منتجات مش داخلة في المقارنة لأنها من مورد واحد بس: {single.map((item) => item.itemName).join('، ')}.
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
