import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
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
import AddDriverModal from '../../components/admin/AddDriverModal.jsx';
import AddSupplierModal from '../../components/admin/AddSupplierModal.jsx';

function PendingAccountCard({ user, onDecide, busy }) {
  return (
    <article className="card stack-sm" data-testid="pending-account">
      <div className="row-between">
        <h3 className="mb-0">
          <Icon name={user.role === 'supplier' ? 'store' : user.role === 'driver' ? 'truck' : user.role === 'customer' ? 'home' : 'hardhat'} /> {user.name}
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
        {user.role === 'driver' ? (
          <div>
            <dt>العربية</dt>
            <dd>{[user.vehicle?.type, user.vehicle?.plate, user.vehicle?.capacityTons ? `${user.vehicle.capacityTons} طن` : ''].filter(Boolean).join(' · ') || '—'}</dd>
          </div>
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
  const navigate = useNavigate();
  const { refreshStats } = useOutletContext();
  const pending = useAsync(() => adminService.users({ status: 'pending' }), []);
  const [roleFilter, setRoleFilter] = useUrlParam('role', '', ['contractor', 'supplier', 'admin', 'driver', 'customer']);
  const [statusFilter, setStatusFilter] = useUrlParam('status', '', ['pending', 'approved', 'rejected']);
  const [categoryFilter, setCategoryFilter] = useUrlParam('category', '');
  const departments = useAsync(() => adminService.userCategories(), []);
  const all = useAsync(
    () => adminService.users({ role: roleFilter, status: statusFilter, category: ['admin', 'driver', 'customer'].includes(roleFilter) ? '' : categoryFilter }),
    [roleFilter, statusFilter, categoryFilter]
  );
  const countFor = (c) => (roleFilter === 'supplier' ? c.suppliers : roleFilter === 'contractor' ? c.contractors : c.suppliers + c.contractors);
  const currentDept = ['admin', 'driver', 'customer'].includes(roleFilter) ? null : (departments.data || []).find((c) => c.id === categoryFilter);
  const who = roleFilter === 'supplier' ? 'موردين' : roleFilter === 'contractor' ? 'مقاولين' : roleFilter === 'customer' ? 'عملاء' : 'حسابات';

  // Dashboard links (?role=…) jump straight to the full list.
  useEffect(() => {
    if ((roleFilter || categoryFilter || statusFilter === 'approved' || statusFilter === 'rejected') && all.data) {
      document.getElementById('all-users')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [Boolean(all.data)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busyId, setBusyId] = useState(null);
  const [resetFor, setResetFor] = useState(null); // { user, url, expiresAt }
  const [addDriver, setAddDriver] = useState(false);
  const [addSupplier, setAddSupplier] = useState(false);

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
  const pendingDrivers = (pending.data || []).filter((u) => u.role === 'driver');

  return (
    <div className="stack">
      {pending.error ? <ErrorState error={pending.error} onRetry={pending.reload} /> : null}
      {pending.data && pending.data.length ? (
        <section className="card card-attention">
          <div className="section-title">
            <h2>مستنيين موافقتك ({pending.data.length})</h2>
          </div>
          <div className="grid two">
            {[
              ['مقاولين', pendingContractors],
              ['موردين', pendingSuppliers],
              ['سواقين', pendingDrivers]
            ]
              .filter(([, list]) => list.length)
              .map(([label, list]) => (
                <div className="stack" key={label}>
                  <h3>
                    {label} ({list.length})
                  </h3>
                  {list.map((user) => (
                    <PendingAccountCard key={user.id} user={user} onDecide={decide} busy={busyId === user.id} />
                  ))}
                </div>
              ))}
          </div>
        </section>
      ) : null}

      <section id="all-users">
        <div className="section-title">
          <h2>{currentDept ? `${who} ${currentDept.name}` : 'كل المستخدمين'}</h2>
          <div className="filter-row">
            <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="الحالة">
              <option value="">كل الحالات</option>
              <option value="approved">مفعّل</option>
              <option value="pending">مستني المراجعة</option>
              <option value="rejected">مرفوض</option>
            </select>
          </div>
        </div>
        <div className="chip-tabs" role="tablist" aria-label="نوع الحساب">
          {[
            ['', 'الكل', 'users'],
            ['contractor', 'المقاولين', 'hardhat'],
            ['supplier', 'الموردين', 'store'],
            ['driver', 'السواقين', 'truck'],
            ['customer', 'العملاء', 'home'],
            ['admin', 'الأدمن', 'shield']
          ].map(([value, label, icon]) => (
            <button
              key={value || 'all'}
              type="button"
              role="tab"
              aria-selected={roleFilter === value}
              className={`chip-tab ${roleFilter === value ? 'is-active' : ''}`}
              onClick={() => setRoleFilter(value)}
            >
              <Icon name={icon} size={18} /> {label}
            </button>
          ))}
        </div>
        {roleFilter === 'driver' ? (
          <div className="row-between wrap gap-2 mb-3">
            <p className="small muted mb-0">السواقين بيشوفوا الطلبات بعد ما المورد يأكدها، وأول واحد يقبل بياخدها. والمورد أو الأدمن يقدروا يبعتوا الطلب لسواق بعينه.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddDriver(true)} data-testid="add-driver">
              <Icon name="plus" size={16} /> ضيف سواق
            </button>
          </div>
        ) : null}
        {roleFilter === 'supplier' ? (
          <div className="row-between wrap gap-2 mb-3">
            <p className="small muted mb-0">مورد اتكلمت معاه في التليفون أو قابلته؟ اعمله حساب مفعّل وابعتله لينك يختار منه كلمة السر.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddSupplier(true)} data-testid="add-supplier">
              <Icon name="plus" size={16} /> ضيف مورد
            </button>
          </div>
        ) : null}
        {!['admin', 'driver', 'customer'].includes(roleFilter) && departments.data?.length ? (
          <div className="dept-grid" aria-label="الأقسام">
            <button type="button" className={`dept-chip ${!categoryFilter ? 'is-active' : ''}`} onClick={() => setCategoryFilter('')}>
              <span className="dept-chip__icon">
                <Icon name="grid" size={20} />
              </span>
              <span className="dept-chip__name">كل الأقسام</span>
            </button>
            {departments.data.map((c) => {
              const n = countFor(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`dept-chip ${categoryFilter === c.id ? 'is-active' : ''} ${n ? '' : 'is-empty'}`}
                  onClick={() => setCategoryFilter(categoryFilter === c.id ? '' : c.id)}
                  aria-pressed={categoryFilter === c.id}
                  data-testid="dept-chip"
                >
                  <span className="dept-chip__name">{c.name}</span>
                  <span className="dept-chip__count">
                    {roleFilter === 'supplier'
                      ? `${n.toLocaleString('ar-EG')} مورد`
                      : roleFilter === 'contractor'
                        ? `${n.toLocaleString('ar-EG')} مقاول`
                        : `${c.contractors.toLocaleString('ar-EG')} مقاول · ${c.suppliers.toLocaleString('ar-EG')} مورد`}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
        {currentDept ? (
          <p className="small muted">
            {roleFilter === 'contractor'
              ? `المقاولين اللي طلبوا منتجات من قسم ${currentDept.name}.`
              : roleFilter === 'supplier'
                ? `الموردين اللي عندهم عروض في قسم ${currentDept.name}.`
                : `الموردين اللي عندهم عروض في قسم ${currentDept.name}، والمقاولين اللي طلبوا منه.`}
          </p>
        ) : null}
        {all.loading && !all.data ? <Loading /> : null}
        {all.error ? <ErrorState error={all.error} onRetry={all.reload} /> : null}
        {all.data && all.data.length === 0 ? (
          <EmptyState icon="users" title={currentDept ? `مفيش ${who} في قسم ${currentDept.name}` : 'مفيش مستخدمين'}>
            {currentDept ? 'جرّب قسم تاني أو شيل فلتر الحالة.' : null}
          </EmptyState>
        ) : null}
        {all.data && all.data.length > 0 ? (
          <div className="table-wrap">
            <table className="table table-fit" data-testid="users-table">
              <thead>
                <tr>
                  <th>الحساب</th>
                  <th>النوع</th>
                  <th>التواصل</th>
                  <th>الحالة</th>
                  <th>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {all.data.map((user) => (
                  <tr key={user.id} className="row-link" onClick={(e) => !e.target.closest('a,button') && navigate(`/admin/accounts/${user.id}`)}>
                    <td className="cell-title">
                      <Link to={`/admin/accounts/${user.id}`} className="bold">
                        {user.name}
                      </Link>
                      {user.company ? <div className="small">{user.company}</div> : null}
                      <div className="xsmall muted">اتسجل {formatDateTime(user.createdAt)}</div>
                    </td>
                    <td>
                      {ROLE_LABELS[user.role]}
                      {user.role === 'supplier' && user.status === 'approved' ? (
                        <div>
                          <SupplierRating rating={user.rating} compact />
                        </div>
                      ) : null}
                      {user.role === 'driver' ? (
                        <div className="xsmall muted">
                          {user.vehicle?.type}
                          {user.driverRating?.score ? ` · ⭐ ${user.driverRating.score}` : ''}
                        </div>
                      ) : null}
                    </td>
                    <td className="cell-contact">
                      <a href={`tel:${user.phone}`} className="ltr">
                        {user.phone}
                      </a>
                      <div className="ltr small muted">{user.email}</div>
                    </td>
                    <td>
                      <AccountStatus status={user.status} />
                    </td>
                    <td>
                      {user.role !== 'admin' ? (
                        <div className="btn-group">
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
      <AddDriverModal open={addDriver} onClose={() => setAddDriver(false)} onCreated={() => all.reload()} />
      <AddSupplierModal open={addSupplier} onClose={() => setAddSupplier(false)} onCreated={() => all.reload()} />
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
