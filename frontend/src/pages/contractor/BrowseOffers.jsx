import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { catalogService, offerService } from '../../services/offers.js';
import { Loading, ErrorState, EmptyState, Spinner } from '../../components/common/Feedback.jsx';
import OfferCard from '../../components/offers/OfferCard.jsx';
import PlaceOrderModal from '../../components/offers/PlaceOrderModal.jsx';
import NearestLocationModal from '../../components/maps/NearestLocationModal.jsx';
import Icon from '../../components/common/Icon.jsx';

const INITIAL_FILTERS = { category: '', masterItem: '', classType: '', minPrice: '', maxPrice: '', sort: 'price_asc' };

export default function BrowseOffers() {
  useDocumentTitle('تصفح العروض');
  const toast = useToast();
  const categories = useAsync(() => catalogService.categories(), []);
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    ...INITIAL_FILTERS,
    category: searchParams.get('category') || '',
    masterItem: searchParams.get('masterItem') || ''
  }));

  // Links from the assistant (?category=&masterItem=) preset the filters.
  useEffect(() => {
    const category = searchParams.get('category');
    const masterItem = searchParams.get('masterItem');
    if (category || masterItem) {
      setFilters((prev) => ({ ...prev, category: category || '', masterItem: masterItem || '' }));
    }
  }, [searchParams]);
  const [items, setItems] = useState([]);
  const [myLocation, setMyLocation] = useState(null);
  const [nearestOpen, setNearestOpen] = useState(false);
  const [orderOffer, setOrderOffer] = useState(null);
  const [brand, setBrand] = useState('');
  const [wide] = useState(() => window.matchMedia?.('(min-width: 900px)').matches ?? true);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!filters.category) {
      setItems([]);
      return;
    }
    catalogService
      .items(filters.category)
      .then(setItems)
      .catch(() => setItems([]));
  }, [filters.category]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = {
        category: filters.category,
        masterItem: filters.masterItem,
        classType: filters.classType,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        sort: filters.sort
      };
      if (filters.sort === 'nearest' && myLocation) {
        query.lat = myLocation.lat;
        query.lng = myLocation.lng;
      }
      const data = await offerService.browse(query);
      setResult(data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [filters, myLocation]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const setFilter = (key) => (event) => {
    const value = event.target.value;
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'category') next.masterItem = '';
      return next;
    });
  };

  const onSortChange = (event) => {
    const value = event.target.value;
    if (value === 'nearest' && !myLocation) {
      setNearestOpen(true);
      return;
    }
    setFilters((prev) => ({ ...prev, sort: value }));
  };

  const applyNearest = (point) => {
    setMyLocation(point);
    setFilters((prev) => ({ ...prev, sort: 'nearest' }));
    setNearestOpen(false);
    toast.success(point.source === 'default' ? 'رتّبنا حسب وسط القاهرة. حدّث موقعك للدقة.' : 'رتّبنا العروض من الأقرب ليك.');
  };

  const locationActive = Boolean(result?.locationActive);
  const brands = [...new Set((result?.offers || []).map((o) => o.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const shown = (result?.offers || []).filter((o) => !brand || o.brand === brand);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>تصفح العروض</h1>
          <p>عروض معتمدة من موردين متراجعين. قارن واطلب على طول.</p>
        </div>
        <button type="button" className={`btn ${locationActive ? 'btn-primary' : 'btn-outline'}`} onClick={() => setNearestOpen(true)} data-testid="open-nearest">
          <Icon name="locate" size={18} /> {locationActive ? 'غيّر موقعك' : 'الأقرب ليّا'}
        </button>
      </div>

      <div className="chip-tabs mb-3" role="tablist" aria-label="الأقسام">
        <button type="button" role="tab" aria-selected={!filters.category} className={`chip-tab${!filters.category ? ' is-active' : ''}`} onClick={() => setFilters((f) => ({ ...f, category: '', masterItem: '' }))}>
          الكل
        </button>
        {(categories.data || []).map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={filters.category === c.id} className={`chip-tab${filters.category === c.id ? ' is-active' : ''}`} onClick={() => setFilters((f) => ({ ...f, category: c.id, masterItem: '' }))}>
            {c.name}
          </button>
        ))}
      </div>

      <details className="card mb-4 filters-panel" open={wide} aria-label="الفلاتر">
        <summary className="filters-panel__summary">الفلاتر والترتيب</summary>
        <div className="filters">
          <div className="field">
            <label htmlFor="f-category">القسم</label>
            <select id="f-category" className="select" value={filters.category} onChange={setFilter('category')}>
              <option value="">كل الأقسام</option>
              {(categories.data || []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-item">المنتج</label>
            <select id="f-item" className="select" value={filters.masterItem} onChange={setFilter('masterItem')} disabled={!filters.category}>
              <option value="">{filters.category ? 'كل المنتجات' : 'اختار القسم الأول'}</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-class">الفئة</label>
            <select id="f-class" className="select" value={filters.classType} onChange={setFilter('classType')}>
              <option value="">كل الفئات</option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
          </div>
          <div className="field">
            <span className="label">السعر (ج.م)</span>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input
                className="input"
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="من"
                aria-label="أقل سعر"
                value={filters.minPrice}
                onChange={setFilter('minPrice')}
              />
              <input
                className="input"
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="لحد"
                aria-label="أعلى سعر"
                value={filters.maxPrice}
                onChange={setFilter('maxPrice')}
              />
            </div>
          </div>
          {brands.length ? (
            <div className="field">
              <label htmlFor="f-brand">الماركة</label>
              <select id="f-brand" className="select" value={brand} onChange={(e) => setBrand(e.target.value)} data-testid="brand-select">
                <option value="">كل الماركات</option>
                {brands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="f-sort">الترتيب</label>
            <select id="f-sort" className="select" value={filters.sort} onChange={onSortChange} data-testid="sort-select">
              <option value="price_asc">الأرخص الأول</option>
              <option value="price_desc">الأغلى الأول</option>
              <option value="rating">الأعلى تقييمًا</option>
              <option value="newest">الأحدث</option>
              <option value="nearest">الأقرب ليّا</option>
            </select>
          </div>
        </div>
        <div className="row mt-3">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
            setFilters(INITIAL_FILTERS);
            setBrand('');
          }}>
            امسح الفلاتر
          </button>
          {loading && result ? <Spinner small label="بنحدّث" /> : null}
          {locationActive && myLocation ? (
            <span className="small muted">
              مترتب حسب المسافة من موقعك {myLocation.source === 'default' ? '(افتراضي: القاهرة)' : ''}
            </span>
          ) : null}
        </div>
      </details>

      {loading && !result ? <Loading text="بنجيب العروض…" /> : null}
      {error ? <ErrorState error={error} onRetry={load} /> : null}

      {result ? (
        <>
          <section aria-labelledby="offers-title">
            <div className="section-title">
              <h2 id="offers-title">العروض</h2>
              <span className="row" style={{ gap: 'var(--space-3)' }}>
                <span className="muted small" data-testid="offers-count">
                  {shown.length} عرض
                </span>
                <Link to={`/contractor/analysis${filters.category ? `?category=${filters.category}` : ''}`} className="btn btn-outline btn-sm" data-testid="to-analysis">
                  تحليل العروض
                </Link>
              </span>
            </div>
            {shown.length === 0 ? (
              <EmptyState icon="search" title="مفيش عروض مطابقة">
                جرّب تشيل بعض الفلاتر أو تختار قسم تاني. العروض الجديدة بتظهر أول ما الإدارة توافق عليها.
              </EmptyState>
            ) : (
              <div className="offer-grid">
                {shown.map((offer) => (
                  <OfferCard key={offer.id} offer={offer} onOrder={setOrderOffer} showDistance={locationActive} />
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}

      <NearestLocationModal open={nearestOpen} initialValue={myLocation} onClose={() => setNearestOpen(false)} onApply={applyNearest} />
      <PlaceOrderModal
        offer={orderOffer}
        open={Boolean(orderOffer)}
        onClose={() => setOrderOffer(null)}
        initialLocation={myLocation && myLocation.source !== 'default' ? myLocation : null}
      />
    </div>
  );
}
