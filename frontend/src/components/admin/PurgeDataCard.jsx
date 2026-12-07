import { useState } from 'react';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../context/ToastContext.jsx';
import Modal from '../common/Modal.jsx';
import { Spinner } from '../common/Feedback.jsx';
import Icon from '../common/Icon.jsx';

const n = (v) => Number(v || 0).toLocaleString('ar-EG');

const WHAT = {
  offers: {
    title: 'امسح كل العروض',
    lines: (c) => [
      `${n(c.offers)} عرض من كل الموردين، منهم ${n(c.pendingOffers)} مستني المراجعة، وطلبات تغيير الأسعار معاهم.`,
      'الطلبات القديمة والفواتير هتفضل زي ما هي، لأن كل طلب شايل نسخة من السعر والمنتج.',
      'الحسابات والكتالوج مش هيتمسحوا.'
    ]
  },
  orders: {
    title: 'امسح كل الطلبات',
    lines: (c) => [
      `${n(c.orders)} طلب بكل حالاتها، و${n(c.messages)} رسالة، و${n(c.uploads)} صورة وتوقيع تسليم.`,
      'التقارير هتبدأ من الصفر، وتقييم كل الموردين هيرجع «جديد».',
      'الحسابات والعروض والكتالوج مش هيتمسحوا.'
    ]
  }
};

/** Admin: permanently delete all offers or all orders (to clear test data). */
export default function PurgeDataCard({ onChanged }) {
  const toast = useToast();
  const counts = useAsync(() => api.get('/admin/purge'), []);
  const [open, setOpen] = useState(''); // 'offers' | 'orders'
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const c = counts.data || {};
  const phrase = c.phrases?.[open] || '';
  const matches = typed.replace(/\s+/g, ' ').trim() === phrase;

  const close = () => {
    if (busy) return;
    setOpen('');
    setTyped('');
  };

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/admin/purge/${open}`, { confirm: typed });
      toast.success(open === 'offers' ? `اتمسح ${n(r.offers)} عرض نهائيًا.` : `اتمسح ${n(r.orders)} طلب و${n(r.messages)} رسالة و${n(r.uploads)} صورة نهائيًا.`);
      setBusy(false);
      setOpen('');
      setTyped('');
      counts.reload();
      onChanged?.();
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  };

  return (
    <section className="card danger-card" aria-labelledby="purge-title" data-testid="purge-card">
      <h2 id="purge-title">
        <Icon name="trash" size={20} /> مسح البيانات
      </h2>
      <p className="muted">
        عشان تبدأ على نضافة بعد التجارب. المسح نهائي من قاعدة البيانات ومفيش رجوع فيه. البيانات التجريبية بتتمسح لوحدها من كارت «بيانات تجريبية».
      </p>
      <div className="danger-actions">
        <button type="button" className="btn btn-danger-outline" onClick={() => setOpen('offers')} disabled={!counts.data || !c.offers} data-testid="purge-offers">
          <Icon name="trash" size={18} /> امسح كل العروض {counts.data ? `(${n(c.offers)})` : ''}
        </button>
        <button type="button" className="btn btn-danger-outline" onClick={() => setOpen('orders')} disabled={!counts.data || !c.orders} data-testid="purge-orders">
          <Icon name="trash" size={18} /> امسح كل الطلبات {counts.data ? `(${n(c.orders)})` : ''}
        </button>
      </div>

      <Modal
        open={Boolean(open)}
        onClose={close}
        title={open ? WHAT[open].title : ''}
        closeOnBackdrop={!busy}
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={close} disabled={busy}>
              رجوع
            </button>
            <button type="button" className="btn btn-danger" onClick={run} disabled={!matches || busy} data-testid="purge-confirm">
              {busy ? <Spinner small /> : <Icon name="trash" size={18} />} امسح نهائيًا
            </button>
          </>
        }
      >
        {open ? (
          <div className="purge-body">
            <div className="alert alert-danger">
              <Icon name="alert" size={18} />
              <span>ده مسح نهائي من قاعدة البيانات، ومفيش طريقة ترجّعه.</span>
            </div>
            <p className="mb-1">
              <strong>اللي هيتمسح:</strong>
            </p>
            <ul>
              {WHAT[open].lines(c).map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <div className="field">
              <label htmlFor="purge-phrase">
                عشان تأكد، اكتب: <strong className="purge-phrase">{phrase}</strong>
              </label>
              <input id="purge-phrase" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-autofocus data-testid="purge-phrase" />
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
