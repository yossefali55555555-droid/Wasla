import { useState } from 'react';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { packageService } from '../../services/packages.js';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, Spinner } from '../../components/common/Feedback.jsx';
import Icon from '../../components/common/Icon.jsx';
import { formatQty } from '../../utils/format.js';

const EMPTY = {
  id: null,
  slug: '',
  name: '',
  description: '',
  basis: { label: 'المساحة', unit: 'م²', default: 10, min: 1, max: 200, step: 1 },
  items: [],
  active: true,
  order: 0
};

/** Admin: the ready-made packages home customers order from. */
export default function AdminPackages() {
  useDocumentTitle('باقات العملاء');
  const toast = useToast();
  const packages = useAsync(() => packageService.adminList(), []);
  const catalog = useAsync(() => adminService.masterItems(), []);
  const [editing, setEditing] = useState(null);

  const remove = async (p) => {
    if (!window.confirm(`تمسح باقة «${p.name}»؟`)) return;
    try {
      await packageService.remove(p.id);
      toast.success('الباقة اتمسحت.');
      packages.reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="stack">
      <div className="row-between wrap gap-2">
        <div>
          <h2 className="mb-0">باقات العملاء</h2>
          <p className="muted small mb-0">
            الباقات اللي صاحب البيت بيطلب منها. كمية كل منتج = (الكمية لكل وحدة × المقاس اللي العميل بيكتبه) + كمية ثابتة، ومقرّبة لفوق.
          </p>
        </div>
        <button type="button" className="btn btn-cta" onClick={() => setEditing({ ...EMPTY, order: (packages.data || []).length + 1 })}>
          <Icon name="plus" size={18} /> باقة جديدة
        </button>
      </div>

      {packages.loading && !packages.data ? <Loading /> : null}
      {packages.error ? <ErrorState error={packages.error} onRetry={packages.reload} /> : null}

      <div className="stack-sm">
        {(packages.data || []).map((p) => (
          <div key={p.id} className="card row-between wrap gap-2">
            <div>
              <strong>{p.name}</strong> {p.active ? null : <span className="badge">موقوفة</span>}
              <div className="xsmall muted">
                {p.basis.label} ({p.basis.unit})، {formatQty(p.items.length)} منتجات: {p.items.map((i) => i.name).join('، ')}
              </div>
            </div>
            <div className="btn-group">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(p)}>
                عدّل
              </button>
              <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => remove(p)}>
                امسح
              </button>
            </div>
          </div>
        ))}
      </div>

      {editing ? (
        <PackageForm
          initial={editing}
          catalog={catalog.data || []}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            packages.reload();
          }}
        />
      ) : null}
    </div>
  );
}

function PackageForm({ initial, catalog, onCancel, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    ...initial,
    items: initial.items.map((i) => ({ masterItemId: i.masterItemId, perUnit: i.perUnit, fixed: i.fixed, note: i.note || '' }))
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setBasis = (k) => (e) => setForm((f) => ({ ...f, basis: { ...f.basis, [k]: e.target.value } }));
  const setItem = (idx, k, v) => setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === idx ? { ...it, [k]: v } : it)) }));
  const nameOf = (id) => catalog.find((c) => c.id === id);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const body = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      basis: { ...form.basis, default: Number(form.basis.default), min: Number(form.basis.min), max: Number(form.basis.max), step: Number(form.basis.step) },
      items: form.items.filter((i) => i.masterItemId).map((i) => ({ ...i, perUnit: Number(i.perUnit) || 0, fixed: Number(i.fixed) || 0 })),
      active: Boolean(form.active),
      order: Number(form.order) || 0
    };
    try {
      if (form.id) await packageService.update(form.id, body);
      else await packageService.create(body);
      toast.success('الباقة اتحفظت.');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={save} data-testid="package-form">
      <h3 className="mb-0">{form.id ? `تعديل «${initial.name}»` : 'باقة جديدة'}</h3>
      <div className="form-grid two">
        <div className="field">
          <label htmlFor="pk-name">اسم الباقة</label>
          <input id="pk-name" className="input" value={form.name} onChange={set('name')} required />
        </div>
        <div className="field">
          <label htmlFor="pk-slug">الرابط (إنجليزي)</label>
          <input id="pk-slug" className="input ltr" value={form.slug} onChange={set('slug')} placeholder="bathroom" required />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pk-desc">وصف قصير</label>
        <input id="pk-desc" className="input" value={form.description} onChange={set('description')} maxLength={300} />
      </div>
      <fieldset className="card card-muted">
        <legend className="small">العميل بيكتب إيه؟</legend>
        <div className="form-grid two">
          <div className="field">
            <label htmlFor="pk-bl">السؤال</label>
            <input id="pk-bl" className="input" value={form.basis.label} onChange={setBasis('label')} placeholder="مساحة أرضية الحمام" />
          </div>
          <div className="field">
            <label htmlFor="pk-bu">الوحدة</label>
            <input id="pk-bu" className="input" value={form.basis.unit} onChange={setBasis('unit')} placeholder="م²" />
          </div>
          <div className="field">
            <label htmlFor="pk-bd">المقاس المبدئي</label>
            <input id="pk-bd" className="input" type="number" step="any" value={form.basis.default} onChange={setBasis('default')} />
          </div>
          <div className="field">
            <label htmlFor="pk-bs">الزيادة مع كل ضغطة</label>
            <input id="pk-bs" className="input" type="number" step="any" value={form.basis.step} onChange={setBasis('step')} />
          </div>
          <div className="field">
            <label htmlFor="pk-bmin">أقل مقاس</label>
            <input id="pk-bmin" className="input" type="number" step="any" value={form.basis.min} onChange={setBasis('min')} />
          </div>
          <div className="field">
            <label htmlFor="pk-bmax">أكبر مقاس</label>
            <input id="pk-bmax" className="input" type="number" step="any" value={form.basis.max} onChange={setBasis('max')} />
          </div>
        </div>
      </fieldset>

      <div className="stack-sm">
        <strong>المنتجات</strong>
        <datalist id="pk-catalog">
          {catalog.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
        {form.items.map((it, idx) => {
          const item = nameOf(it.masterItemId);
          return (
            <div key={idx} className="pk-item">
              <input
                className="input"
                list="pk-catalog"
                defaultValue={item?.name || ''}
                placeholder="اكتب اسم المنتج"
                onChange={(e) => {
                  const hit = catalog.find((c) => c.name === e.target.value);
                  setItem(idx, 'masterItemId', hit ? hit.id : '');
                }}
                aria-label="المنتج"
              />
              <label className="pk-item__num">
                <span>لكل {form.basis.unit || 'وحدة'}</span>
                <input className="input" type="number" step="any" min="0" value={it.perUnit} onChange={(e) => setItem(idx, 'perUnit', e.target.value)} />
              </label>
              <label className="pk-item__num">
                <span>ثابت</span>
                <input className="input" type="number" step="any" min="0" value={it.fixed} onChange={(e) => setItem(idx, 'fixed', e.target.value)} />
              </label>
              <span className="xsmall muted">{item?.defaultUnit || ''}</span>
              <input className="input" value={it.note} onChange={(e) => setItem(idx, 'note', e.target.value)} placeholder="ملاحظة للعميل (اختياري)" aria-label="ملاحظة" />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))} aria-label="شيل المنتج">
                <Icon name="x" size={16} />
              </button>
            </div>
          );
        })}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm((f) => ({ ...f, items: [...f.items, { masterItemId: '', perUnit: 0, fixed: 0, note: '' }] }))}>
          <Icon name="plus" size={16} /> ضيف منتج
        </button>
      </div>

      <label className="check">
        <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} /> الباقة ظاهرة للعملاء
      </label>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      <div className="btn-group">
        <button type="submit" className="btn btn-cta" disabled={busy}>
          {busy ? <Spinner small /> : null} احفظ
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          رجوع
        </button>
      </div>
    </form>
  );
}
