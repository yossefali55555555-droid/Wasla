import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import MapPicker from '../../components/maps/MapPicker.jsx';
import Icon from '../../components/common/Icon.jsx';
import Money from '../../components/common/Money.jsx';
import DeliveryInfo from '../../components/offers/DeliveryInfo.jsx';
import { Spinner, FieldError, OrderStatus } from '../../components/common/Feedback.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { catalogService } from '../../services/offers.js';
import { whatsappService, waLink } from '../../services/whatsapp.js';
import { formatQty, formatKm, formatDateTime, previewTotal } from '../../utils/format.js';
import { placedMessage, QUICK_REPLIES, extractCode } from '../../utils/waMessage.js';

let keySeq = 0;
const newLine = (patch = {}) => ({ key: `l${(keySeq += 1)}`, name: '', quantity: '', unit: '', itemId: '', offerId: '', wantedOfferId: '', ...patch });
const toNumber = (v) => {
  const n = Number(String(v ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٬,]/g, '').replace('٫', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const contractorLabel = (c) => c.company || c.name;

/**
 * The Wasla team (admin or staff) turns a WhatsApp chat into real orders in
 * the contractor's account: open the code from the message (or start blank),
 * pick the contractor, the site and a supplier offer per line, then place.
 * One order per supplier; the supplier confirms it as usual.
 */
export default function WhatsappOrdersPage() {
  const { user } = useAuth();
  const toast = useToast();
  useDocumentTitle('طلبات واتساب');
  const isAdmin = user?.role === 'admin';

  const [code, setCode] = useState('');
  const [draft, setDraft] = useState(null);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [started, setStarted] = useState(false);

  const [catalog, setCatalog] = useState([]);
  const [lines, setLines] = useState([]);
  const [contractor, setContractor] = useState(null);
  const [setPasswordUrl, setSetPasswordUrl] = useState('');
  const [location, setLocation] = useState(null);
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState(null); // { orders, contractor, setPasswordUrl }
  const [recentKey, setRecentKey] = useState(0);
  const mapRef = useRef(null);
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    catalogService
      .items()
      .then(setCatalog)
      .catch(() => {});
  }, []);

  // A link like /team?code=WS-K7P3Q opens the request straight away.
  useEffect(() => {
    const c = params.get('code');
    if (c) {
      openCode(null, c);
      params.delete('code');
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    setDraft(null);
    setLines([]);
    setContractor(null);
    setSetPasswordUrl('');
    setLocation(null);
    setAddress('');
    setNote('');
    setErrors({});
    setStarted(false);
    setCode('');
  };

  const openCode = async (event, raw = code) => {
    event?.preventDefault();
    const c = extractCode(raw);
    if (!c) return;
    setCode(c);
    setLoadingDraft(true);
    try {
      const d = await whatsappService.draft(c);
      setDraft(d);
      setPlaced(null);
      setLines(
        d.lines.length
          ? d.lines.map((l) => newLine({ name: l.name, said: l.quantity > 0 ? `${formatQty(l.quantity)} ${l.unit}` : '', quantity: l.quantity > 0 ? String(l.quantity) : '', unit: l.unit, itemId: l.masterItem?.id || '', wantedOfferId: l.offerId || '', confidence: l.confidence }))
          : [newLine()]
      );
      setContractor(d.contractor);
      setSetPasswordUrl('');
      setLocation(d.location);
      setAddress(d.address || '');
      setNote(d.note || '');
      setErrors({});
      setStarted(true);
      if (d.usedAt) toast.info('الكود ده اتعمل منه طلبات قبل كده. اتأكد إنك مش بتكرر نفس الطلب.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoadingDraft(false);
    }
  };

  const startBlank = () => {
    reset();
    setPlaced(null);
    setLines([newLine()]);
    setStarted(true);
  };

  const updateLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!contractor) next.contractor = 'اختار المقاول أو ضيفه.';
    if (!location) next.location = 'حدد مكان التسليم على الخريطة.';
    const ready = lines.filter((l) => l.offerId && toNumber(l.quantity) > 0);
    lines.forEach((l) => {
      if (!l.itemId) next[`line-${l.key}`] = 'اختار المنتج من الكتالوج أو شيل البند.';
      else if (!l.offerId) next[`line-${l.key}`] = 'اختار عرض مورد.';
      else if (!(toNumber(l.quantity) > 0)) next[`line-${l.key}`] = 'اكتب كمية أكبر من صفر.';
    });
    if (!lines.length) next.lines = 'ضيف بند واحد على الأقل.';
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error('في بيانات ناقصة. راجع الحقول المعلّمة.');
      return;
    }
    setBusy(true);
    try {
      const orders = await whatsappService.placeOrders({
        contractorId: contractor.id,
        items: ready.map((l) => ({ offerId: l.offerId, quantity: toNumber(l.quantity) })),
        deliveryLocation: { lat: location.lat, lng: location.lng },
        deliveryAddress: address.trim(),
        note: note.trim(),
        ...(draft?.code ? { draftCode: draft.code } : {})
      });
      setPlaced({ orders, contractor, setPasswordUrl });
      toast.success(orders.length === 1 ? 'اتسجل الطلب واتبعت للمورد.' : `اتسجلوا ${formatQty(orders.length)} طلبات، طلب لكل مورد.`);
      reset();
      setRecentKey((k) => k + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setErrors(error.fields || {});
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={isAdmin ? 'stack' : 'container stack'} data-testid="wa-orders-page">
      {!isAdmin ? (
        <div className="page-header">
          <div>
            <h1>طلبات واتساب</h1>
            <p>حوّل رسالة واتساب لطلب في حساب المقاول. المورد بيأكد الطلب زي أي طلب عادي.</p>
          </div>
        </div>
      ) : null}

      {placed ? <PlacedCard placed={placed} onClose={() => setPlaced(null)} /> : null}

      <section className="card stack" aria-labelledby="wa-open-title">
        <h2 id="wa-open-title" className="h3 mb-0">افتح طلب</h2>
        <form className="wa-code-row" onSubmit={openCode}>
          <div className="field mb-0">
            <label htmlFor="wa-code">الصق رسالة المقاول كلها أو الكود بس</label>
            <input
              id="wa-code"
              className="input"
              placeholder="WS-K7P3Q"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text');
                if (/WS-[A-Z0-9]{4,8}/i.test(text)) {
                  e.preventDefault();
                  openCode(null, text);
                }
              }}
              autoComplete="off"
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loadingDraft || !code.trim()}>
            {loadingDraft ? <Spinner small /> : <Icon name="search" size={18} />} افتح الكود
          </button>
          <button type="button" className="btn btn-outline" onClick={startBlank}>
            <Icon name="plus" size={18} /> طلب من غير كود
          </button>
        </form>
        <p className="xsmall muted mb-0">انسخ الرسالة من واتساب والصقها هنا، والطلب هيتفتح لوحده. لو المقاول كتب رسالة عادية من غير كود، ابدأ طلب من غير كود واكتب البنود منها.</p>
      </section>

      {started ? (
        <form className="stack" onSubmit={submit} noValidate>
          {draft ? (
            <div className="alert alert-info">
              <span>
                كود <bdi className="ltr">{draft.code}</bdi>، اتبعت {formatDateTime(draft.createdAt)}
                {draft.usedAt ? '. اتعمل منه طلبات قبل كده.' : '.'}
              </span>
            </div>
          ) : null}

          <ContractorSection
            contractor={contractor}
            onPick={(c, link) => {
              setContractor(c);
              setSetPasswordUrl(link || '');
              setErrors((e) => ({ ...e, contractor: undefined }));
            }}
            error={errors.contractor || errors.contractorId}
          />
          {contractor?.phone ? <QuickReplies contractor={contractor} /> : null}

          <section className="card stack" aria-labelledby="wa-lines-title">
            <div className="row-between">
              <h2 id="wa-lines-title" className="h3 mb-0">البنود</h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setLines((ls) => [...ls, newLine()])}>
                <Icon name="plus" size={16} /> ضيف بند
              </button>
            </div>
            <FieldError message={errors.lines || errors.items} />
            {lines.map((l) => (
              <LineRow
                key={l.key}
                line={l}
                catalog={catalog}
                location={location}
                error={errors[`line-${l.key}`]}
                onChange={(patch) => updateLine(l.key, patch)}
                onRemove={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
              />
            ))}
            <OrderSummary lines={lines} />
          </section>

          <section className="card stack" aria-labelledby="wa-site-title">
            <h2 id="wa-site-title" className="h3 mb-0">مكان التسليم</h2>
            <MapPicker ref={mapRef} idPrefix="wa-site" name="wa-site" label="مكان التسليم *" value={location} onChange={setLocation} onAddress={setAddress} autoLocate={false} />
            <FieldError message={errors.location || errors.deliveryLocation} />
            <div className="field mb-0">
              <label htmlFor="wa-address">العنوان بالتفصيل</label>
              <input id="wa-address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} />
            </div>
            <div className="field mb-0">
              <label htmlFor="wa-note">ملاحظة للمورد (اختياري)</label>
              <textarea id="wa-note" className="textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            </div>
          </section>

          <div className="btn-group">
            <button type="submit" className="btn btn-cta btn-lg" disabled={busy} data-testid="wa-place">
              {busy ? <Spinner small /> : <Icon name="send" size={18} />} سجّل الطلب في حساب المقاول
            </button>
            <button type="button" className="btn btn-outline" onClick={reset} disabled={busy}>
              إلغاء
            </button>
          </div>
        </form>
      ) : null}

      <RecentOrders reloadKey={recentKey} isAdmin={isAdmin} />
      {isAdmin ? <TeamSettings /> : null}
    </div>
  );
}

// ── Contractor ────────────────────────────────────────────────────────────

function ContractorSection({ contractor, onPick, error }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', company: '' });
  const [formErrors, setFormErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.trim().length < 3) {
      setResults([]);
      return undefined;
    }
    setSearching(true);
    const t = setTimeout(() => {
      whatsappService
        .searchContractors(q.trim())
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const create = async () => {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'اكتب اسم المقاول.';
    if (!/^\+?[\d\s-]{8,20}$/.test(form.phone.trim())) next.phone = 'رقم الموبايل مش صحيح.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'الإيميل مش صحيح. المقاول هيدخل بيه حسابه.';
    setFormErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const res = await whatsappService.createContractor({ name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim(), company: form.company.trim() });
      onPick(res.contractor, res.setPasswordUrl);
      setAdding(false);
      setForm({ name: '', phone: '', email: '', company: '' });
      toast.success('اتعمل حساب المقاول. ابعتله لينك الباسورد بعد ما تسجل الطلب.');
    } catch (err) {
      setFormErrors(err.fields || {});
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <section className="card stack" aria-labelledby="wa-contractor-title">
      <h2 id="wa-contractor-title" className="h3 mb-0">المقاول</h2>
      {contractor ? (
        <div className="wa-picked">
          <div>
            <strong>{contractorLabel(contractor)}</strong>
            {contractor.company ? <span className="muted small"> ({contractor.name})</span> : null}
            <div className="muted small">
              <bdi className="ltr">{contractor.phone}</bdi>، <bdi className="ltr">{contractor.email}</bdi>
            </div>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onPick(null)}>
            غيّر
          </button>
        </div>
      ) : (
        <>
          <div className="field mb-0">
            <label htmlFor="wa-contractor-q">دوّر بالتليفون أو الاسم أو الإيميل</label>
            <input id="wa-contractor-q" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="مثلاً 0101234" autoComplete="off" />
          </div>
          {searching ? <Spinner small /> : null}
          {results.length ? (
            <ul className="wa-results">
              {results.map((c) => (
                <li key={c.id}>
                  <button type="button" className="wa-result" onClick={() => onPick(c)} disabled={c.status !== 'approved'}>
                    <strong>{contractorLabel(c)}</strong>
                    <span className="muted small">
                      <bdi className="ltr">{c.phone}</bdi>
                      {c.status !== 'approved' ? '، الحساب مش مفعّل' : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : q.trim().length >= 3 && !searching ? (
            <p className="muted small mb-0">مفيش مقاول بالبيانات دي.</p>
          ) : null}

          {adding ? (
            <div className="wa-new-contractor stack">
              <div className="calc-row">
                <div className="field mb-0">
                  <label htmlFor="wa-nc-name">الاسم *</label>
                  <input id="wa-nc-name" className="input" value={form.name} onChange={set('name')} />
                  <FieldError message={formErrors.name} />
                </div>
                <div className="field mb-0">
                  <label htmlFor="wa-nc-company">الشركة</label>
                  <input id="wa-nc-company" className="input" value={form.company} onChange={set('company')} />
                </div>
                <div className="field mb-0">
                  <label htmlFor="wa-nc-phone">الموبايل *</label>
                  <input id="wa-nc-phone" className="input ltr" inputMode="tel" value={form.phone} onChange={set('phone')} />
                  <FieldError message={formErrors.phone} />
                </div>
                <div className="field mb-0">
                  <label htmlFor="wa-nc-email">الإيميل *</label>
                  <input id="wa-nc-email" className="input ltr" inputMode="email" value={form.email} onChange={set('email')} />
                  <FieldError message={formErrors.email} />
                </div>
              </div>
              <p className="xsmall muted mb-0">الحساب بيتفعّل على طول، والمقاول بيختار الباسورد بنفسه من لينك هتبعتهوله على واتساب.</p>
              <div className="btn-group">
                <button type="button" className="btn btn-primary" onClick={create} disabled={busy}>
                  {busy ? <Spinner small /> : null} ضيف المقاول
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setAdding(false)} disabled={busy}>
                  إلغاء
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAdding(true)}>
              <Icon name="plus" size={16} /> مقاول جديد مش متسجل
            </button>
          )}
        </>
      )}
      <FieldError message={error} />
    </section>
  );
}

// ── Lines ─────────────────────────────────────────────────────────────────

function LineRow({ line, catalog, location, error, onChange, onRemove }) {
  const [offers, setOffers] = useState(null);
  const [loading, setLoading] = useState(false);
  const locKey = location ? `${location.lat.toFixed(3)},${location.lng.toFixed(3)}` : '';
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const wantedRef = useRef(line.wantedOfferId);
  const currentRef = useRef(line.offerId);
  currentRef.current = line.offerId;

  useEffect(() => {
    if (!line.itemId) {
      setOffers(null);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    whatsappService
      .offersFor(line.itemId, location)
      .then((list) => {
        if (!alive) return;
        setOffers(list);
        const keep = [wantedRef.current, currentRef.current].find((id) => id && list.some((o) => o.id === id));
        const pick = list.find((o) => o.id === keep) || list[0] || null;
        onChangeRef.current({ offerId: pick?.id || '', offer: pick });
        wantedRef.current = '';
      })
      .catch(() => alive && setOffers([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line.itemId, locKey]);

  const groups = useMemo(() => {
    const map = new Map();
    catalog.forEach((it) => {
      if (!map.has(it.categoryName)) map.set(it.categoryName, []);
      map.get(it.categoryName).push(it);
    });
    return [...map.entries()];
  }, [catalog]);

  const chosen = offers?.find((o) => o.id === line.offerId);
  const unitDiffers = chosen && line.unit && line.unit !== chosen.unit;

  return (
    <div className={`wa-line${error ? ' wa-line--error' : ''}`} data-testid="wa-line">
      <div className="wa-line__head">
        <div className="wa-line__said">
          {line.name ? (
            <>
              <span className="xsmall muted">المقاول كاتب</span> <strong>{line.name}</strong>
              <span className="muted small"> ({line.said || 'من غير كمية، اسأله'})</span>
            </>
          ) : (
            <span className="muted small">بند جديد</span>
          )}
        </div>
        <button type="button" className="icon-btn" onClick={onRemove} aria-label="شيل البند" title="شيل البند">
          <Icon name="trash" size={18} />
        </button>
      </div>

      <div className="wa-line__grid">
        <div className="field mb-0">
          <label htmlFor={`${line.key}-item`}>المنتج في وصلة</label>
          <select id={`${line.key}-item`} className="select" value={line.itemId} onChange={(e) => onChange({ itemId: e.target.value, offerId: '', offer: null })}>
            <option value="">اختار المنتج</option>
            {groups.map(([cat, items]) => (
              <optgroup key={cat} label={cat || 'غير مصنف'}>
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} ({it.defaultUnit})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="field mb-0">
          <label htmlFor={`${line.key}-qty`}>الكمية{chosen ? ` (${chosen.unit})` : ''}</label>
          <input id={`${line.key}-qty`} className="input" inputMode="decimal" value={line.quantity} onChange={(e) => onChange({ quantity: e.target.value })} />
        </div>
      </div>

      {unitDiffers ? (
        <p className="xsmall text-danger mb-0">
          المقاول كاتب «{line.unit}» والعرض بيتباع بالـ«{chosen.unit}». اتأكد من الكمية معاه.
        </p>
      ) : null}

      {line.itemId ? (
        loading ? (
          <Spinner small />
        ) : offers && offers.length ? (
          <fieldset className="wa-offers">
            <legend className="xsmall muted">عروض الموردين (الأرخص الأول)</legend>
            {offers.slice(0, 8).map((o) => (
              <label key={o.id} className={`wa-offer${o.id === line.offerId ? ' active' : ''}`}>
                <input type="radio" name={`${line.key}-offer`} checked={o.id === line.offerId} onChange={() => onChange({ offerId: o.id, offer: o })} />
                <span className="wa-offer__who">
                  <strong>{o.supplier.company || o.supplier.name}</strong>
                  <span className="xsmall muted">
                    فئة {o.classType}
                    {o.brand ? `، ${o.brand}` : ''}
                    {o.distanceKm !== undefined ? `، ${formatKm(o.distanceKm)}` : ''}
                  </span>
                  <DeliveryInfo compact delivery={o.supplier.delivery} estimate={o.transportEstimate} />
                </span>
                <span className="wa-offer__price">
                  <Money value={o.price} /> <span className="xsmall muted">/ {o.unit}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="small muted mb-0">مفيش مورد عنده المنتج ده دلوقتي.</p>
        )
      ) : null}
      <FieldError message={error} />
    </div>
  );
}

function OrderSummary({ lines }) {
  const ready = lines.filter((l) => l.offer && toNumber(l.quantity) > 0);
  if (!ready.length) return null;
  const bySupplier = new Map();
  ready.forEach((l) => {
    const s = l.offer.supplier;
    if (!bySupplier.has(s.id)) bySupplier.set(s.id, { name: s.company || s.name, total: 0, count: 0 });
    const g = bySupplier.get(s.id);
    g.total += previewTotal(l.offer.price, toNumber(l.quantity));
    g.count += 1;
  });
  const total = [...bySupplier.values()].reduce((sum, g) => sum + g.total, 0);
  return (
    <div className="alert alert-info">
      <span>
        هيتعمل {formatQty(bySupplier.size)} {bySupplier.size === 1 ? 'طلب' : 'طلبات'} (طلب لكل مورد):{' '}
        {[...bySupplier.values()].map((g) => `${g.name} (${formatQty(g.count)} ${g.count === 1 ? 'بند' : 'بنود'})`).join('، ')}. الإجمالي التقريبي <strong><Money value={Math.round(total * 100) / 100} /></strong>.
      </span>
    </div>
  );
}

// ── Quick replies ─────────────────────────────────────────────────────────

function QuickReplies({ contractor }) {
  const first = (contractor.name || '').split(' ')[0];
  return (
    <section className="card stack-xs wa-quick" aria-labelledby="wa-quick-title">
      <h2 id="wa-quick-title" className="h3 mb-0">
        <Icon name="whatsapp" size={18} /> رد سريع على {contractorLabel(contractor)}
      </h2>
      <div className="wa-quick__list">
        {QUICK_REPLIES.map((r) => (
          <a key={r.id} className="wa-quick__btn" href={waLink(contractor.phone, r.text(first))} target="_blank" rel="noopener noreferrer">
            {r.label}
          </a>
        ))}
      </div>
    </section>
  );
}

// ── After placing ─────────────────────────────────────────────────────────

function PlacedCard({ placed, onClose }) {
  const { orders, contractor, setPasswordUrl } = placed;
  const message = placedMessage({ contractor, orders, origin: window.location.origin, setPasswordUrl });

  return (
    <section className="card stack wa-placed" aria-labelledby="wa-placed-title" data-testid="wa-placed">
      <div className="row-between">
        <h2 id="wa-placed-title" className="h3 mb-0">
          <Icon name="checkCircle" size={20} /> اتسجل {orders.length === 1 ? 'الطلب' : `${formatQty(orders.length)} طلبات`} لـ {contractorLabel(contractor)}
        </h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="اقفل">
          <Icon name="x" size={18} />
        </button>
      </div>
      <ul className="wa-placed__list">
        {orders.map((o) => (
          <li key={o.id}>
            <Link to={`/orders/${o.id}`}>{o.itemName}</Link> <span className="muted small">من {o.supplier.company || o.supplier.name}</span>{' '}
            <Money value={o.originalTotal} />
          </li>
        ))}
      </ul>
      <p className="small muted mb-0">آخر خطوة: ابعت للمقاول رسالة فيها لينكات الطلبات{setPasswordUrl ? ' ولينك اختيار الباسورد' : ''}.</p>
      <div className="btn-group">
        <a className="btn btn-success" href={waLink(contractor.phone, message)} target="_blank" rel="noopener noreferrer">
          <Icon name="whatsapp" size={18} /> ابعتها للمقاول على واتساب
        </a>
      </div>
    </section>
  );
}

function RecentOrders({ reloadKey, isAdmin }) {
  const [orders, setOrders] = useState(null);
  useEffect(() => {
    let alive = true;
    whatsappService
      .recentOrders()
      .then((o) => alive && setOrders(o))
      .catch(() => alive && setOrders([]));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  return (
    <section className="card stack" aria-labelledby="wa-recent-title">
      <h2 id="wa-recent-title" className="h3 mb-0">{isAdmin ? 'آخر طلبات واتساب' : 'آخر طلبات سجلتها'}</h2>
      {orders === null ? (
        <Spinner small />
      ) : orders.length === 0 ? (
        <p className="muted small mb-0">لسه مفيش طلبات اتسجلت من واتساب.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>الطلب</th>
                <th>المقاول ← المورد</th>
                <th>القيمة</th>
                <th>الحالة</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="cell-title">
                    <strong>{o.itemName}</strong>
                    <div className="xsmall muted">{formatDateTime(o.createdAt)}</div>
                  </td>
                  <td className="cell-parties small">
                    {o.contractor?.company || o.contractor?.name} ← {o.supplier?.company || o.supplier?.name}
                  </td>
                  <td className="num">
                    <Money value={o.finalInvoice ?? o.originalTotal} />
                  </td>
                  <td>
                    <OrderStatus status={o.status} cancelled={o.cancelledBy === 'contractor'} />
                  </td>
                  <td>
                    <Link to={`/orders/${o.id}`} className="btn btn-outline btn-sm">
                      تفاصيل
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ── Admin: number and staff ───────────────────────────────────────────────

function TeamSettings() {
  const toast = useToast();
  const [number, setNumber] = useState('');
  const [savedNumber, setSavedNumber] = useState('');
  const [numberError, setNumberError] = useState('');
  const [savingNumber, setSavingNumber] = useState(false);
  const [staff, setStaff] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [formErrors, setFormErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);

  useEffect(() => {
    whatsappService
      .number()
      .then((n) => {
        setNumber(n);
        setSavedNumber(n);
      })
      .catch(() => {});
    whatsappService
      .staff()
      .then(setStaff)
      .catch(() => setStaff([]));
  }, []);

  const saveNumber = async () => {
    setSavingNumber(true);
    setNumberError('');
    try {
      const n = await whatsappService.setNumber(number.trim());
      setNumber(n);
      setSavedNumber(n);
      toast.success(n ? 'اتحفظ رقم الواتساب. زرار "اطلب على واتساب" ظهر في الموقع.' : 'اتشال الرقم، وزرار الواتساب اختفى من الموقع.');
    } catch (err) {
      setNumberError(err.fields?.number || err.message);
    } finally {
      setSavingNumber(false);
    }
  };

  const addStaff = async () => {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'اكتب الاسم.';
    if (!/^\+?[\d\s-]{8,20}$/.test(form.phone.trim())) next.phone = 'رقم الموبايل مش صحيح.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'الإيميل مش صحيح.';
    setFormErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const res = await whatsappService.createStaff({ name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() });
      setCreated({ ...res, phone: form.phone.trim() });
      setForm({ name: '', phone: '', email: '' });
      setStaff(await whatsappService.staff());
    } catch (err) {
      setFormErrors(err.fields || {});
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <section className="card stack" aria-labelledby="wa-settings-title">
      <h2 id="wa-settings-title" className="h3 mb-0">الإعدادات</h2>

      <div className="stack">
        <div className="field mb-0">
          <label htmlFor="wa-number">رقم واتساب بيزنس بتاع وصلة</label>
          <div className="wa-code-row">
            <input id="wa-number" className="input ltr" inputMode="tel" placeholder="01012345678" value={number} onChange={(e) => setNumber(e.target.value)} />
            <button type="button" className="btn btn-primary" onClick={saveNumber} disabled={savingNumber || number.trim() === savedNumber}>
              {savingNumber ? <Spinner small /> : null} احفظ
            </button>
          </div>
          <FieldError message={numberError} />
        </div>
        <p className="xsmall muted mb-0">
          {savedNumber ? 'زرار "اطلب على واتساب" ظاهر في السلة والمقايسة والحاسبة وصفحة الأسعار.' : 'طول ما مفيش رقم، زرار "اطلب على واتساب" مش هيظهر في الموقع.'}
        </p>
      </div>

      <div className="stack">
        <h3 className="h3 mb-0">الموظفين</h3>
        <p className="xsmall muted mb-0">الموظف يقدر يسجّل طلبات واتساب للمقاولين ويتابعها بس. مش بيشوف باقي لوحة الادمن.</p>
        {staff === null ? (
          <Spinner small />
        ) : staff.length ? (
          <ul className="wa-staff">
            {staff.map((s) => (
              <li key={s.id}>
                <strong>{s.name}</strong> <span className="muted small"><bdi className="ltr">{s.phone}</bdi>، {formatQty(s.orders)} طلب</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small mb-0">لسه مفيش موظفين.</p>
        )}

        {created ? (
          <div className="alert alert-success stack">
            <span>اتعمل حساب {created.user.name}. ابعتله اللينك ده يختار منه الباسورد (صالح ٢٤ ساعة):</span>
            <a className="btn btn-success btn-sm" href={waLink(created.phone, `أهلاً ${created.user.name}، ده لينك تختار منه باسورد حسابك في وصلة:\n${created.setPasswordUrl}`)} target="_blank" rel="noopener noreferrer">
              <Icon name="whatsapp" size={16} /> ابعته على واتساب
            </a>
          </div>
        ) : null}

        <div className="calc-row">
          <div className="field mb-0">
            <label htmlFor="wa-st-name">الاسم</label>
            <input id="wa-st-name" className="input" value={form.name} onChange={set('name')} />
            <FieldError message={formErrors.name} />
          </div>
          <div className="field mb-0">
            <label htmlFor="wa-st-phone">الموبايل</label>
            <input id="wa-st-phone" className="input ltr" inputMode="tel" value={form.phone} onChange={set('phone')} />
            <FieldError message={formErrors.phone} />
          </div>
          <div className="field mb-0">
            <label htmlFor="wa-st-email">الإيميل</label>
            <input id="wa-st-email" className="input ltr" inputMode="email" value={form.email} onChange={set('email')} />
            <FieldError message={formErrors.email} />
          </div>
        </div>
        <div>
          <button type="button" className="btn btn-outline" onClick={addStaff} disabled={busy}>
            {busy ? <Spinner small /> : <Icon name="plus" size={18} />} ضيف موظف
          </button>
        </div>
      </div>
    </section>
  );
}
