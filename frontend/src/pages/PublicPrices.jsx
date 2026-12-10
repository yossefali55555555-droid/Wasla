import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Loading, ErrorState, EmptyState } from '../components/common/Feedback.jsx';
import WhatsappOrderButton from '../components/common/WhatsappOrderButton.jsx';
import Icon from '../components/common/Icon.jsx';
import Money from '../components/common/Money.jsx';
import ProductThumb from '../components/common/ProductThumb.jsx';

const DESCRIPTION = 'أسعار الحديد والأسمنت ومواد البناء النهارده في مصر من موردين وصلة: أقل سعر والمتوسط وأعلى سعر لكل منتج.';

/** Public "today's prices" page: no sign-in, shareable, indexable. */
export default function PublicPrices() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync(() => api.get('/public/prices'), []);
  const [q, setQ] = useState('');
  useDocumentTitle('أسعار مواد البناء النهارده');

  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    const before = meta?.getAttribute('content');
    meta?.setAttribute('content', DESCRIPTION);
    return () => {
      if (meta && before) meta.setAttribute('content', before);
    };
  }, []);

  const categories = useMemo(() => {
    const term = q.trim();
    if (!data) return [];
    if (!term) return data.categories;
    return data.categories.map((c) => ({ ...c, items: c.items.filter((i) => i.name.includes(term) || c.name.includes(term)) })).filter((c) => c.items.length);
  }, [data, q]);

  const updated = data
    ? new Date(data.updatedAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
    : '';
  // Ordering and sharing only make sense once there are prices to show.
  const hasPrices = Boolean(data?.categories?.length);
  const shareUrl = `${window.location.origin}/prices`;
  const shareText = `أسعار الحديد والأسمنت ومواد البناء النهارده من موردين وصلة:\n${shareUrl}`;

  return (
    <div className="container stack prices-page" data-testid="public-prices">
      <header className="prices-hero">
        <div>
          <h1>أسعار مواد البناء النهارده</h1>
          <p className="muted mb-0">
            من عروض الموردين على وصلة. لكل منتج: أقل سعر، والمتوسط، وأعلى سعر.
            {updated ? <span className="nowrap"> آخر تحديث {updated}.</span> : null}
          </p>
        </div>
        <div className="btn-group">
          {hasPrices ? <WhatsappOrderButton source="prices" intro={"السلام عليكم 👋\nشفت أسعار النهارده على *وصلة* وعايز أطلب"} /> : null}
          <Link to="/calculator" className="btn btn-outline">
            <Icon name="clipboard" size={18} /> احسب كمياتك
          </Link>
          {hasPrices ? (
            <a className="btn btn-outline" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
              <Icon name="share" size={18} /> شارك الأسعار
            </a>
          ) : null}
        </div>
      </header>

      <div className="field mb-0">
        <label htmlFor="prices-search" className="sr-only">
          دوّر على منتج
        </label>
        <input id="prices-search" className="input" placeholder="دوّر: حديد، أسمنت، طوب…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {loading && !data ? <Loading /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && categories.length === 0 ? (
        <EmptyState icon="tag" title={q ? 'مفيش منتج بالاسم ده' : 'لسه مفيش أسعار كفاية'}>
          {q ? 'جرّب كلمة تانية.' : `بنعرض سعر المنتج لما يبقى عليه عروض من ${data.minSuppliers.toLocaleString("ar-EG")} موردين على الأقل.`}
        </EmptyState>
      ) : null}

      {categories.map((c) => (
        <section key={c.id} className="card prices-group">
          <h2 className="h3">
            <span aria-hidden="true">{c.icon}</span> {c.name}
          </h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>أقل سعر</th>
                  <th>المتوسط</th>
                  <th>أعلى سعر</th>
                  <th>موردين</th>
                  <th>
                    <span className="sr-only">اطلب</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {c.items.map((i) => (
                  <tr key={i.id}>
                    <td className="bold">
                      <div className="prices-item">
                        <ProductThumb imageId={i.imageId} name={i.name} size={40} />
                        <div>
                          {i.name}
                          <div className="xsmall muted">للـ{i.unit}</div>
                        </div>
                      </div>
                    </td>
                    <td className="nowrap text-success bold"><Money value={i.min} /></td>
                    <td className="nowrap"><Money value={i.avg} /></td>
                    <td className="nowrap muted"><Money value={i.max} /></td>
                    <td>{i.suppliers.toLocaleString('ar-EG')}</td>
                    <td className="prices-order">
                      <WhatsappOrderButton
                        source="prices"
                        label="اطلب"
                        className="btn btn-success btn-sm"
                        intro={"السلام عليكم 👋\nشفت السعر على *وصلة* وعايز أطلب"}
                        lines={[{ name: i.name, quantity: 0, unit: i.unit, masterItemId: i.id, priceRange: { min: i.min, max: i.max } }]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {!user ? (
        <section className="card prices-cta">
          <div>
            <h2 className="mb-1">عايز تشتري بالأسعار دي؟</h2>
            <p className="muted mb-0">سجّل كمقاول ببلاش: قارن عروض الموردين، اطلب، وادفع على اللي وصلك بس.</p>
          </div>
          <div className="btn-group">
            <Link to="/register?role=contractor" className="btn btn-cta">
              سجّل كمقاول
            </Link>
            <Link to="/register?role=supplier" className="btn btn-outline">
              انت مورد؟ اعرض أسعارك
            </Link>
          </div>
        </section>
      ) : null}
      <p className="xsmall muted">الأسعار استرشادية من العروض المعروضة دلوقتي، وممكن تختلف حسب الكمية والمنطقة وميعاد التسليم.</p>
    </div>
  );
}
