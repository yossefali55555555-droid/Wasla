import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Loading, ErrorState, EmptyState, Spinner } from '../components/common/Feedback.jsx';
import WhatsappOrderButton from '../components/common/WhatsappOrderButton.jsx';
import Icon from '../components/common/Icon.jsx';
import Money from '../components/common/Money.jsx';
import ProductThumb from '../components/common/ProductThumb.jsx';
import SupplierRating from '../components/offers/SupplierRating.jsx';
import DeliveryInfo from '../components/offers/DeliveryInfo.jsx';
import { formatQty } from '../utils/format.js';

const DESCRIPTION = 'كل منتجات وصلة بأسعار الموردين: حديد وأسمنت ورمل وزلط وطوب. قارن الأسعار والماركات وميعاد التسليم والنقل قبل ما تطلب.';

/**
 * Public catalog: anyone can look at every product and every supplier's
 * price, brand, rating, lead time and transport. Supplier names stay hidden
 * until sign-in, and ordering needs an account (or WhatsApp).
 */
export default function PublicCatalog() {
  const { user } = useAuth();
  useDocumentTitle('منتجات وأسعار الموردين');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [site, setSite] = useState(null);
  const [locating, setLocating] = useState(false);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [open, setOpen] = useState(null);

  const load = (where = site) => {
    setError(null);
    api
      .get('/public/catalog', where ? { lat: where.lat, lng: where.lng } : {})
      .then(setData)
      .catch(setError);
  };
  useEffect(() => {
    load(null);
    const meta = document.querySelector('meta[name="description"]');
    const before = meta?.getAttribute('content');
    meta?.setAttribute('content', DESCRIPTION);
    return () => {
      if (meta && before) meta.setAttribute('content', before);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const where = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setSite(where);
        setLocating(false);
        load(where);
      },
      () => setLocating(false),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
    );
  };

  const categories = useMemo(() => {
    if (!data) return [];
    const term = q.trim();
    return data.categories
      .filter((c) => !cat || c.id === cat)
      .map((c) => ({
        ...c,
        items: term ? c.items.filter((i) => i.name.includes(term) || c.name.includes(term) || i.brands.some((b) => b.includes(term))) : c.items
      }))
      .filter((c) => c.items.length);
  }, [data, q, cat]);

  if (error && !data) return <div className="container"><ErrorState error={error} onRetry={() => load()} /></div>;
  if (!data) return <div className="container"><Loading label="بنجهّز المنتجات" /></div>;

  const isContractor = user?.role === 'contractor';

  return (
    <div className="container stack catalog-page" data-testid="public-catalog">
      <header className="catalog-hero">
        <div>
          <h1>المنتجات وأسعار الموردين</h1>
          <p className="muted mb-0">
            كل مورد بسعره وماركته وميعاد تسليمه وتكلفة النقل. بتقارن قبل ما تطلب، وبتدفع على اللي استلمته بس.{' '}
            <Link to="/guarantee">إزاي؟</Link>
          </p>
        </div>
        <div className="btn-group">
          <button type="button" className="btn btn-outline" onClick={locate} disabled={locating} data-testid="catalog-locate">
            {locating ? <Spinner small /> : <Icon name="locate" size={18} />} {site ? 'النقل محسوب لموقعك' : 'احسب النقل لموقعي'}
          </button>
          <Link to="/calculator" className="btn btn-outline">
            <Icon name="clipboard" size={18} /> احسب كمياتك
          </Link>
        </div>
      </header>

      <div className="catalog-tools">
        <label className="sr-only" htmlFor="catalog-q">دوّر على منتج أو ماركة</label>
        <input id="catalog-q" className="input" type="search" placeholder="دوّر: حديد، أسمنت، عز…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="chip-tabs" role="tablist" aria-label="الأقسام">
          <button type="button" role="tab" aria-selected={!cat} className={`chip-tab${!cat ? ' is-active' : ''}`} onClick={() => setCat('')}>
            الكل
          </button>
          {data.categories.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={`chip-tab${cat === c.id ? ' is-active' : ''}`} onClick={() => setCat(c.id)}>
              {c.icon} {c.name}
            </button>
          ))}
        </div>
      </div>

      {categories.length === 0 ? (
        <EmptyState icon="search" title={q ? 'مفيش منتج بالاسم ده' : 'لسه مفيش عروض'}>
          {q ? 'جرّب كلمة تانية، أو اطلب على واتساب وإحنا نجيبهولك.' : 'أول ما الموردين يضيفوا أسعارهم هتلاقيها هنا.'}
        </EmptyState>
      ) : (
        categories.map((c) => (
          <section key={c.id} className="stack-sm" aria-labelledby={`cat-${c.id}`}>
            <h2 id={`cat-${c.id}`} className="h3 mb-0">
              {c.icon} {c.name}
            </h2>
            <div className="catalog-grid">
              {c.items.map((i) => (
                <ProductCard key={i.id} item={i} categoryId={c.id} expanded={open === i.id} onToggle={() => setOpen(open === i.id ? null : i.id)} located={Boolean(site)} isContractor={isContractor} signedIn={Boolean(user)} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function ProductCard({ item, categoryId, expanded, onToggle, located, isContractor, signedIn }) {
  const cheapest = item.offers[0];
  const count = item.offers.length;
  return (
    <article className="card catalog-card" data-testid="catalog-card">
      <div className="catalog-card__head">
        <ProductThumb imageId={item.imageId} name={item.name} size={72} />
        <div className="catalog-card__title">
          <h3 className="mb-0">{item.name}</h3>
          <div className="small muted">
            {formatQty(count)} {count === 1 ? 'مورد' : 'موردين'}، للـ{item.unit}
          </div>
          {item.brands.length ? (
            <div className="catalog-card__brands">
              {item.brands.slice(0, 4).map((b) => (
                <span key={b} className="brand-tag">
                  {b}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="catalog-card__price">
        <span className="muted small">{count > 1 ? 'يبدأ من' : 'السعر'}</span>
        <span className="money-final">
          <Money value={cheapest.price} />
        </span>
      </div>
      <DeliveryInfo compact delivery={cheapest.delivery} estimate={cheapest.transportEstimate} />

      <button type="button" className="btn btn-ghost btn-sm catalog-card__toggle" aria-expanded={expanded} onClick={onToggle}>
        <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={16} /> {expanded ? 'اقفل العروض' : `قارن ${count === 1 ? 'العرض' : `الـ${formatQty(count)} عروض`}`}
      </button>

      {expanded ? (
        <ol className="catalog-offers">
          {item.offers.map((o, idx) => (
            <li key={o.id} className="catalog-offer">
              <div className="row-between">
                <strong>مورد {formatQty(idx + 1)}</strong>
                <span className="bold">
                  <Money value={o.price} /> <span className="xsmall muted">/ {o.unit}</span>
                </span>
              </div>
              <div className="xsmall muted">
                فئة {o.classType}
                {o.brand ? `، ماركة ${o.brand}` : ''}
                {o.material && o.material !== item.name ? `، ${o.material}` : ''}
                {typeof o.distanceKm === 'number' ? `، على بعد ${formatQty(o.distanceKm)} كم` : ''}
              </div>
              <SupplierRating rating={o.rating} compact />
              <DeliveryInfo compact delivery={o.delivery} estimate={o.transportEstimate} />
            </li>
          ))}
          {!located && item.offers.some((o) => o.delivery?.perKm) ? <li className="xsmall muted">دوس «احسب النقل لموقعي» فوق عشان تشوف النقل بالمسافة.</li> : null}
        </ol>
      ) : null}

      <div className="catalog-card__actions">
        {isContractor ? (
          <Link className="btn btn-cta btn-sm" to={`/contractor/browse?category=${categoryId}&masterItem=${item.id}`}>
            اطلب من وصلة
          </Link>
        ) : signedIn ? null : (
          <Link className="btn btn-cta btn-sm" to="/register?role=contractor">
            سجّل واطلب
          </Link>
        )}
        <WhatsappOrderButton
          source="catalog"
          label="اطلب على واتساب"
          className="btn btn-success btn-sm"
          intro={'السلام عليكم 👋\nشفت المنتج ده على *وصلة* وعايز أطلب'}
          lines={[{ name: item.name, quantity: 0, unit: item.unit, masterItemId: item.id, priceRange: { min: cheapest.price, max: item.offers[item.offers.length - 1].price } }]}
        />
      </div>
    </article>
  );
}
