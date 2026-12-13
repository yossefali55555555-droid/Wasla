import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ProductThumb from '../common/ProductThumb.jsx';
import Money from '../common/Money.jsx';
import { formatQty } from '../../utils/format.js';

/**
 * "Shop by category": a row of category chips (with a product photo), and
 * the products of the chosen category with today's lowest price.
 */
export default function ShopByCategory({ catalog }) {
  const cats = useMemo(
    () =>
      (catalog?.categories || [])
        .map((c) => ({ ...c, items: c.items.filter((i) => i.offers?.length) }))
        .filter((c) => c.items.length)
        .sort((a, b) => b.items.length - a.items.length),
    [catalog]
  );
  const [chosen, setChosen] = useState('');
  const current = cats.find((c) => c.id === chosen) || cats[0];
  if (!current) return null;
  const items = current.items.slice(0, 10);

  return (
    <section className="shop" aria-labelledby="shop-title">
      <div className="row-between wrap gap-2">
        <h2 id="shop-title" className="mb-0">
          تسوّق حسب القسم
        </h2>
        <Link to={`/products?category=${current.id}`} className="btn btn-ghost btn-sm">
          كل منتجات {current.name}
        </Link>
      </div>
      <div className="shop__cats" role="tablist" aria-label="الأقسام">
        {cats.map((c) => {
          const cover = c.items.find((i) => i.imageId) || c.items[0];
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={c.id === current.id}
              className={`shop__cat${c.id === current.id ? ' is-active' : ''}`}
              onClick={() => setChosen(c.id)}
            >
              <ProductThumb imageId={cover.imageId} name={c.name} size={40} />
              <span>
                <strong>{c.name}</strong>
                <small>{formatQty(c.items.length)} منتج</small>
              </span>
            </button>
          );
        })}
      </div>
      <div className="shop__grid" key={current.id} role="tabpanel">
        {items.map((it) => {
          const min = Math.min(...it.offers.map((o) => o.price));
          return (
            <Link key={it.id} to={`/products?category=${current.id}&q=${encodeURIComponent(it.name)}`} className="shop__item">
              <span className="shop__media">
                <ProductThumb imageId={it.imageId} name={it.name} fill />
              </span>
              <span className="shop__name">{it.name}</span>
              <span className="shop__price">
                <small>من</small> <Money value={min} /> <small>/ {it.unit}</small>
              </span>
              {it.supplierCount > 1 ? <span className="shop__count">{formatQty(it.supplierCount)} موردين</span> : null}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
