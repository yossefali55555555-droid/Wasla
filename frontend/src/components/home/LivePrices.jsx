import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { api } from '../../services/api.js';
import ProductThumb from '../common/ProductThumb.jsx';
import Money from '../common/Money.jsx';
import { formatQty } from '../../utils/format.js';
import { useReducedMotion } from './useReducedMotion.js';

/** The public catalog (categories → products with offers), loaded once. */
export function useCatalog() {
  return useAsync(() => api.get('/public/catalog'), []).data;
}

/** Live products with today's lowest price, from the public catalog. */
export function useLiveItems(catalog) {
  const own = useAsync(() => (catalog === undefined ? api.get('/public/catalog') : Promise.resolve(null)), []).data;
  const data = catalog === undefined ? own : catalog;
  return useMemo(
    () =>
      (data?.categories || [])
        .flatMap((c) => c.items)
        .filter((i) => i.offers?.length)
        .map((i) => ({
          id: i.id,
          name: i.name,
          unit: i.unit,
          imageId: i.imageId,
          min: Math.min(...i.offers.map((o) => o.price)),
          suppliers: i.supplierCount || 1
        })),
    [data]
  );
}

/** A strip of today's prices moving across the page. */
export function PriceTicker({ items }) {
  const reduced = useReducedMotion();
  if (!items.length) return null;
  const loop = reduced ? items : [...items, ...items];
  return (
    <section className={`ticker${reduced ? ' is-still' : ''}`} aria-label="أسعار النهارده">
      <span className="ticker__label">
        <i aria-hidden="true" /> أسعار النهارده
      </span>
      <div className="ticker__viewport">
        <ul className="ticker__track" style={{ animationDuration: `${Math.max(24, items.length * 5)}s` }}>
          {loop.map((it, i) => (
            <li key={`${it.id}-${i}`} aria-hidden={i >= items.length ? 'true' : undefined}>
              <Link to="/products" tabIndex={i >= items.length ? -1 : undefined}>
                <ProductThumb imageId={it.imageId} name={it.name} size={30} />
                <span className="ticker__name">{it.name}</span>
                <span className="ticker__price">
                  <Money value={it.min} />
                  <small> / {it.unit}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** "How much would it cost me?": pick a product and a quantity, see the total at today's price. */
export function QuickQuote({ items, signedIn }) {
  const [id, setId] = useState('');
  const [qty, setQty] = useState('');
  const item = items.find((i) => i.id === id) || items[0];
  if (!item) return null;
  const q = Number(qty) || 0;
  const total = Math.round(item.min * q);

  return (
    <section className="quote card" aria-labelledby="quote-title">
      <div className="quote__text">
        <h2 id="quote-title">محتاج كام؟ احسبها في ثانية</h2>
        <p className="muted mb-0">اختار المنتج واكتب الكمية، وشوف التكلفة بأقل سعر معروض على وصلة النهارده.</p>
      </div>
      <div className="quote__form">
        <div className="quote__pick" role="group" aria-label="اختار المنتج">
          {items.slice(0, 8).map((it) => (
            <button key={it.id} type="button" className={`quote__chip${it.id === item.id ? ' active' : ''}`} onClick={() => setId(it.id)}>
              <ProductThumb imageId={it.imageId} name={it.name} size={26} />
              {it.name}
            </button>
          ))}
        </div>
        <div className="quote__row">
          <label className="quote__qty">
            <span>الكمية ({item.unit})</span>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              placeholder="مثلًا ١٠"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              data-testid="quote-qty"
            />
          </label>
          <div className="quote__result" aria-live="polite">
            <span className="muted small">
              {formatQty(item.min)} ج.م لل{item.unit}
            </span>
            <strong key={total} className="quote__total">
              {q > 0 ? <Money value={total} /> : '—'}
            </strong>
          </div>
        </div>
        <Link to={signedIn ? '/products' : '/register'} className="btn btn-cta btn-lg quote__cta">
          {signedIn ? 'اطلب بالسعر ده' : 'سجّل مجانًا واطلب بالسعر ده'}
        </Link>
      </div>
    </section>
  );
}
