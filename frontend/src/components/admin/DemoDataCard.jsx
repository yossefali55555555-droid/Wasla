import { useState } from 'react';
import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../context/ToastContext.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import { Spinner } from '../common/Feedback.jsx';
import Icon from '../common/Icon.jsx';

/**
 * Demo accounts for trying Wasla: two suppliers with many offers and one
 * contractor. Passwords are never shown or typed here: each account gets a
 * one-time link to choose its password.
 */
export default function DemoDataCard({ onChanged }) {
  const toast = useToast();
  const status = useAsync(() => api.get('/admin/demo'), []);
  const [accounts, setAccounts] = useState(null);
  const [busy, setBusy] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const create = async () => {
    setBusy('create');
    try {
      const data = await api.post('/admin/demo', {});
      setAccounts(data.accounts);
      status.setData({ exists: data.exists, users: data.users, offers: data.offers });
      toast.success(data.createdOffers ? `اتعمل ${data.createdOffers.toLocaleString('ar-EG')} عرض تجريبي.` : 'البيانات التجريبية موجودة. طلعنالك لينكات جديدة.');
      onChanged?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    setBusy('delete');
    try {
      const r = await api.delete('/admin/demo');
      setAccounts(null);
      status.setData({ exists: false, users: [], offers: 0 });
      setConfirmDelete(false);
      toast.success(`اتمسح ${r.users.toLocaleString('ar-EG')} حساب و${r.offers.toLocaleString('ar-EG')} عرض تجريبي.`);
      onChanged?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('اتنسخ اللينك.');
    } catch {
      toast.error('انسخ اللينك بإيدك.');
    }
  };

  const s = status.data;
  return (
    <section className="card" data-testid="demo-card">
      <h2>
        <Icon name="layers" size={20} /> بيانات تجريبية
      </h2>
      <p className="muted">
        موردين تجريبيين في مدينة نصر و٦ أكتوبر، كل واحد عنده عروض على معظم الكتالوج بأسعار مختلفة، ومقاول تجريبي عنده موقع مشروع في التجمع. كله متعلّم «تجريبي» وبيتمسح بزرار واحد.
      </p>
      {status.loading && !s ? <Spinner /> : null}
      {s ? (
        <p className="small mb-3">
          {s.exists ? `موجودة دلوقتي: ${s.users.length.toLocaleString('ar-EG')} حساب و${s.offers.toLocaleString('ar-EG')} عرض.` : 'مفيش بيانات تجريبية دلوقتي.'}
        </p>
      ) : null}
      <div className="btn-group">
        <button type="button" className="btn btn-primary" onClick={create} disabled={Boolean(busy)} data-testid="demo-create">
          {busy === 'create' ? <Spinner small /> : <Icon name="plus" size={18} />} {s?.exists ? 'طلّع لينكات الدخول' : 'اعمل البيانات التجريبية'}
        </button>
        {s?.exists ? (
          <button type="button" className="btn btn-danger-outline" onClick={() => setConfirmDelete(true)} disabled={Boolean(busy)}>
            <Icon name="trash" size={18} /> امسح البيانات التجريبية
          </button>
        ) : null}
      </div>

      {accounts ? (
        <div className="demo-accounts mt-4">
          <p className="small">
            افتح اللينك واختار كلمة السر بنفسك، وبعدها ادخل بالإيميل. كل لينك شغال مرة واحدة لمدة ٢٤ ساعة.
          </p>
          <ul className="sites-list">
            {accounts.map((a) => (
              <li key={a.id}>
                <span>
                  <strong>{a.company || a.name}</strong> <span className="badge badge-class">{a.roleLabel}</span>
                  <div className="xsmall muted ltr">{a.email}</div>
                </span>
                <span className="btn-group">
                  <a href={a.setPasswordUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
                    اختار كلمة السر
                  </a>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => copy(a.setPasswordUrl)}>
                    <Icon name="clipboard" size={16} /> انسخ
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        title="تمسح البيانات التجريبية؟"
        danger
        confirmLabel="امسح"
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
      >
        <p>هيتمسح الموردين والمقاول التجريبيين وكل عروضهم وطلباتهم ورسايلهم. البيانات الحقيقية مش هتتأثر.</p>
      </ConfirmDialog>
    </section>
  );
}
