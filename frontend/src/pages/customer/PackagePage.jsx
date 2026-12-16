import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { packageService } from '../../services/packages.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, Spinner } from '../../components/common/Feedback.jsx';
import ProductThumb from '../../components/common/ProductThumb.jsx';
import Money from '../../components/common/Money.jsx';
import MapPicker from '../../components/maps/MapPicker.jsx';
import Icon from '../../components/common/Icon.jsx';
import { formatQty } from '../../utils/format.js';

const n = (v) => formatQty(v);

/**
 * One package, three simple steps: how big is it, where to deliver,
 * and which supplier. Then one button orders it.
 */
export default function PackagePage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [size, setSize] = useState(null);
  const [location, setLocation] = useState(user.location || null);
  const [address, setAddress] = useState(user.address || '');
  const [editPlace, setEditPlace] = useState(!user.location);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);

  useDocumentTitle(quote?.package?.name || 'باقة');

  // Re-price when the size or the place changes (debounced).
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(
      () => {
        setLoading(true);
        packageService
          .quote(slug, size ?? undefined, location)
          .then((q) => {
            if (cancelled) return;
            setQuote(q);
            if (size === null) setSize(q.size);
            setError(null);
          })
          .catch((e) => !cancelled && setError(e))
          .finally(() => !cancelled && setLoading(false));
      },
      size === null ? 0 : 400
    );
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [slug, size, location?.lat, location?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = quote?.options || [];
  const chosen = options.find((o) => o.key === picked) || options[0] || null;
  useEffect(() => {
    if (options.length && !options.some((o) => o.key === picked)) setPicked(options[0].key);
  }, [options]); // eslint-disable-line react-hooks/exhaustive-deps

  const basis = quote?.package?.basis;

  // The customer can fine-tune any line's quantity; prices follow at once.
  // A new quote (size or place changed) starts again from the suggested amounts.
  const [edits, setEdits] = useState({});
  useEffect(() => setEdits({}), [quote]);
  const qtyOf = (id, suggested) => (edits[id] ?? suggested);
  const priced = (o) => {
    if (!o) return null;
    const suggested = new Map((quote?.lines || []).map((l) => [l.masterItemId, l.quantity]));
    const lines = o.lines.map((x) => ({ ...x, quantity: qtyOf(x.masterItemId, suggested.get(x.masterItemId) ?? x.quantity) })).filter((x) => x.quantity > 0);
    const goods = Math.round(lines.reduce((sum, x) => sum + x.price * x.quantity, 0) * 100) / 100;
    return { ...o, lines, goods, total: Math.round((goods + (o.transport?.amount || 0)) * 100) / 100 };
  };
  const pricedChosen = priced(chosen);
  const lineFor = new Map((chosen?.lines || []).map((l) => [l.masterItemId, l]));
  const stepFor = (l) => (Number.isInteger(l.quantity) ? 1 : 0.1);
  const changeQty = (l, delta) =>
    setEdits((e) => {
      const cur = e[l.masterItemId] ?? l.quantity;
      const next = Math.max(0, Math.round((cur + delta) * 100) / 100);
      return { ...e, [l.masterItemId]: next };
    });

  const order = async () => {
    if (!pricedChosen?.lines.length || !location) return;
    setBusy(true);
    try {
      const created = await orderService.create({
        items: pricedChosen.lines.map((l) => ({ offerId: l.offerId, quantity: l.quantity })),
        deliveryLocation: location,
        deliveryAddress: address.trim(),
        note: `باقة ${quote.package.name}: ${n(quote.size)} ${basis.unit}`
      });
      toast.success('طلبك اتبعت للمورد. هيأكده ويحدد ميعاد التسليم.');
      navigate(`/orders/${created.id}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error && !quote) {
    return (
      <div className="container">
        <ErrorState error={error} />
        <Link to="/customer" className="btn btn-outline mt-3">
          رجوع للباقات
        </Link>
      </div>
    );
  }
  if (!quote) return <Loading />;

  const step = (v) => setSize((s) => Math.min(basis.max, Math.max(basis.min, Math.round(((s ?? basis.default) + v) * 100) / 100)));

  return (
    <div className="container pkg-page">
      <Link to="/customer" className="back-link">
        <Icon name="chevronRight" size={16} /> كل الباقات
      </Link>
      <div className="page-header">
        <h1>{quote.package.name}</h1>
        <p>{quote.package.description}</p>
      </div>

      {/* 1. Size */}
      <section className="card pkg-step">
        <h2>
          <span className="pkg-step__n">١</span> {basis.label} كام {basis.unit}؟
        </h2>
        <div className="pkg-size">
          <button type="button" className="btn btn-outline pkg-size__btn" onClick={() => step(-basis.step)} aria-label="أقل">
            <Icon name="minus" size={20} />
          </button>
          <label className="pkg-size__value">
            <input
              type="number"
              inputMode="decimal"
              min={basis.min}
              max={basis.max}
              step={basis.step}
              value={size ?? ''}
              onChange={(e) => setSize(e.target.value === '' ? basis.min : Number(e.target.value))}
              aria-label={basis.label}
              data-testid="pkg-size"
            />
            <span>{basis.unit}</span>
          </label>
          <button type="button" className="btn btn-outline pkg-size__btn" onClick={() => step(basis.step)} aria-label="أكتر">
            <Icon name="plus" size={20} />
          </button>
        </div>
        <input
          type="range"
          className="pkg-range"
          min={basis.min}
          max={basis.max}
          step={basis.step}
          value={size ?? basis.default}
          onChange={(e) => setSize(Number(e.target.value))}
          aria-label={basis.label}
        />
      </section>

      {/* 2. What's in it */}
      <section className="card pkg-step">
        <h2>
          <span className="pkg-step__n">٢</span> هتحتاج إيه
          {loading ? <Spinner small /> : null}
        </h2>
        <ul className="pkg-lines">
          {quote.lines.map((l) => {
            const offer = lineFor.get(l.masterItemId);
            const qty = qtyOf(l.masterItemId, l.quantity);
            const edited = qty !== l.quantity;
            return (
              <li key={l.masterItemId} className={offer ? '' : 'is-missing'}>
                <ProductThumb imageId={l.imageId} name={l.name} size={48} />
                <span className="pkg-lines__name">
                  <strong>{l.name}</strong>
                  {l.note ? <small>{l.note}</small> : null}
                </span>
                <span className="pkg-lines__qty">
                  <span className="qty-step">
                    <button type="button" onClick={() => changeQty(l, -stepFor(l))} disabled={qty <= 0} aria-label={`قلّل ${l.name}`}>
                      <Icon name="minus" size={16} />
                    </button>
                    <span data-testid="pkg-line-qty">
                      {n(qty)} {l.unit}
                    </span>
                    <button type="button" onClick={() => changeQty(l, stepFor(l))} aria-label={`زوّد ${l.name}`}>
                      <Icon name="plus" size={16} />
                    </button>
                  </span>
                  {edited ? (
                    <button type="button" className="link-btn xsmall" onClick={() => setEdits((e) => ({ ...e, [l.masterItemId]: undefined }))}>
                      {`المقترح ${n(l.quantity)}`}
                    </button>
                  ) : null}
                </span>
                <span className="pkg-lines__price">
                  {!offer ? <small>مش عند المورد ده</small> : qty > 0 ? <Money value={offer.price * qty} /> : <small>شيلته</small>}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="xsmall muted mb-0">الكميات تقديرية ومعاها هالك بسيط. غيّر المساحة فوق، أو زوّد وقلّل أي بند لوحده، والسعر بيتغيّر معاك.</p>
      </section>

      {/* 3. Where */}
      <section className="card pkg-step">
        <h2>
          <span className="pkg-step__n">٣</span> هنوصّل فين؟
        </h2>
        {!editPlace && location ? (
          <div className="row-between wrap gap-2">
            <span>
              <Icon name="pin" size={18} /> {address || 'المكان اللي على حسابك'}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditPlace(true)}>
              غيّر المكان
            </button>
          </div>
        ) : (
          <>
            <MapPicker idPrefix="pkg" name="delivery" label="مكان التسليم على الخريطة" value={location} onChange={setLocation} onAddress={(a) => setAddress((prev) => prev || a)} />
            <div className="field mt-2">
              <label htmlFor="pkg-address">العنوان بالتفصيل</label>
              <input id="pkg-address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="الشارع، رقم العمارة، الدور" />
            </div>
          </>
        )}
      </section>

      {/* 4. Supplier */}
      <section className="card pkg-step">
        <h2>
          <span className="pkg-step__n">٤</span> اختار المورد
        </h2>
        {!options.length ? (
          <p className="muted mb-0">مفيش مورد عنده الباقة دي دلوقتي. جرّب كمان شوية أو غيّر المساحة.</p>
        ) : (
          <div className="pkg-options" role="radiogroup" aria-label="الموردين">
            {options.map(priced).map((o, i) => (
              <label key={o.key} className={`pkg-option${chosen?.key === o.key ? ' is-picked' : ''}`}>
                <input type="radio" name="supplier" checked={chosen?.key === o.key} onChange={() => setPicked(o.key)} />
                <span className="pkg-option__head">
                  <strong>{o.supplierName}</strong>
                  {i === 0 && !o.missing ? <span className="badge badge-cheapest">الأنسب</span> : null}
                  {o.rating && o.ratingCount ? (
                    <span className="xsmall muted">
                      <Icon name="star" size={13} /> {n(o.rating)} ({n(o.ratingCount)})
                    </span>
                  ) : null}
                </span>
                <span className="xsmall muted">
                  {o.warehouseName}
                  {o.distanceKm ? `، ${n(o.distanceKm)} كم منك` : ''}
                </span>
                {o.missing ? <span className="xsmall text-warning">ناقص عنده {n(o.missing)} من المنتجات</span> : <span className="xsmall text-success">عنده كل الباقة</span>}
                <span className="pkg-option__sum">
                  <span>
                    البضاعة <Money value={o.goods} />
                  </span>
                  <span>{o.transport ? <>النقل <Money value={o.transport.amount} /></> : 'النقل يتحسب بعد ما تحدد المكان'}</span>
                  <strong>
                    الإجمالي <Money value={o.total} />
                  </strong>
                </span>
              </label>
            ))}
          </div>
        )}
      </section>

      <div className="pkg-bar">
        <div className="pkg-bar__inner">
        <div>
          <span className="xsmall muted">الإجمالي</span>
          <strong>{pricedChosen ? <Money value={pricedChosen.total} /> : '—'}</strong>
          {chosen?.transport ? <span className="xsmall muted">شامل النقل، والنقل بتدفعه للسواق</span> : null}
        </div>
        <button type="button" className="btn btn-cta btn-lg" disabled={!pricedChosen?.lines.length || !location || busy} onClick={order} data-testid="pkg-order">
          {busy ? <Spinner small /> : null} {location ? 'اطلب الباقة' : 'حدد مكان التسليم الأول'}
        </button>
        </div>
      </div>
    </div>
  );
}
