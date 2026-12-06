import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState, AccountStatus } from '../../components/common/Feedback.jsx';
import { ROLE_LABELS, formatDateTime } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';
import Modal from '../../components/common/Modal.jsx';
import SupplierRating from '../../components/offers/SupplierRating.jsx';

function PendingAccountCard({ user, onDecide, busy }) {
  return (
    <article className="card stack-sm" data-testid="pending-account">
      <div className="row-between">
        <h3 className="mb-0">
          <Icon name={user.role === 'supplier' ? 'store' : 'hardhat'} /> {user.name}
        </h3>
        <span className="badge badge-class">{ROLE_LABELS[user.role]}</span>
      </div>
      <dl className="kv">
        <div>
          <dt>الشركة</dt>
          <dd>{user.company || '—'}</dd>
        </div>
        <div>
          <dt>الإيميل</dt>
          <dd className="ltr">{user.email}</dd>
        </div>
        <div>
          <dt>الموبايل</dt>
          <dd className="ltr">{user.phone}</dd>
        </div>
        {user.role === 'supplier' ? (
          <>
            <div>
              <dt>رقم الدفع</dt>
              <dd className="ltr">{user.paymentNumber || '—'}</dd>
            </div>
            <div>
              <dt>رقم الحساب</dt>
              <dd className="ltr">{user.accountNumber || '—'}</dd>
            </div>
            <div>
              <dt>الموقع</dt>
              <dd>
                {user.location ? (
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${user.location.lat}&mlon=${user.location.lng}#map=16/${user.location.lat}/${user.location.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    افتح الخريطة <Icon name="external" size={14} />
                  </a>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          </>
        ) : null}
        <div>
          <dt>العنوان</dt>
          <dd>{user.address || '—'}</dd>
        </div>
        <div>
          <dt>تاريخ التسجيل</dt>
          <dd>{formatDateTime(user.createdAt)}</dd>
        </div>
      </dl>
      <div className="btn-group">
        <button type="button" className="btn btn-success btn-sm" disabled={busy} onClick={() => onDecide(user, 'approved')} data-testid="approve-account">
          <Icon name="check" size={16} /> وافق
        </button>
        <button type="button" className="btn btn-danger-outline btn-sm" disabled={busy} onClick={() => onDecide(user, 'rejected')}>
          <Icon name="x" size={16} /> ارفض
        </button>
      </div>
    </article>
  );
}

export default function AdminAccounts() {
  useDocumentTitle('مراجعة الحسابات');
  const toast = useToast();
  const { refreshStats } = useOutletContext();
  const pending = useAsync(() => adminService.users({ status: 'pending' }), []);
  const [roleFilter, setRoleFilter] = useUrlParam('role', '', ['contractor', 'supplier', 'admin']);
  const [statusFilter, setStatusFilter] = useUrlParam('status', '', ['pending', 'approved', 'rejected']);
  const all = useAsync(() => adminService.users({ role: roleFilter, status: statusFilter }), [roleFilter, statusFilter]);

  // Dashboard links (?role=…) jump straight to the full list.
  useEffect(() => {
    if ((roleFilter || statusFilter === 'approved' || statusFilter === 'rejected') && all.data) {
      document.getElementById('all-users')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [Boolean(all.data)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busyId, setBusyId] = useState(null);
  const [resetFor, setResetFor] = useState(null); // { user, url, expiresAt }

  const makeResetLink = async (user) => {
    setBusyId(user.id);
    try {
      const { url, expiresAt } = await adminService.resetLink(user.id);
      setResetFor({ user, url, expiresAt });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusyId(null);
    }
  };

  const copyResetLink = async () => {
    try {
      await navigator.clipboard.writeText(resetFor.url);
      toast.success('اتنسخ اللينك.');
    } catch {
      toast.error('مقدرناش ننسخ. علّم على اللينك وانسخه بإيدك.');
    }
  };

  const decide = async (user, status) => {
    setBusyId(user.id);
    try {
      await adminService.setUserStatus(user.id, status);
      await Promise.all([pending.reload(), all.reload(), refreshStats()]);
      toast.success(status === 'approved' ? `تم تفعيل حساب ${user.name}.` : `تم رفض حساب ${user.name}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const pendingContractors = (pending.data || []).filter((u) => u.role === 'contractor');
  const pendingSuppliers = (pending.data || []).filter((u) => u.role === 'supplier');

  return (
    <div className="stack">
      <section>
        <div className="section-title">
          <h2>حسابات مستنية المراجعة</h2>
        </div>
        {pending.loading && !pending.data ? <Loading /> : null}
        {pending.error ? <ErrorState error={pending.error} onRetry={pending.reload} /> : null}
        {pending.data ? (
          <div className="grid two">
            <div className="stack">
              <h3>مقاولين ({pendingContractors.length})</h3>
              {pendingContractors.length === 0 ? (
                <EmptyState icon="checkCircle" title="مفيش مقاولين مستنيين">
                  كل حسابات المقاولين اتراجعت.
                </EmptyState>
              ) : (
                pendingContractors.map((user) => <PendingAccountCard key={user.id} user={user} onDecide={decide} busy={busyId === user.id} />)
              )}
            </div>
            <div className="stack">
              <h3>موردين ({pendingSuppliers.length})</h3>
              {pendingSuppliers.length === 0 ? (
                <EmptyState icon="checkCircle" title="مفيش موردين مستنيين">
                  كل حسابات الموردين اتراجعت.
                </EmptyState>
              ) : (
                pendingSuppliers.map((user) => <PendingAccountCard key={user.id} user={user} onDecide={decide} busy={busyId === user.id} />)
              )}
            </div>
          </div>
        ) : null}
      </section>

      <section id="all-users">
        <div className="section-title">
          <h2>كل المستخدمين</h2>
          <div className="filter-row">
            <select className="select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="النوع">
              <option value="">كل الأنواع</option>
              <option value="contractor">مقاولين</option>
              <option value="supplier">موردين</option>
              <option value="admin">أدمن</option>
            </select>
            <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="الحالة">
              <option value="">كل الحالات</option>
              <option value="approved">مفعّل</option>
              <option value="pending">مستني المراجعة</option>
              <option value="rejected">مرفوض</option>
            </select>
          </div>
        </div>
        {all.loading && !all.data ? <Loading /> : null}
        {all.error ? <ErrorState error={all.error} onRetry={all.reload} /> : null}
        {all.data && all.data.length === 0 ? <EmptyState icon="users" title="مفيش مستخدمين" /> : null}
        {all.data && all.data.length > 0 ? (
          <div className="table-wrap">
            <table className="table" data-testid="users-table">
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>النوع</th>
                  <th>الشركة</th>
                  <th>الإيميل</th>
                  <th>الموبايل</th>
                  <th>الحالة</th>
                  <th>التسجيل</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {all.data.map((user) => (
                  <tr key={user.id}>
                    <td className="bold">{user.name}</td>
                    <td>
                      {ROLE_LABELS[user.role]}
                      {user.role === 'supplier' && user.status === 'approved' ? (
                        <div>
                          <SupplierRating rating={user.rating} compact />
                        </div>
                      ) : null}
                    </td>
                    <td>{user.company || '—'}</td>
                    <td className="ltr">{user.email}</td>
                    <td className="ltr">{user.phone}</td>
                    <td>
                      <AccountStatus status={user.status} />
                    </td>
                    <td className="nowrap">{formatDateTime(user.createdAt)}</td>
                    <td>
                      {user.role !== 'admin' ? (
                        <div className="btn-group" style={{ flexWrap: 'nowrap' }}>
                          {user.status !== 'approved' ? (
                            <button type="button" className="btn btn-success btn-sm" disabled={busyId === user.id} onClick={() => decide(user, 'approved')}>
                              فعّل
                            </button>
                          ) : null}
                          {user.status !== 'rejected' ? (
                            <button type="button" className="btn btn-danger-outline btn-sm" disabled={busyId === user.id} onClick={() => decide(user, 'rejected')}>
                              ارفض
                            </button>
                          ) : null}
                          <button type="button" className="btn btn-outline btn-sm" disabled={busyId === user.id} onClick={() => makeResetLink(user)} data-testid="reset-link">
                            لينك كلمة سر
                          </button>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
      {resetFor ? (
        <Modal
          open
          title={`لينك كلمة سر جديدة لـ ${resetFor.user.name}`}
          onClose={() => setResetFor(null)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setResetFor(null)}>
                قفل
              </button>
              <button type="button" className="btn btn-primary" onClick={copyResetLink}>
                <Icon name="clipboard" size={18} /> انسخ اللينك
              </button>
            </>
          }
        >
          <p>ابعت اللينك ده لصاحب الحساب بنفسك (واتساب مثلًا). بيشتغل مرة واحدة لمدة ٢٤ ساعة، وأول ما يغيّر كلمة السر بيتقفل أي دخول قديم لحسابه.</p>
          <p className="ltr small" style={{ overflowWrap: 'anywhere', userSelect: 'all' }} data-testid="reset-link-url">
            {resetFor.url}
          </p>
          <p className="xsmall muted mb-0">متبعتهوش لحد غير صاحب الحساب: اللي معاه اللينك يقدر يغيّر كلمة السر.</p>
        </Modal>
      ) : null}
    </div>
  );
}
