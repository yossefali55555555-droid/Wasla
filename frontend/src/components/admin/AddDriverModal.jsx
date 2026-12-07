import { useState } from 'react';
import { useToast } from '../../context/ToastContext.jsx';
import Modal from '../common/Modal.jsx';
import { FieldError, Spinner } from '../common/Feedback.jsx';
import Icon from '../common/Icon.jsx';
import VehicleFields, { toNumberOrEmpty } from '../driver/VehicleFields.jsx';
import { driverService } from '../../services/driver.js';

const EMPTY = { name: '', phone: '', email: '', address: '' };

/**
 * Admin adds a driver. The account is active right away; the admin gets a
 * one-time link to send the driver, who opens it and picks their own password.
 */
export default function AddDriverModal({ open, onClose, onCreated }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [vehicle, setVehicle] = useState({ vehicleType: '', plate: '', capacityTons: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const close = () => {
    if (busy) return;
    setForm(EMPTY);
    setVehicle({ vehicleType: '', plate: '', capacityTons: '' });
    setErrors({});
    setCreated(null);
    onClose();
  };

  const submit = async () => {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'اكتب اسم السواق.';
    if (!/^\+?[\d\s-]{8,20}$/.test(form.phone.trim())) next.phone = 'رقم الموبايل مش صحيح.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'الإيميل مش صحيح.';
    if (!vehicle.vehicleType) next.vehicleType = 'اختار نوع العربية.';
    const cap = toNumberOrEmpty(vehicle.capacityTons);
    if (cap !== '' && !(cap > 0 && cap <= 100)) next.capacityTons = 'الحمولة رقم من ١ لـ ١٠٠ طن.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const r = await driverService.createDriver({
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        vehicleType: vehicle.vehicleType,
        plate: vehicle.plate.trim(),
        ...(cap !== '' ? { capacityTons: cap } : {})
      });
      setCreated(r);
      onCreated?.(r.user);
      toast.success(`اتعمل حساب ${r.user.name}.`);
    } catch (err) {
      setErrors(err.fields || {});
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created.setPasswordUrl);
      toast.success('اتنسخ اللينك.');
    } catch {
      toast.error('علّم على اللينك وانسخه بإيدك.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={created ? `حساب ${created.user.name} جاهز` : 'ضيف سواق'}
      footer={
        created ? (
          <>
            <button type="button" className="btn btn-outline" onClick={close}>
              قفل
            </button>
            <button type="button" className="btn btn-primary" onClick={copy}>
              <Icon name="clipboard" size={18} /> انسخ اللينك
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-outline" onClick={close} disabled={busy}>
              رجوع
            </button>
            <button type="button" className="btn btn-primary" onClick={submit} disabled={busy} data-testid="create-driver">
              {busy ? <Spinner small /> : <Icon name="plus" size={18} />} اعمل الحساب
            </button>
          </>
        )
      }
    >
      {created ? (
        <div className="stack-sm">
          <p>
            الحساب مفعّل. ابعت اللينك ده للسواق بنفسك (واتساب مثلًا). لما يفتحه بيختار كلمة السر، وبعدين يدخل بإيميله <span className="ltr">{created.user.email}</span>.
          </p>
          <p className="ltr small" style={{ overflowWrap: 'anywhere', userSelect: 'all' }} data-testid="driver-link">
            {created.setPasswordUrl}
          </p>
          <p className="xsmall muted mb-0">اللينك شغال مرة واحدة لمدة ٢٤ ساعة. لو خلص، طلّع واحد جديد من «لينك كلمة سر» في صفحة الحسابات.</p>
        </div>
      ) : (
        <div className="stack-sm">
          <div className="form-grid two">
            <div className="field">
              <label htmlFor="d-name">
                الاسم<span className="required">*</span>
              </label>
              <input id="d-name" className={`input ${errors.name ? 'invalid' : ''}`} value={form.name} onChange={set('name')} />
              <FieldError message={errors.name} />
            </div>
            <div className="field">
              <label htmlFor="d-phone">
                الموبايل<span className="required">*</span>
              </label>
              <input id="d-phone" className={`input ltr ${errors.phone ? 'invalid' : ''}`} value={form.phone} onChange={set('phone')} inputMode="tel" placeholder="01xxxxxxxxx" />
              <FieldError message={errors.phone} />
            </div>
            <div className="field">
              <label htmlFor="d-email">
                الإيميل<span className="required">*</span>
              </label>
              <input id="d-email" type="email" className={`input ltr ${errors.email ? 'invalid' : ''}`} value={form.email} onChange={set('email')} />
              <FieldError message={errors.email} />
            </div>
            <div className="field">
              <label htmlFor="d-address">المنطقة</label>
              <input id="d-address" className="input" value={form.address} onChange={set('address')} placeholder="مثلًا: مدينة نصر" />
            </div>
          </div>
          <VehicleFields value={vehicle} onChange={setVehicle} errors={errors} idPrefix="d-v" />
        </div>
      )}
    </Modal>
  );
}
