import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { authService } from '../../services/auth.js';
import Icon from '../common/Icon.jsx';
import { Spinner } from '../common/Feedback.jsx';

/**
 * Contractor's saved project sites inside the order forms: pick one to fill
 * the map and address, or save the current spot for next time.
 */
export default function SiteSelector({ location, address, onPick, idPrefix = 'site' }) {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [selected, setSelected] = useState('');
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user || user.role !== 'contractor') return null;
  const sites = user.sites || [];

  const pick = (id) => {
    setSelected(id);
    const site = sites.find((s) => s.id === id);
    if (site) onPick({ location: { ...site.location, source: 'search' }, address: site.address, siteId: site.id });
    else onPick({ siteId: null });
  };

  const save = async () => {
    if (name.trim().length < 2) {
      toast.error('اكتب اسم للموقع (حرفين على الأقل).');
      return;
    }
    if (!location) {
      toast.error('حدد المكان على الخريطة الأول.');
      return;
    }
    setBusy(true);
    try {
      const updated = await authService.addSite({ name: name.trim(), address: (address || '').trim(), location: { lat: location.lat, lng: location.lng } });
      setUser(updated);
      const added = updated.sites[updated.sites.length - 1];
      setSelected(added?.id || '');
      if (added) onPick({ siteId: added.id });
      setSaving(false);
      setName('');
      toast.success('اتحفظ الموقع. هتلاقيه هنا في الطلبات الجاية.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="site-selector">
      {sites.length ? (
        <div className="field mb-0">
          <label htmlFor={`${idPrefix}-saved`}>مواقع مشاريعي</label>
          <select id={`${idPrefix}-saved`} className="select" value={selected} onChange={(e) => pick(e.target.value)} data-testid="site-select">
            <option value="">اختار موقع محفوظ، أو حدد مكان جديد على الخريطة</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
                {site.address ? ` (${site.address})` : ''}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {saving ? (
        <div className="site-save">
          <input
            className="input"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="اسم الموقع، مثلًا: عمارة التجمع"
            aria-label="اسم الموقع"
            autoFocus
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={busy}>
            {busy ? <Spinner small /> : null} احفظ
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setSaving(false)} disabled={busy}>
            إلغاء
          </button>
        </div>
      ) : !selected && sites.length < 20 ? (
        <button type="button" className="link-btn small" onClick={() => setSaving(true)} data-testid="site-save-open">
          <Icon name="pin" size={14} /> احفظ المكان ده في مواقعي
        </button>
      ) : null}
    </div>
  );
}
