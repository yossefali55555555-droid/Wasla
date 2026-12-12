import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { catalogService, offerService } from '../../services/offers.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import PriceAnalysis from '../../components/offers/PriceAnalysis.jsx';

/** تحليل العروض: price comparison per product, on its own page. */
export default function OfferAnalysis() {
  useDocumentTitle('تحليل العروض');
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const categories = useAsync(() => catalogService.categories(), []);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const load = () => {
    setError(null);
    setResult(null);
    offerService
      .browse(category ? { category } : {})
      .then(setResult)
      .catch(setError);
  };
  useEffect(load, [category]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="container stack" data-testid="offer-analysis-page">
      <div className="row-between">
        <div>
          <h1 className="mb-0">تحليل العروض</h1>
          <p className="muted mb-0">لكل منتج: أرخص وأغلى عرض، والمتوسط، والفرق بين الموردين.</p>
        </div>
        <Link to={`/contractor/browse${category ? `?category=${category}` : ''}`} className="btn btn-outline">
          رجوع للعروض
        </Link>
      </div>

      <div className="chip-tabs" role="tablist" aria-label="الأقسام">
        <button type="button" role="tab" aria-selected={!category} className={`chip-tab${!category ? ' is-active' : ''}`} onClick={() => setParams({})}>
          الكل
        </button>
        {(categories.data || []).map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={category === c.id} className={`chip-tab${category === c.id ? ' is-active' : ''}`} onClick={() => setParams({ category: c.id })}>
            {c.name}
          </button>
        ))}
      </div>

      {error ? <ErrorState error={error} onRetry={load} /> : null}
      {!result && !error ? <Loading text="بنحلل العروض…" /> : null}
      {result ? <PriceAnalysis analysis={result.analysis} locationActive={false} /> : null}
    </div>
  );
}
