import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Spinner, FieldError } from '../../components/common/Feedback.jsx';
import MapPicker from '../../components/maps/MapPicker.jsx';
import { homePathFor } from '../../utils/format.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { savedInviteCode, clearInviteCode } from '../../utils/invite.js';
import { api } from '../../services/api.js';
import VehicleFields, { toNumberOrEmpty } from '../../components/driver/VehicleFields.jsx';
import BrandLogo from '../../components/common/BrandLogo.jsx';
import Icon from '../../components/common/Icon.jsx';


const EMPTY = {
  name: '',
  company: '',
  phone: '',
  email: '',
  password: '',
  confirmPassword: '',
  address: '',
  paymentNumber: '',
  accountNumber: ''
};

export default function Register() {
  useDocumentTitle('حساب جديد');
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [role, setRole] = useState(() => {
    const r = new URLSearchParams(window.location.search).get('role');
    return ['contractor', 'supplier', 'driver', 'customer'].includes(r) ? r : 'contractor';
  });
  // Came from someone's invite link: show who invited them and link the accounts.
  const [invite] = useState(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('ref');
    return fromUrl && /^[A-Za-z0-9]{4,12}$/.test(fromUrl) ? fromUrl.toUpperCase() : savedInviteCode();
  });
  const [inviter, setInviter] = useState(null);
  useEffect(() => {
    if (!invite) return;
    api
      .get(`/public/invite/${invite}`)
      .then((r) => (r.valid ? setInviter(r.name) : null))
      .catch(() => null);
  }, [invite]);
  const [form, setForm] = useState(EMPTY);
  const [location, setLocation] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  const isSupplier = role === 'supplier';
  const isDriver = role === 'driver';
  const [vehicle, setVehicle] = useState({ vehicleType: '', plate: '', capacityTons: '' });

  const validate = () => {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'اكتب اسمك (حرفين على الأقل).';
    if (!/^\+?[\d\s-]{8,20}$/.test(form.phone.trim())) next.phone = 'رقم الموبايل مش صحيح.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'الإيميل مش صحيح.';
    if (form.password.length < 8) next.password = 'كلمة السر 8 حروف على الأقل.';
    else if (!/\d/.test(form.password) || !/[A-Za-z؀-ۿ]/.test(form.password)) next.password = 'كلمة السر لازم يكون فيها حروف وأرقام.';
    if (form.password !== form.confirmPassword) next.confirmPassword = 'كلمتين السر مش زي بعض.';
    if (isSupplier) {
      if (!location) next.location = 'حدد مكان نشاطك على الخريطة.';
      else if (location.source === 'default') next.location = 'الدبوس لسه على المكان الافتراضي — حرّكه لمكان نشاطك أو استخدم موقعك الحالي.';
      if (form.paymentNumber.trim().length < 6) next.paymentNumber = 'رقم الدفع (فودافون كاش / إنستاباي) مطلوب.';
    }
    if (isDriver) {
      if (!vehicle.vehicleType) next.vehicleType = 'اختار نوع العربية.';
      const cap = toNumberOrEmpty(vehicle.capacityTons);
      if (cap !== '' && !(cap > 0 && cap <= 100)) next.capacityTons = 'الحمولة رقم من ١ لـ ١٠٠ طن.';
    }
    return next;
  };

  const submit = async (event) => {
    event.preventDefault();
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error(Object.values(next)[0]);
      return;
    }
    setBusy(true);
    try {
      const payload = {
        role,
        name: form.name.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        password: form.password,
        address: form.address.trim()
      };
      if (isSupplier) {
        payload.location = { lat: location.lat, lng: location.lng };
        payload.paymentNumber = form.paymentNumber.trim();
        payload.accountNumber = form.accountNumber.trim();
      } else if (location && location.source !== 'default') {
        payload.location = { lat: location.lat, lng: location.lng };
      }
      if (isDriver) {
        payload.vehicleType = vehicle.vehicleType;
        payload.plate = vehicle.plate.trim();
        if (toNumberOrEmpty(vehicle.capacityTons) !== '') payload.capacityTons = toNumberOrEmpty(vehicle.capacityTons);
      }
      if (invite) payload.ref = invite;
      const user = await register(payload);
      clearInviteCode();
      navigate(homePathFor(user), { replace: true });
      toast.success('اتسجلت بنجاح! حسابك دلوقتي تحت المراجعة.');
    } catch (err) {
      setErrors(err.fields || {});
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="card auth-card" style={{ maxWidth: 720 }}>
        <div className="auth-card__logo">
          <BrandLogo />
        </div>
        <h1 style={{ textAlign: 'center', fontSize: 'var(--fs-xl)' }}>افتح حساب على وصلة</h1>
        <p className="auth-sub">
          {role === 'customer' ? 'التسجيل مجاني، وتقدر تطلب على طول بعد ما تسجّل.' : 'التسجيل مجاني. الإدارة هتراجع حسابك وتفعّله في أقرب وقت.'}
        </p>

        {inviter ? (
          <p className="alert alert-success" data-testid="invited-by">
            <Icon name="users" size={18} /> {inviter} عازمك على وصلة.
          </p>
        ) : null}
        <form className="form" onSubmit={submit} noValidate>
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label mb-3">أنت مين؟</legend>
            <div className="role-picker">
              {[
                { value: 'contractor', icon: 'hardhat', title: 'مقاول', hint: 'بشتري مواد للموقع' },
                { value: 'supplier', icon: 'store', title: 'مورد', hint: 'ببيع مواد بناء' },
                { value: 'driver', icon: 'truck', title: 'سواق', hint: 'بوصّل الطلبات للمواقع' },
                { value: 'customer', icon: 'home', title: 'صاحب بيت', hint: 'بشطّب أو بصلّح بيتي' }
              ].map((option) => (
                <label key={option.value} className={`role-option ${role === option.value ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="role"
                    value={option.value}
                    checked={role === option.value}
                    onChange={() => setRole(option.value)}
                    data-testid={`role-${option.value}`}
                  />
                  <span className="role-icon" aria-hidden="true">
                    <Icon name={option.icon} size={26} />
                  </span>
                  <strong>{option.title}</strong>
                  <span className="xsmall muted">{option.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {isDriver ? (
            <div className="card card-muted stack-sm">
              <h2 className="h3 mb-0">
                <Icon name="truck" /> عربيتك
              </h2>
              <VehicleFields value={vehicle} onChange={setVehicle} errors={errors} idPrefix="reg-v" />
            </div>
          ) : null}

          <div className="form-grid two">
            <div className="field">
              <label htmlFor="reg-name">
                الاسم<span className="required">*</span>
              </label>
              <input id="reg-name" className={`input ${errors.name ? 'invalid' : ''}`} value={form.name} onChange={set('name')} autoComplete="name" />
              <FieldError message={errors.name} />
            </div>
            {role !== 'customer' ? (
              <div className="field">
                <label htmlFor="reg-company">اسم الشركة / المحل</label>
                <input id="reg-company" className="input" value={form.company} onChange={set('company')} autoComplete="organization" />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="reg-phone">
                الموبايل<span className="required">*</span>
              </label>
              <input
                id="reg-phone"
                className={`input ltr ${errors.phone ? 'invalid' : ''}`}
                style={{ width: '100%' }}
                value={form.phone}
                onChange={set('phone')}
                inputMode="tel"
                autoComplete="tel"
                placeholder="01xxxxxxxxx"
              />
              <FieldError message={errors.phone} />
            </div>
            <div className="field">
              <label htmlFor="reg-email">
                الإيميل<span className="required">*</span>
              </label>
              <input
                id="reg-email"
                type="email"
                className={`input ltr ${errors.email ? 'invalid' : ''}`}
                style={{ width: '100%' }}
                value={form.email}
                onChange={set('email')}
                inputMode="email"
                autoComplete="email"
              />
              <FieldError message={errors.email} />
            </div>
            <div className="field">
              <label htmlFor="reg-password">
                كلمة السر<span className="required">*</span>
              </label>
              <input
                id="reg-password"
                type="password"
                className={`input ${errors.password ? 'invalid' : ''}`}
                value={form.password}
                onChange={set('password')}
                autoComplete="new-password"
              />
              <span className="field-hint">8 حروف على الأقل، فيها حروف وأرقام.</span>
              <FieldError message={errors.password} />
            </div>
            <div className="field">
              <label htmlFor="reg-confirm">
                أكّد كلمة السر<span className="required">*</span>
              </label>
              <input
                id="reg-confirm"
                type="password"
                className={`input ${errors.confirmPassword ? 'invalid' : ''}`}
                value={form.confirmPassword}
                onChange={set('confirmPassword')}
                autoComplete="new-password"
              />
              <FieldError message={errors.confirmPassword} />
            </div>
            <div className="field span-2">
              <label htmlFor="reg-address">العنوان</label>
              <input id="reg-address" className="input" value={form.address} onChange={set('address')} autoComplete="street-address" />
            </div>
          </div>

          {isSupplier ? (
            <div className="card card-muted stack">
              <h3 className="mb-0">بيانات المورد</h3>
              <div className="form-grid two">
                <div className="field">
                  <label htmlFor="reg-payment">
                    رقم الدفع (فودافون كاش / إنستاباي)<span className="required">*</span>
                  </label>
                  <input
                    id="reg-payment"
                    className={`input ltr ${errors.paymentNumber ? 'invalid' : ''}`}
                    style={{ width: '100%' }}
                    value={form.paymentNumber}
                    onChange={set('paymentNumber')}
                  />
                  <FieldError message={errors.paymentNumber} />
                </div>
                <div className="field">
                  <label htmlFor="reg-account">رقم الحساب البنكي (اختياري)</label>
                  <input
                    id="reg-account"
                    className="input ltr"
                    style={{ width: '100%' }}
                    value={form.accountNumber}
                    onChange={set('accountNumber')}
                  />
                </div>
              </div>
              <MapPicker
                idPrefix="register"
                name="business"
                label="مكان النشاط على الخريطة *"
                value={location}
                onChange={setLocation}
                onAddress={(address) => setForm((prev) => (prev.address ? prev : { ...prev, address }))}
              />
              <FieldError message={errors.location || errors['location.lat']} />
            </div>
          ) : null}

          <button type="submit" className="btn btn-cta btn-lg btn-block" disabled={busy} data-testid="register-submit">
            {busy ? <Spinner small /> : null} سجّل حسابي
          </button>
        </form>

        <p className="mt-4 mb-0" style={{ textAlign: 'center' }}>
          عندك حساب؟ <Link to="/login">سجّل دخول</Link>
        </p>
      </div>
    </div>
  );
}
