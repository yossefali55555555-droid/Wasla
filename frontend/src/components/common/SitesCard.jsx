import { useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import MapPicker from '../maps/MapPicker.jsx';
import { Spinner } from './Feedback.jsx';
import Modal from './Modal.jsx';
import { authService } from '../../services/auth.js';
import Icon from './Icon.jsx';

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
export default function SitesCard({ kind = 'site' }) {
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
