import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Loading, ErrorState, EmptyState } from '../components/common/Feedback.jsx';
import Icon from '../components/common/Icon.jsx';
import Money from '../components/common/Money.jsx';
import ProductThumb from '../components/common/ProductThumb.jsx';
import PriceBarChart from '../components/charts/PriceBarChart.jsx';
import { formatQty } from '../utils/format.js';

const DESCRIPTION = 'أسعار الحديد والأسمنت ومواد البناء النهارده في مصر: مقارنة أسعار موردين وصلة لكل منتج، الأرخص والمتوسط والأغلى والفرق بينهم.';

/**
 * Today's prices as a real comparison (like تحليل العروض), for anyone:
 * per product, cheapest / average / priciest and every supplier's price on
 * a bar chart. Supplier names stay hidden ("مورد ١…"). Only products with
 * two suppliers or more, so no single supplier's price stands alone here.
 */
export default function PublicPrices() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync(() => api.get('/public/catalog'), []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  useDocumentTitle('أسعار مواد البناء النهارده');

  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    const before = meta?.getAttribute('content');
    meta?.setAttribute('content', DESCRIPTION);
    return () => {
      if (meta && before) meta.setAttribute('content', before);
    };
  }, []);

  const groups = useMemo(() => {
    if (!data) return [];
    const term = q.trim();
    return data.categories
      .map((c) => ({
        ...c,
        items: c.items
          .filter((i) => (i.supplierCount ?? i.offers.length) >= 2)
          .filter((i) => !term || i.name.includes(term) || c.name.includes(term) || i.brands.some((b) => b.includes(term)))
          .map(toAnalysis)
      }))
      .filter((c) => c.items.length && (!cat || c.id === cat));
  }, [data, q, cat]);
  const allCats = useMemo(() => (data ? data.categories.filter((c) => c.items.some((i) => (i.supplierCount ?? i.offers.length) >= 2)) : []), [data]);

  const updated = data
    ? new Date(data.updatedAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
    : '';
  const shareUrl = `${window.location.origin}/prices`;
  const shareText = `أسعار الحديد والأسمنت ومواد البناء النهارده من موردين وصلة:\n${shareUrl}`;

  return (
    <div className="container stack prices-page" data-testid="public-prices">
      <header className="prices-hero">
        <div>
          <h1>أسعار مواد البناء النهارده</h1>
          <p className="muted mb-0">
            مقارنة أسعار الموردين على وصلة لكل منتج: الأرخص والمتوسط والأغلى، والفرق بينهم.
            {updated ? <span className="nowrap"> آخر تحديث {updated}.</span> : null}
          </p>
        </div>
        {allCats.length ? (
          <div className="btn-group">
            <a className="btn btn-outline" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
              <Icon name="share" size={18} /> شارك الأسعار
            </a>
          </div>
        ) : null}
      </header>

      {loading && !data ? <Loading text="بنجيب أسعار النهارده…" /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}

      {data && !allCats.length ? (
        <EmptyState icon="scale" title="لسه مفيش أسعار تتقارن">
          المقارنة بتظهر لما يبقى المنتج متاح من موردين اتنين على الأقل.
        </EmptyState>
      ) : null}

      {allCats.length ? (
        <>
          <div className="catalog-tools">
            <label className="sr-only" htmlFor="prices-q">دوّر على منتج</label>
            <input id="prices-q" className="input" type="search" placeholder="دوّر: حديد، أسمنت، زلط…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="chip-tabs" role="tablist" aria-label="الأقسام">
              <button type="button" role="tab" aria-selected={!cat} className={`chip-tab${!cat ? ' is-active' : ''}`} onClick={() => setCat('')}>
                الكل
              </button>
              {allCats.map((c) => (
                <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={`chip-tab${cat === c.id ? ' is-active' : ''}`} onClick={() => setCat(c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          {groups.length === 0 ? (
            <EmptyState icon="search" title="مفيش منتج بالاسم ده">جرّب كلمة تانية.</EmptyState>
          ) : (
            groups.map((c) => (
              <section key={c.id} className="stack" aria-labelledby={`pc-${c.id}`}>
                <h2 id={`pc-${c.id}`} className="h3 mb-0">{c.name}</h2>
                {c.items.map((item) => (
                  <article key={item.id} className="card analysis-item" data-testid="price-item">
                    <div className="prices-item">
                      <ProductThumb imageId={item.imageId} name={item.itemName} size={56} />
                      <div>
                        <h3 className="mb-0">{item.itemName}</h3>
                        <span className="muted small">
                          للـ{item.unit}، {formatQty(item.supplierCount)} موردين
                          {item.spreadPct ? `، الفرق بين الأرخص والأغلى ${formatQty(item.spreadPct)}٪` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="analysis-cards">
                      <div className="analysis-card cheapest">
                        <div className="analysis-card__label">أرخص سعر</div>
                        <div className="analysis-card__price"><Money value={item.cheapest.price} /></div>
                      </div>
                      <div className="analysis-card average">
                        <div className="analysis-card__label">المتوسط</div>
                        <div className="analysis-card__price"><Money value={item.average.price} /></div>
                      </div>
                      <div className="analysis-card priciest">
                        <div className="analysis-card__label">أغلى سعر</div>
                        <div className="analysis-card__price"><Money value={item.priciest.price} /></div>
                      </div>
                    </div>
                    <PriceBarChart item={item} />
                  </article>
                ))}
              </section>
            ))
          )}

          <section className="card prices-cta">
            <div>
              <h2 className="h3 mb-0">{user?.role === 'contractor' ? 'اطلب بأحسن سعر' : 'عايز تطلب بالأسعار دي؟'}</h2>
              <p className="muted small mb-0">على وصلة بتشوف اسم كل مورد وتقييمه، وتطلب، وبتدفع على اللي استلمته بس.</p>
            </div>
            {user?.role === 'contractor' ? (
              <Link to="/contractor/browse" className="btn btn-cta">اتفرج على العروض</Link>
            ) : !user ? (
              <Link to="/register?role=contractor" className="btn btn-cta">سجّل كمقاول</Link>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}

/** Public catalog item → the shape PriceBarChart / analysis cards use. */
function toAnalysis(item) {
  const offers = item.offers; // sorted cheapest first by the API
  const prices = offers.map((o) => o.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const avg = prices.reduce((s, p) => s + p, 0) / prices.length;
  return {
    id: item.id,
    itemName: item.name,
    unit: item.unit,
    imageId: item.imageId,
    comparable: true,
    supplierCount: item.supplierCount ?? offers.length,
    spreadPct: min ? Math.round(((max - min) / min) * 100) : 0,
    cheapest: { price: min },
    priciest: { price: max },
    average: { price: Math.round(avg * 100) / 100 },
    bars: offers.map((o, idx) => ({
      offerId: o.id,
      supplierName: `مورد ${(o.supplierNo ?? idx + 1).toLocaleString('ar-EG')}${o.brand ? `، ${o.brand}` : ''}`,
      classType: o.classType,
      price: o.price,
      percent: max ? Math.max(4, Math.round((o.price / max) * 100)) : 0
    }))
  };
}
