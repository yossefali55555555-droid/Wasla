import { useState } from 'react';
import { useToast } from '../../context/ToastContext.jsx';
import { driverService } from '../../services/driver.js';
import { apiUrl } from '../../services/api.js';
import { Spinner } from '../common/Feedback.jsx';
import { formatDateTime } from '../../utils/format.js';

const LABEL = { missing: 'لسه ما رفعش', submitted: 'مستنية مراجعتك', approved: 'مقبولة', rejected: 'مرفوضة' };

/** Admin reviews a driver's license photos. Only approved drivers get jobs. */
export default function AdminLicenseReview({ driver, onChanged }) {
  const toast = useToast();
  const [license, setLicense] = useState(driver.driverLicense || { status: 'missing' });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const decide = async (decision) => {
    if (decision === 'reject' && !note.trim()) {
      toast.error('اكتب سبب الرفض عشان السواق يعرف يصلّح إيه.');
      return;
    }
    setBusy(decision);
    try {
      setLicense(await driverService.reviewLicense(driver.id, decision, note.trim()));
      toast.success(decision === 'approve' ? 'الرخصة اتقبلت، والسواق يقدر ياخد توصيلات.' : 'الرخصة اترفضت، واتبعت للسواق.');
      setNote('');
      onChanged?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <section className="card stack-sm" aria-labelledby="lic-title" data-testid="admin-license">
      <div className="row-between">
        <h2 id="lic-title" className="h3 mb-0">الرخصة</h2>
        <span className={`status status-${license.status === 'approved' ? 'completed' : license.status === 'rejected' ? 'rejected' : 'pending'}`}>{LABEL[license.status] || license.status}</span>
      </div>
      {license.submittedAt ? <p className="xsmall muted mb-0">اترفعت {formatDateTime(license.submittedAt)}</p> : null}
      {license.license || license.vehicle ? (
        <div className="license-thumbs">
          {license.license ? (
            <a href={apiUrl(`/driver/license/${license.license}`)} target="_blank" rel="noopener noreferrer">
              <img src={apiUrl(`/driver/license/${license.license}`)} alt="رخصة القيادة" />
            </a>
          ) : null}
          {license.vehicle ? (
            <a href={apiUrl(`/driver/license/${license.vehicle}`)} target="_blank" rel="noopener noreferrer">
              <img src={apiUrl(`/driver/license/${license.vehicle}`)} alt="رخصة العربية" />
            </a>
          ) : null}
        </div>
      ) : (
        <p className="muted small mb-0">السواق لسه ما رفعش رخصته، فمش هيشوف أي توصيلات.</p>
      )}
      {license.license ? (
        <>
          <div className="field mb-0">
            <label htmlFor="lic-note">{license.status === 'approved' ? 'لو هتسحب القبول، اكتب السبب' : 'سبب الرفض (لو هترفض)'}</label>
            <input id="lic-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="مثلًا: الصورة مش واضحة، أو الرخصة منتهية" />
          </div>
          <div className="btn-group">
            {license.status !== 'approved' ? (
              <button type="button" className="btn btn-success" onClick={() => decide('approve')} disabled={Boolean(busy)} data-testid="license-approve">
                {busy === 'approve' ? <Spinner small /> : null} اقبل الرخصة
              </button>
            ) : null}
            <button type="button" className="btn btn-danger-outline" onClick={() => decide('reject')} disabled={Boolean(busy)}>
              {busy === 'reject' ? <Spinner small /> : null} {license.status === 'approved' ? 'اسحب القبول' : 'ارفضها'}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
