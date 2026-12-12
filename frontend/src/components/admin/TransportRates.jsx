import { useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading, ErrorState, Spinner, FieldError } from '../common/Feedback.jsx';
import Icon from '../common/Icon.jsx';
import { VEHICLE_TYPES } from '../driver/VehicleFields.jsx';

const toForm = (r) => ({
  roadFactor: String(r.roadFactor),
  vehicles: r.vehicles.map((v) => ({ ...v, maxTons: String(v.maxTons), base: String(v.base), perKm: String(v.perKm), min: String(v.min), bulkOnly: Boolean(v.bulkOnly) }))
});

/**
 * Wasla's transport price table. Every order's transport is
 * (opening + per km × road km), at least the minimum, × trips, on the
 * cheapest truck that fits. Changes apply to new orders only.
 */
export default function TransportRates() {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [error, setError] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api
      .get('/admin/transport-rates')
      .then((d) => {
        setForm(toForm(d.rates));
        setDefaults(d.defaults);
      })
      .catch(setError);
  useEffect(() => {
    load();
  }, []);

  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!form) return <Loading label="بنجيب أسعار النقل" />;

  const setV = (i, key) => (e) => setForm((f) => ({ ...f, vehicles: f.vehicles.map((v, j) => (j === i ? { ...v, [key]: key === 'bulkOnly' ? e.target.checked : e.target.value } : v)) }));
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setSaveError('');
    try {
      const body = {
        roadFactor: Number(form.roadFactor),
        vehicles: form.vehicles.map((v) => ({ type: v.type.trim(), maxTons: Number(v.maxTons), base: Number(v.base), perKm: Number(v.perKm), min: Number(v.min), bulkOnly: v.bulkOnly }))
      };
      const d = await api.put('/admin/transport-rates', body);
      setForm(toForm(d.rates));
      toast.success('اتحفظت أسعار النقل. هتتطبق على الطلبات الجديدة.');
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" onSubmit={save} aria-labelledby="rates-title" data-testid="transport-rates">
      <div>
        <h2 id="rates-title" className="mb-0">
          <Icon name="truck" size={20} /> أسعار النقل
        </h2>
        <p className="small muted mb-0">
          نقل كل طلب = (فتحة العداد + سعر الكيلو × مسافة الطريق)، ومش أقل من الحد الأدنى، × عدد النقلات. السيستم بيختار أرخص عربية تشيل الحمولة، والتوصيلة بتظهر بس للسواقين اللي عربيتهم من النوع ده. سعر الكيلو بيغطي رجوع العربية فاضية. الطلبات القديمة مش بتتأثر.
        </p>
      </div>
      <div className="table-wrap">
        <table className="table table-fit">
          <thead>
            <tr>
              <th>العربية</th>
              <th>الحمولة (طن)</th>
              <th>فتحة العداد</th>
              <th>الكيلو</th>
              <th>الحد الأدنى</th>
              <th>للرمل والزلط بس</th>
              <th aria-label="شيل" />
            </tr>
          </thead>
          <tbody>
            {form.vehicles.map((v, i) => (
              <tr key={i}>
                <td>
                  <select className="select input-sm" aria-label="نوع العربية" value={v.type} onChange={setV(i, 'type')}>
                    <option value="">اختار</option>
                    {VEHICLE_TYPES.filter((t) => t !== 'تاني').map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </td>
                <td><input className="input input-sm ltr" inputMode="decimal" aria-label={`حمولة ${v.type}`} value={v.maxTons} onChange={setV(i, 'maxTons')} /></td>
                <td><input className="input input-sm ltr" inputMode="decimal" aria-label={`فتحة عداد ${v.type}`} value={v.base} onChange={setV(i, 'base')} /></td>
                <td><input className="input input-sm ltr" inputMode="decimal" aria-label={`سعر الكيلو ${v.type}`} value={v.perKm} onChange={setV(i, 'perKm')} /></td>
                <td><input className="input input-sm ltr" inputMode="decimal" aria-label={`الحد الأدنى ${v.type}`} value={v.min} onChange={setV(i, 'min')} /></td>
                <td style={{ textAlign: 'center' }}><input type="checkbox" aria-label={`${v.type} للرمل والزلط بس`} checked={v.bulkOnly} onChange={setV(i, 'bulkOnly')} /></td>
                <td>
                  <button type="button" className="btn btn-ghost btn-sm" aria-label={`شيل ${v.type}`} onClick={() => setForm((f) => ({ ...f, vehicles: f.vehicles.filter((_, j) => j !== i) }))} disabled={form.vehicles.length === 1}>
                    شيل
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm((f) => ({ ...f, vehicles: [...f.vehicles, { type: '', maxTons: '', base: '', perKm: '', min: '', bulkOnly: false }] }))}>
          <Icon name="plus" size={16} /> ضيف عربية
        </button>
        <div className="field mb-0" style={{ maxWidth: 260 }}>
          <label htmlFor="rates-road">معامل الطريق</label>
          <input id="rates-road" className="input input-sm ltr" inputMode="decimal" value={form.roadFactor} onChange={(e) => setForm((f) => ({ ...f, roadFactor: e.target.value }))} />
          <span className="field-hint">الطريق أطول من الخط المستقيم بكام مرة. ١٫٣ يعني أطول بـ ٣٠٪.</span>
        </div>
      </div>
      <FieldError message={saveError} />
      <div className="btn-group">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <Spinner small /> : null} احفظ الأسعار
        </button>
        {defaults ? (
          <button type="button" className="btn btn-ghost" onClick={() => setForm(toForm(defaults))}>
            رجّع الأسعار المبدئية
          </button>
        ) : null}
      </div>
    </form>
  );
}
