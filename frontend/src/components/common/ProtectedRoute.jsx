import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { Loading } from './Feedback.jsx';
import { homePathFor } from '../../utils/format.js';

/**
 * Guards a group of routes.
 * - not logged in → /login (remembers where the user was going)
 * - pending/rejected account → status page (unless allowPending)
 * - wrong role → that user's own home
 */
export default function ProtectedRoute({ roles, allowPending = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading text="بنتأكد من حسابك…" />;

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  if (!allowPending && user.status !== 'approved') {
    return <Navigate to={user.status === 'rejected' ? '/rejected' : '/pending'} replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to={homePathFor(user)} replace />;
  }

  return <Outlet />;
}

/** Only for guests (login/register). Logged-in users go to their home. */
export function GuestRoute() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return <Outlet />;
}
