import { FieldError } from '../common/Feedback.jsx';

export const VEHICLE_TYPES = ['ربع نقل', 'نص نقل', 'نقل جامبو', 'تريلا', 'قلاب', 'تروسيكل', 'تاني'];

/** Vehicle type (required), plate and load for driver accounts. */
export default function VehicleFields({ value, onChange, errors = {}, idPrefix = 'v' }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
  return (
    <div className="form-grid two">
      <div className="field">
        <label htmlFor={`${idPrefix}-type`}>
          نوع العربية<span className="required">*</span>
        </label>
        <select id={`${idPrefix}-type`} className={`select ${errors.vehicleType ? 'invalid' : ''}`} value={value.vehicleType} onChange={set('vehicleType')} data-testid="vehicle-type">
          <option value="">اختار…</option>
          {VEHICLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <FieldError message={errors.vehicleType} />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-plate`}>رقم العربية</label>
        <input id={`${idPrefix}-plate`} className="input" value={value.plate} onChange={set('plate')} placeholder="مثلًا: أ ب ج ١٢٣٤" />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-cap`}>الحمولة (طن)</label>
        <input id={`${idPrefix}-cap`} className={`input ${errors.capacityTons ? 'invalid' : ''}`} value={value.capacityTons} onChange={set('capacityTons')} inputMode="decimal" placeholder="مثلًا: ١٠" />
        <FieldError message={errors.capacityTons} />
      </div>
    </div>
  );
}

export const toNumberOrEmpty = (v) => {
  const t = String(v ?? '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g, '.').trim();
  return t === '' ? '' : Number(t);
};
