import FilePicker from '../common/FilePicker.jsx';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { driverService } from '../../services/driver.js';
import { apiUrl } from '../../services/api.js';
import { compressPhoto } from '../../utils/image.js';
import { Spinner } from '../common/Feedback.jsx';

const STATUS = {
  missing: { tone: 'warning', text: 'ارفع صورة رخصة القيادة عشان تقدر تقبل توصيلات. الإدارة بتراجعها الأول.' },
  submitted: { tone: 'info', text: 'رخصتك وصلت ومستنية مراجعة الإدارة. هيوصلك إشعار أول ما تتراجع.' },
  approved: { tone: 'success', text: 'رخصتك اتراجعت واتقبلت.' },
  rejected: { tone: 'danger', text: 'رخصتك ما اتقبلتش. ارفع صورة أوضح.' }
};

/** Driver uploads his licenses; shows the review status. */
export default function DriverLicenseCard({ compact = false }) {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [license, setLicense] = useState(user?.driverLicense || { status: 'missing' });
  const [files, setFiles] = useState({ license: null, vehicle: null });
  const [busy, setBusy] = useState(false);
  if (!user || user.role !== 'driver') return null;
  if (compact && license.status === 'approved') return null;
  const st = STATUS[license.status] || STATUS.missing;

  const submit = async (event) => {
    event.preventDefault();
    if (!files.license && !license.license) {
      toast.error('اختار صورة رخصة القيادة.');
      return;
    }
    setBusy(true);
    try {
      const [l, v] = await Promise.all([files.license ? compressPhoto(files.license) : null, files.vehicle ? compressPhoto(files.vehicle) : null]);
      const next = await driverService.uploadLicense(l, v);
      setLicense(next);
      setFiles({ license: null, vehicle: null });
      toast.success('رخصتك اترفعت، والإدارة هتراجعها.');
      refresh?.().catch?.(() => null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack-sm license-card" onSubmit={submit} data-testid="license-card">
      <h2 className="h3 mb-0">رخصتك</h2>
      <div className={`alert alert-${st.tone} mb-0`}>
        {st.text}
        {license.status === 'rejected' && license.note ? <div className="small">السبب: {license.note}</div> : null}
      </div>
      {license.license || license.vehicle ? (
        <div className="license-thumbs">
          {license.license ? <img src={apiUrl(`/driver/license/${license.license}`)} alt="رخصة القيادة" /> : null}
          {license.vehicle ? <img src={apiUrl(`/driver/license/${license.vehicle}`)} alt="رخصة العربية" /> : null}
        </div>
      ) : null}
      {license.status !== 'approved' ? (
        <>
          <div className="form-grid two">
            <div className="field">
              <label htmlFor="lic-driving">صورة رخصة القيادة{license.license ? ' (جديدة)' : ''}</label>
              <FilePicker id="lic-driving" accept="image/png,image/jpeg,image/webp" capture="environment" onChange={(e) => setFiles((f) => ({ ...f, license: e.target.files?.[0] || null }))} />
            </div>
            <div className="field">
              <label htmlFor="lic-vehicle">صورة رخصة العربية (اختياري)</label>
              <FilePicker id="lic-vehicle" accept="image/png,image/jpeg,image/webp" capture="environment" onChange={(e) => setFiles((f) => ({ ...f, vehicle: e.target.files?.[0] || null }))} />
            </div>
          </div>
          <button type="submit" className="btn btn-cta" disabled={busy || (!files.license && !files.vehicle)}>
            {busy ? <Spinner small /> : null} ارفع الرخصة
          </button>
        </>
      ) : null}
    </form>
  );
}
