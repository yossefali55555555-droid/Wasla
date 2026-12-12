import InviteCard from '../../components/common/InviteCard.jsx';
import VehicleFields, { toNumberOrEmpty } from '../../components/driver/VehicleFields.jsx';
import { useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import MapPicker from '../../components/maps/MapPicker.jsx';
import { Spinner, FieldError, AccountStatus } from '../../components/common/Feedback.jsx';
import { ROLE_LABELS } from '../../utils/format.js';
import { PushSettingsCard } from '../../components/common/PushNotifications.jsx';
import Modal from '../../components/common/Modal.jsx';
import { authService } from '../../services/auth.js';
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
        {user.role === 'supplier' ? <SitesCard kind="warehouse" /> : null}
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

const PLACE_KINDS = {
  site: {
    list: (u) => u.sites || [],
    add: (v) => authService.addSite(v),
    update: (id, v) => authService.updateSite(id, v),
    remove: (id) => authService.deleteSite(id),
    title: 'مواقع مشاريعي',
    icon: 'pin',
    addLabel: 'ضيف موقع',
    hint: 'احفظ أماكن مشاريعك، وفي أي طلب اختار الموقع بدل ما تحدده على الخريطة كل مرة.',
    empty: 'لسه مفيش مواقع محفوظة.',
    newTitle: 'موقع مشروع جديد',
    editTitle: 'تعديل الموقع',
    nameLabel: 'اسم الموقع',
    namePh: 'مثلًا: عمارة التجمع، فيلا الشيخ زايد',
    mapLabel: 'مكان الموقع *',
    saved: 'اتحفظ الموقع.',
    testid: 'sites-card'
  },
  warehouse: {
    list: (u) => u.warehouses || [],
    add: (v) => authService.addWarehouse(v),
    update: (id, v) => authService.updateWarehouse(id, v),
    remove: (id) => authService.deleteWarehouse(id),
    title: 'مخازني',
    icon: 'store',
    addLabel: 'ضيف مخزن',
    hint: 'كل عرض بيطلع من مخزن من دول. المسافة والنقل ومكان تحميل السواق بيتحسبوا من المخزن.',
    empty: 'لسه مفيش مخازن. لازم تضيف مخزن واحد على الأقل عشان تضيف عروض.',
    newTitle: 'مخزن جديد',
    editTitle: 'تعديل المخزن',
    nameLabel: 'اسم المخزن',
    namePh: 'مثلًا: مخزن العبور، مخزن ٦ أكتوبر',
    mapLabel: 'مكان المخزن *',
    saved: 'اتحفظ المخزن.',
    testid: 'warehouses-card'
  }
};

/** Saved places: a contractor's project sites, or a supplier's warehouses. */
function SitesCard({ kind = 'site' }) {
  const K = PLACE_KINDS[kind];
  const { user, setUser } = useAuth();
  const toast = useToast();
  const mapRef = useRef(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', address: '', location: null });
  const [busy, setBusy] = useState(false);
  const sites = K.list(user);

  const remove = async (site) => {
    try {
      setUser(await K.remove(site.id));
      toast.success(`اتمسح «${site.name}».`);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const openEdit = (site) => {
    setForm({ name: site.name, address: site.address || '', location: site.location });
    setEditingId(site.id);
    setAdding(true);
  };

  const save = async (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2 || !form.location) {
      toast.error('اكتب الاسم وحدد المكان على الخريطة.');
      return;
    }
    setBusy(true);
    try {
      const body = { name: form.name.trim(), address: form.address.trim(), location: { lat: form.location.lat, lng: form.location.lng } };
      setUser(await (editingId ? K.update(editingId, body) : K.add(body)));
      setAdding(false);
      setEditingId(null);
      setForm({ name: '', address: '', location: null });
      toast.success(K.saved);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" data-testid={K.testid} id={kind === 'warehouse' ? 'warehouses' : undefined}>
      <div className="row-between">
        <h2 className="mb-0">
          <Icon name={K.icon} size={20} /> {K.title}
        </h2>
        {sites.length < 20 ? (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setEditingId(null);
              setForm({ name: '', address: '', location: null });
              setAdding(true);
            }}
          >
            <Icon name="plus" size={16} /> {K.addLabel}
          </button>
        ) : null}
      </div>
      <p className="muted small">{K.hint}</p>
      {sites.length ? (
        <ul className="sites-list">
          {sites.map((site) => (
            <li key={site.id}>
              <span>
                <strong>{site.name}</strong>
                {site.address ? <span className="muted small"> ({site.address})</span> : null}
              </span>
              <span className="btn-group">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(site)}>
                  عدّل
                </button>
                <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => remove(site)}>
                  امسح
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={`mb-0 small${kind === 'warehouse' ? ' text-warning' : ''}`}>{K.empty}</p>
      )}

      {adding ? (
        <Modal
          open
          size="lg"
          title={editingId ? K.editTitle : K.newTitle}
          onClose={busy ? undefined : () => setAdding(false)}
          onOpened={() => mapRef.current?.invalidateSize()}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setAdding(false)} disabled={busy}>
                رجوع
              </button>
              <button type="submit" form="site-form" className="btn btn-primary" disabled={busy}>
                {busy ? <Spinner small /> : null} احفظ
              </button>
            </>
          }
        >
          <form id="site-form" className="form" onSubmit={save} noValidate>
            <div className="field">
              <label htmlFor="site-name">{K.nameLabel}</label>
              <input
                id="site-name"
                className="input"
                maxLength={60}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder={K.namePh}
                required
              />
            </div>
            <MapPicker
              ref={mapRef}
              idPrefix="site"
              name="site"
              label={K.mapLabel}
              value={form.location}
              onChange={(location) => setForm((f) => ({ ...f, location }))}
              onAddress={(address) => setForm((f) => ({ ...f, address: f.address || address }))}
            />
            <div className="field">
              <label htmlFor="site-address">العنوان بالتفصيل</label>
              <input
                id="site-address"
                className="input"
                maxLength={300}
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </div>
          </form>
        </Modal>
      ) : null}
    </section>
  );
}
