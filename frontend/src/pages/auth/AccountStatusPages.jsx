import { Navigate, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading, Spinner } from '../../components/common/Feedback.jsx';
import { homePathFor } from '../../utils/format.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import Icon from '../../components/common/Icon.jsx';
import DriverLicenseCard from '../../components/driver/DriverLicenseCard.jsx';

function useStatusGuard(expected) {
  const { user, loading } = useAuth();
  if (loading) return { element: <Loading /> };
  if (!user) return { element: <Navigate to="/login" replace /> };
  if (user.status !== expected) return { element: <Navigate to={homePathFor(user)} replace /> };
  return { user };
}

export function PendingPage() {
  useDocumentTitle('الحساب تحت المراجعة');
  const guard = useStatusGuard('pending');
  const { refresh, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);

  if (guard.element) return guard.element;

  const check = async () => {
    setChecking(true);
    const current = await refresh();
    setChecking(false);
    if (current && current.status !== 'pending') {
      navigate(homePathFor(current), { replace: true });
      if (current.status === 'approved') toast.success('حسابك اتفعّل.');
    } else {
      toast.info('لسه تحت المراجعة، جرّب كمان شوية.');
    }
  };

  return (
    <div className="container">
      <div className="card status-page" data-testid="pending-page">
        <div className="status-page__icon" aria-hidden="true">
          <Icon name="clock" size={28} />
        </div>
        <h1 style={{ fontSize: 'var(--fs-xl)' }}>أهلًا {guard.user.name}</h1>
        <p className="bold">حسابك لسه تحت المراجعة، هنبلغك أول ما يتم تفعيله.</p>
        <p className="muted small">الإدارة بتراجع بيانات كل حساب جديد علشان نضمن إن كل المقاولين والموردين على وصلة حقيقيين.</p>
        <div className="btn-group" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={check} disabled={checking}>
            {checking ? <Spinner small /> : <Icon name="refresh" size={18} />} اتفعّل؟ اتأكد دلوقتي
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={async () => {
              await logout();
              navigate('/login', { replace: true });
            }}
          >
            خروج
          </button>
        </div>
      </div>
      {guard.user.role === 'driver' ? (
        <div className="mt-3" style={{ maxWidth: 640, marginInline: 'auto' }}>
          <DriverLicenseCard />
        </div>
      ) : null}
    </div>
  );
}

export function RejectedPage() {
  useDocumentTitle('الحساب مرفوض');
  const guard = useStatusGuard('rejected');
  const { logout } = useAuth();
  const navigate = useNavigate();

  if (guard.element) return guard.element;

  return (
    <div className="container">
      <div className="card status-page" data-testid="rejected-page">
        <div className="status-page__icon danger" aria-hidden="true">
          <Icon name="ban" size={28} />
        </div>
        <h1 style={{ fontSize: 'var(--fs-xl)' }}>للأسف طلب التسجيل اترفض</h1>
        <p>الإدارة راجعت بيانات حسابك ومقدرتش توافق عليه دلوقتي.</p>
        <p className="muted small">لو شايف إن في غلط، كلّم إدارة وصلة وابعتلهم الإيميل اللي سجلت بيه: {guard.user.email}</p>
        <button
          type="button"
          className="btn btn-outline"
          onClick={async () => {
            await logout();
            navigate('/login', { replace: true });
          }}
        >
          خروج
        </button>
      </div>
    </div>
  );
}
