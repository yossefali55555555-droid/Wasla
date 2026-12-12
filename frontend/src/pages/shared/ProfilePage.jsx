import InviteCard from '../../components/common/InviteCard.jsx';
import SitesCard from '../../components/common/SitesCard.jsx';
import { Link } from 'react-router-dom';
import VehicleFields, { toNumberOrEmpty } from '../../components/driver/VehicleFields.jsx';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import MapPicker from '../../components/maps/MapPicker.jsx';
import { Spinner, FieldError, AccountStatus } from '../../components/common/Feedback.jsx';
import { ROLE_LABELS } from '../../utils/format.js';
import { PushSettingsCard } from '../../components/common/PushNotifications.jsx';
import Icon from '../../components/common/Icon.jsx';

/** Profile for contractors and suppliers. Suppliers also manage location + payment info. */
export default function ProfilePage() {
  useDocumentTitle('حسابي');
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  const isSupplier = user.role === 'supplier';
  const isDriver = user.role === 'driver';
  const [vehicle, setVehicle] = useState({
    vehicleType: user.vehicle?.type || '',
    plate: user.vehicle?.plate || '',
    capacityTons: user.vehicle?.capacityTons ?? ''
  });
  const [form, setForm] = useState({
    name: user.name || '',
    company: user.company || '',
    phone: user.phone || '',
    address: user.address || '',
    paymentNumber: user.paymentNumber || '',
    accountNumber: user.accountNumber || ''
  });
  const [delivery, setDelivery] = useState({ days: user.delivery ? String(user.delivery.days) : '' });
  const [location, setLocation] = useState(user.location ? { ...user.location, source: 'saved' } : null);
  const [editLocation, setEditLocation] = useState(isSupplier && !user.location);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (form.name.trim().length < 2) next.name = 'اكتب اسمك.';
    if (!/^\+?[\d\s-]{8,20}$/.test(form.phone.trim())) next.phone = 'رقم الموبايل مش صحيح.';
    if (isSupplier && form.paymentNumber.trim().length < 6) next.paymentNumber = 'رقم الدفع مطلوب.';
    if (isSupplier && !location) next.location = 'حدد مكان نشاطك.';
    if (isSupplier && location && location.source === 'default') next.location = 'حرّك الدبوس لمكان نشاطك الحقيقي.';
    if (isDriver && !vehicle.vehicleType) next.vehicleType = 'اختار نوع العربية.';
    const cap = toNumberOrEmpty(vehicle.capacityTons);
    if (isDriver && cap !== '' && !(cap > 0 && cap <= 100)) next.capacityTons = 'الحمولة رقم من ١ لـ ١٠٠ طن.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        paymentNumber: form.paymentNumber.trim(),
        accountNumber: form.accountNumber.trim()
      };
      if (isSupplier && delivery.days !== '') payload.delivery = { days: Number(delivery.days) };
      if (location && location.source !== 'default') payload.location = { lat: location.lat, lng: location.lng };
      if (isDriver) {
        payload.vehicleType = vehicle.vehicleType;
        payload.plate = vehicle.plate.trim();
        payload.capacityTons = cap === '' ? null : cap;
      }
      await updateProfile(payload);
      setEditLocation(false);
      toast.success('بياناتك اتحفظت.');
    } catch (err) {
      setErrors(err.fields || {});
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>حسابي</h1>
          <p>
            {ROLE_LABELS[user.role]}، <span className="ltr">{user.email}</span>
          </p>
        </div>
        <AccountStatus status={user.status} />
      </div>

      {user.status === 'approved' && user.role !== 'staff' ? <InviteCard role={user.role} /> : null}

      <form className="card form" onSubmit={submit} noValidate>
        <div className="form-grid two">
          <div className="field">
            <label htmlFor="p-name">الاسم</label>
            <input id="p-name" className={`input ${errors.name ? 'invalid' : ''}`} value={form.name} onChange={set('name')} />
            <FieldError message={errors.name} />
          </div>
          <div className="field">
            <label htmlFor="p-company">الشركة / المحل</label>
            <input id="p-company" className="input" value={form.company} onChange={set('company')} />
          </div>
          <div className="field">
            <label htmlFor="p-phone">الموبايل</label>
            <input
              id="p-phone"
              className={`input ltr ${errors.phone ? 'invalid' : ''}`}
              style={{ width: '100%' }}
              value={form.phone}
              onChange={set('phone')}
              inputMode="tel"
            />
            <FieldError message={errors.phone} />
          </div>
          <div className="field">
            <label htmlFor="p-address">العنوان</label>
            <input id="p-address" className="input" value={form.address} onChange={set('address')} />
          </div>
        </div>

        {isDriver ? (
          <div className="card card-muted stack-sm">
            <h2 className="mb-0">عربيتك</h2>
            <VehicleFields value={vehicle} onChange={setVehicle} errors={errors} idPrefix="p-v" />
          </div>
        ) : null}

        {isSupplier ? (
          <div className="card card-muted stack">
            <h2 className="mb-0">بيانات الدفع</h2>
            <div className="form-grid two">
              <div className="field">
                <label htmlFor="p-payment">رقم الدفع (فودافون كاش / إنستاباي)*</label>
                <input
                  id="p-payment"
                  className={`input ltr ${errors.paymentNumber ? 'invalid' : ''}`}
                  style={{ width: '100%' }}
                  value={form.paymentNumber}
                  onChange={set('paymentNumber')}
                />
                <FieldError message={errors.paymentNumber} />
              </div>
              <div className="field">
                <label htmlFor="p-account">رقم الحساب البنكي (اختياري)</label>
                <input id="p-account" className="input ltr" style={{ width: '100%' }} value={form.accountNumber} onChange={set('accountNumber')} />
              </div>
            </div>

            <h2 className="mb-0" id="delivery">ميعاد التسليم</h2>
            <p className="small muted mb-0">
              المقاول بيشوفه جنب كل عرض قبل ما يطلب. سعر النقل وصلة بتحسبه لكل طلب حسب الكمية والمسافة، والمقاول بيدفعه للي وصّل، سواء سواق وصلة أو عربيتك.
            </p>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="p-ddays">بيوصل عادةً</label>
                <select id="p-ddays" className="select" value={delivery.days} onChange={(e) => setDelivery((d) => ({ ...d, days: e.target.value }))}>
                  <option value="">اختار</option>
                  <option value="0">في نفس اليوم</option>
                  <option value="1">بكرة</option>
                  <option value="2">بعد يومين</option>
                  <option value="3">خلال ٣ أيام</option>
                  <option value="5">خلال ٥ أيام</option>
                  <option value="7">خلال أسبوع</option>
                </select>
              </div>
            </div>

            <h2 className="mb-0">مكان النشاط</h2>
            {editLocation ? (
              <>
                <MapPicker
                  idPrefix="profile"
                  name="business"
                  label="حرّك الدبوس لمكان النشاط"
                  value={location}
                  onChange={setLocation}
                  autoLocate={!user.location}
                />
                <FieldError message={errors.location} />
              </>
            ) : (
              <div className="row-between">
                <span className="small">
                  {location ? (
                    <span className="ltr">
                      {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                    </span>
                  ) : (
                    'مفيش مكان محدد'
                  )}
                </span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditLocation(true)}>
                  غيّر المكان على الخريطة
                </button>
              </div>
            )}
          </div>
        ) : null}

        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? <Spinner small /> : null} احفظ التعديلات
        </button>
      </form>

      <div className="stack mt-4">
        {user.role === 'contractor' ? <SitesCard /> : null}
        {user.role === 'supplier' ? (
          <section className="card row-between" data-testid="warehouses-link">
            <div>
              <h2 className="mb-0">
                <Icon name="store" size={20} /> مخازني
              </h2>
              <p className="muted small mb-0">إدارة المخازن وتحليل كل مخزن والناقص فيه بقوا في صفحة لوحدهم.</p>
            </div>
            <Link to="/supplier/warehouses" className="btn btn-outline btn-sm">
              افتح مخازني
            </Link>
          </section>
        ) : null}
        <PushSettingsCard />
        <EmailNotificationsCard />
      </div>
    </div>
  );
}

/** Email notifications on/off (emails are only sent once email is set up on the server). */
function EmailNotificationsCard() {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const on = user.emailNotifications !== false;

  const toggle = async () => {
    setBusy(true);
    try {
      await updateProfile({
        name: user.name,
        company: user.company || '',
        phone: user.phone,
        address: user.address || '',
        paymentNumber: user.paymentNumber || '',
        accountNumber: user.accountNumber || '',
        emailNotifications: !on
      });
      toast.success(on ? 'اتقفلت الإشعارات بالإيميل.' : 'اتفعّلت الإشعارات بالإيميل.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card push-card">
      <div className="push-card__text">
        <h2 className="mb-0">
          <Icon name="inbox" size={20} /> إشعارات بالإيميل
        </h2>
        <p className="muted mb-0">
          {on ? 'شغالة: نسخة من الإشعارات المهمة بتوصل على' : 'مقفولة: مش هيوصلك إيميلات على'} <span className="ltr">{user.email}</span>.
        </p>
      </div>
      <button type="button" className={`btn ${on ? 'btn-outline' : 'btn-cta'}`} onClick={toggle} disabled={busy} data-testid="email-toggle">
        {busy ? <Spinner small /> : null} {on ? 'اقفلها' : 'فعّلها'}
      </button>
    </div>
  );
}
