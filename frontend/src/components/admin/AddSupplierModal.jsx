import { useState } from 'react';
import { useToast } from '../../context/ToastContext.jsx';
import Modal from '../common/Modal.jsx';
import { FieldError, Spinner } from '../common/Feedback.jsx';
import Icon from '../common/Icon.jsx';
import { api } from '../../services/api.js';
import { waLink } from '../../services/whatsapp.js';

const EMPTY = { name: '', company: '', phone: '', email: '', address: '' };

/**
 * Admin adds a supplier they talked to. The account is active right away; the
 * supplier opens a one-time link, picks a password, then adds their offers.
 */
export default function AddSupplierModal({ open, onClose, onCreated }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const close = () => {
    if (busy) return;
    setForm(EMPTY);
    setErrors({});
    setCreated(null);
    onClose();
  };

  const submit = async () => {
    const next = {};
    if (form.name.trim().length < 2) next.name = 'اكتب اسم المسؤول.';
    if (!/^\+?[\d\s-]{8,20}$/.test(form.phone.trim())) next.phone = 'رقم الموبايل مش صحيح.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'الإيميل مش صحيح.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const r = await api.post('/admin/suppliers', {
        name: form.name.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim()
      });
      setCreated({ ...r, phone: form.phone.trim() });
      onCreated?.(r.user);
      toast.success(`اتعمل حساب ${r.user.company || r.user.name}.`);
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

  const message = created
    ? `أهلاً ${created.user.name}، ده حسابك كمورد على وصلة. افتح اللينك ده واختار كلمة السر، وبعدين ضيف عروضك وأسعارك:\n${created.setPasswordUrl}`
    : '';

  return (
    <Modal
      open={open}
      onClose={close}
      title={created ? `حساب ${created.user.company || created.user.name} جاهز` : 'ضيف مورد'}
      footer={
        created ? (
          <>
            <button type="button" className="btn btn-outline" onClick={close}>
              قفل
            </button>
            <button type="button" className="btn btn-outline" onClick={copy}>
              <Icon name="clipboard" size={18} /> انسخ اللينك
            </button>
            <a className="btn btn-success" href={waLink(created.phone, message)} target="_blank" rel="noopener noreferrer">
              <Icon name="chat" size={18} /> ابعته على واتساب
            </a>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-outline" onClick={close} disabled={busy}>
              رجوع
            </button>
            <button type="button" className="btn btn-primary" onClick={submit} disabled={busy} data-testid="create-supplier">
              {busy ? <Spinner small /> : <Icon name="plus" size={18} />} اعمل الحساب
            </button>
          </>
        )
      }
    >
      {created ? (
        <div className="stack-sm">
          <p>
            الحساب مفعّل. ابعت اللينك للمورد. لما يفتحه بيختار كلمة السر، ويدخل بإيميله <span className="ltr">{created.user.email}</span> ويضيف عروضه. العروض بتستنى موافقتك زي العادي.
          </p>
          <p className="ltr small" style={{ overflowWrap: 'anywhere', userSelect: 'all' }} data-testid="supplier-link">
            {created.setPasswordUrl}
          </p>
          <p className="xsmall muted mb-0">اللينك شغال مرة واحدة لمدة ٢٤ ساعة.</p>
        </div>
      ) : (
        <div className="form-grid two">
          <div className="field">
            <label htmlFor="sp-company">اسم المحل أو الشركة</label>
            <input id="sp-company" className="input" value={form.company} onChange={set('company')} />
          </div>
          <div className="field">
            <label htmlFor="sp-name">
              اسم المسؤول<span className="required">*</span>
            </label>
            <input id="sp-name" className={`input ${errors.name ? 'invalid' : ''}`} value={form.name} onChange={set('name')} />
            <FieldError message={errors.name} />
          </div>
          <div className="field">
            <label htmlFor="sp-phone">
              الموبايل<span className="required">*</span>
            </label>
            <input id="sp-phone" className={`input ltr ${errors.phone ? 'invalid' : ''}`} value={form.phone} onChange={set('phone')} inputMode="tel" placeholder="01xxxxxxxxx" />
            <FieldError message={errors.phone} />
          </div>
          <div className="field">
            <label htmlFor="sp-email">
              الإيميل<span className="required">*</span>
            </label>
            <input id="sp-email" type="email" className={`input ltr ${errors.email ? 'invalid' : ''}`} value={form.email} onChange={set('email')} />
            <FieldError message={errors.email} />
          </div>
          <div className="field">
            <label htmlFor="sp-address">العنوان</label>
            <input id="sp-address" className="input" value={form.address} onChange={set('address')} placeholder="مثلًا: ٦ أكتوبر، الحي الصناعي" />
          </div>
        </div>
      )}
    </Modal>
  );
}
