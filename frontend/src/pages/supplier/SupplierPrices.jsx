import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { offerService } from '../../services/offers.js';
import { api } from '../../services/api.js';
import { Loading, ErrorState, EmptyState, OfferStatus, Spinner } from '../../components/common/Feedback.jsx';
import Icon from '../../components/common/Icon.jsx';
import Money from '../../components/common/Money.jsx';

const toNumber = (text) =>
  Number(
    String(text)
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[,،٬\s]/g, '')
  );
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Update many prices at once (e.g. the weekly steel and cement change).
 * Approved offers get a price request for the admin; the offer stays live at
 * its current price until approved.
 */
export default function SupplierPrices() {
  useDocumentTitle('تحديث الأسعار');
  const toast = useToast();
  const offers = useAsync(() => offerService.mine(), []);
  const [drafts, setDrafts] = useState({}); // offerId -> text
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [percent, setPercent] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const editable = useMemo(() => (offers.data || []).filter((o) => o.status !== 'rejected'), [offers.data]);
  const categories = useMemo(() => {
    const map = new Map();
    editable.forEach((o) => map.set(o.categoryName, o.categoryIcon));
    return [...map.entries()];
  }, [editable]);
  const rows = editable.filter((o) => !category || o.categoryName === category);

  const changes = editable
    .map((o) => {
      if (drafts[o.id] === undefined || drafts[o.id] === '') return null;
      const price = toNumber(drafts[o.id]);
      if (!Number.isFinite(price) || price <= 0) return { id: o.id, invalid: true };
      return price === o.price ? null : { id: o.id, price: round2(price) };
    })
    .filter(Boolean);
  const invalid = changes.filter((c) => c.invalid);
  const valid = changes.filter((c) => !c.invalid);
  const forApproval = valid.filter((c) => editable.find((o) => o.id === c.id)?.status === 'approved').length;

  const allSelected = rows.length > 0 && rows.every((o) => selected.has(o.id));
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      rows.forEach((o) => (allSelected ? next.delete(o.id) : next.add(o.id)));
      return next;
    });
  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const applyPercent = () => {
    const pct = toNumber(percent);
    if (!Number.isFinite(pct) || pct === 0 || pct <= -90 || pct > 500) {
      toast.error('اكتب نسبة صحيحة، مثلًا 5 للزيادة أو -3 للتخفيض.');
      return;
    }
    if (!selected.size) {
      toast.error('علّم على العروض اللي عايز تغيّرها الأول.');
      return;
    }
    setDrafts((prev) => {
      const next = { ...prev };
      editable.forEach((o) => {
        if (selected.has(o.id)) next[o.id] = String(round2(o.price * (1 + pct / 100)));
      });
      return next;
    });
  };

  const save = async () => {
    if (invalid.length) {
      toast.error('فيه أسعار مش مكتوبة صح. صلّحها أو امسحها.');
      return;
    }
    if (!valid.length) {
      toast.info('مفيش أسعار اتغيرت.');
      return;
    }
    setBusy(true);
    try {
      const { result, offers: fresh } = await api.patch('/offers/prices', { changes: valid, note: note.trim() });
      offers.setData(fresh);
      setDrafts({});
      setSelected(new Set());
      setPercent('');
      const parts = [];
      if (result.requested) parts.push(`${result.requested.toLocaleString('ar-EG')} سعر اتبعت للإدارة`);
      if (result.updated) parts.push(`${result.updated.toLocaleString('ar-EG')} سعر اتعدّل في عروض لسه بتتراجع`);
      if (result.skipped?.length) parts.push(`${result.skipped.length.toLocaleString('ar-EG')} اتخطّوا`);
      toast.success(`${parts.join('، ')}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>تحديث الأسعار</h1>
          <p>غيّر أسعار كذا عرض مرة واحدة. العروض المعتمدة بتفضل شغالة بسعرها الحالي لحد ما الإدارة توافق على الجديد.</p>
        </div>
        <Link to="/supplier/offers" className="btn btn-outline">
          عروضي
        </Link>
      </div>

      {offers.loading && !offers.data ? <Loading /> : null}
      {offers.error ? <ErrorState error={offers.error} onRetry={offers.reload} /> : null}
      {offers.data && editable.length === 0 ? (
        <EmptyState icon="tag" title="مفيش عروض تتعدّل">
          ضيف عروضك الأول من صفحة «عروضي».
        </EmptyState>
      ) : null}

      {editable.length > 0 ? (
        <>
          <section className="card bulk-tools">
            <div className="field mb-0">
              <label htmlFor="bulk-category">القسم</label>
              <select id="bulk-category" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">كل الأقسام</option>
                {categories.map(([name, icon]) => (
                  <option key={name} value={name}>
                    {icon} {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field mb-0">
              <label htmlFor="bulk-percent">غيّر المعلّم عليه بنسبة ٪</label>
              <div className="row" style={{ flexWrap: 'nowrap', gap: '8px' }}>
                <input
                  id="bulk-percent"
                  className="input ltr"
                  inputMode="decimal"
                  value={percent}
                  onChange={(e) => setPercent(e.target.value)}
                  placeholder="5 أو -3"
                />
                <button type="button" className="btn btn-outline" onClick={applyPercent} data-testid="bulk-apply">
                  طبّق
                </button>
              </div>
            </div>
            <div className="field mb-0">
              <label htmlFor="bulk-note">سبب التغيير (اختياري)</label>
              <input id="bulk-note" className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلًا: زيادة أسعار المصانع" />
            </div>
          </section>

          <div className="table-wrap mt-4">
            <table className="table" data-testid="bulk-prices-table">
              <thead>
                <tr>
                  <th>
                    <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="علّم على الكل" />
                  </th>
                  <th>المنتج</th>
                  <th>الحالة</th>
                  <th>السعر الحالي</th>
                  <th>السعر الجديد</th>
                  <th>التغيير</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => {
                  const text = drafts[o.id] ?? '';
                  const next = text === '' ? null : toNumber(text);
                  const bad = next !== null && (!Number.isFinite(next) || next <= 0);
                  const pct = next !== null && !bad ? Math.round(((next - o.price) / o.price) * 1000) / 10 : null;
                  return (
                    <tr key={o.id} className={pct ? 'row-changed' : ''}>
                      <td>
                        <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggle(o.id)} aria-label={`علّم على ${o.itemName}`} />
                      </td>
                      <td>
                        <strong>{o.itemName}</strong>
                        <div className="xsmall muted">
                          فئة {o.classType}، {o.material}
                        </div>
                      </td>
                      <td>
                        <OfferStatus status={o.status} active={o.active} />
                      </td>
                      <td className="nowrap">
                        <Money value={o.price} /> / {o.unit}
                        {o.pendingPrice ? <div className="price-pending">مستني: <Money value={o.pendingPrice.price} /></div> : null}
                      </td>
                      <td>
                        <input
                          className={`input ltr price-input ${bad ? 'invalid' : ''}`}
                          inputMode="decimal"
                          value={text}
                          placeholder={String(o.price)}
                          onChange={(e) => setDrafts((d) => ({ ...d, [o.id]: e.target.value }))}
                          aria-label={`السعر الجديد لـ ${o.itemName}`}
                          data-testid="bulk-price-input"
                        />
                      </td>
                      <td className={`nowrap ${pct > 0 ? 'text-danger' : pct < 0 ? 'text-success' : 'muted'}`}>
                        {bad ? 'رقم غلط' : pct ? `${pct > 0 ? '+' : ''}${pct.toLocaleString('ar-EG')}٪` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="bulk-save">
            <span className="small">
              {valid.length
                ? `${valid.length.toLocaleString('ar-EG')} سعر اتغير${forApproval ? `، منهم ${forApproval.toLocaleString('ar-EG')} هيروحوا للإدارة توافق` : ''}.`
                : 'اكتب الأسعار الجديدة أو استخدم النسبة.'}
            </span>
            <div className="btn-group">
              {valid.length ? (
                <button type="button" className="btn btn-outline" onClick={() => setDrafts({})} disabled={busy}>
                  تراجع
                </button>
              ) : null}
              <button type="button" className="btn btn-cta" onClick={save} disabled={busy || !valid.length} data-testid="bulk-save">
                {busy ? <Spinner small /> : <Icon name="send" size={18} />} ابعت الأسعار
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
