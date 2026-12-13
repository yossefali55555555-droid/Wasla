import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Loading, ErrorState, EmptyState, Spinner } from '../components/common/Feedback.jsx';
import Icon from '../components/common/Icon.jsx';
import Modal from '../components/common/Modal.jsx';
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
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [cat, setCat] = useState(() => new URLSearchParams(window.location.search).get('category') || '');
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
              {c.name}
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
              {c.name}
            </h2>
            <div className="tile-grid">
              {c.items.map((i) => (
                <ProductTile key={i.id} item={i} onOpen={() => setOpen({ item: i, categoryId: c.id })} />
              ))}
            </div>
          </section>
        ))
      )}

      <Modal open={Boolean(open)} size="lg" title={open ? open.item.name : ''} onClose={() => setOpen(null)}>
        {open ? <ProductOffers item={open.item} categoryId={open.categoryId} located={Boolean(site)} isContractor={isContractor} signedIn={Boolean(user)} /> : null}
      </Modal>
    </div>
  );
}

function ProductTile({ item, onOpen }) {
  const cheapest = item.offers[0];
  const count = item.supplierCount ?? item.offers.length;
  return (
    <article className="tile" data-testid="catalog-card">
      <div className="tile__media">
        <ProductThumb imageId={item.imageId} name={item.name} fill />
        {count > 1 ? <span className="tile__badge">{formatQty(count)} موردين</span> : null}
        <button type="button" className="tile__add" onClick={onOpen} aria-label={`قارن عروض ${item.name}`}>
          <Icon name="plus" size={20} />
        </button>
      </div>
      <button type="button" className="tile__body" onClick={onOpen}>
        <span className="tile__name">{item.name}</span>
        <span className="tile__sub">{item.brands.length ? item.brands.slice(0, 2).join('، ') : `للـ${item.unit}`}</span>
        <span className="tile__price">
          {count > 1 ? <small>من </small> : null}
          {formatQty(cheapest.price)} <small>ج.م</small>
        </span>
        <span className="tile__unit">لكل {item.unit}</span>
      </button>
    </article>
  );
}

function ProductOffers({ item, categoryId, located, isContractor, signedIn }) {
  return (
    <div className="stack">
      <div className="order-product">
        <ProductThumb imageId={item.imageId} name={item.name} size={88} />
        <div className="order-product__info">
          <div className="order-product__price">
            {item.offers.length > 1 ? <span className="small muted">يبدأ من </span> : null}
            <Money value={item.offers[0].price} /> <span className="muted small">/ {item.unit}</span>
          </div>
          <div className="small muted">أسماء الموردين بتظهر بعد تسجيل الدخول.</div>
        </div>
      </div>
      <ol className="catalog-offers">
        {item.offers.map((o) => (
          <li key={o.id} className="catalog-offer">
            <div className="row-between">
              <strong>مورد {formatQty(o.supplierNo ?? 1)}</strong>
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
            <DeliveryInfo compact delivery={o.delivery} />
          </li>
        ))}
      </ol>
      {!located ? <p className="xsmall muted mb-0">النقل بتحسبه وصلة لما تحدد مكان التسليم والكمية وانت بتطلب.</p> : null}
      <div className="btn-group">
        {isContractor ? (
          <Link className="btn btn-cta" to={`/contractor/browse?category=${categoryId}&masterItem=${item.id}`}>
            اطلب من وصلة
          </Link>
        ) : signedIn ? null : (
          <Link className="btn btn-cta" to="/register?role=contractor">
            سجّل واطلب
          </Link>
        )}
      </div>
    </div>
  );
}
