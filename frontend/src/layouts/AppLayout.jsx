import { Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Header from '../components/layout/Header.jsx';
import BottomNav from '../components/layout/BottomNav.jsx';
import Footer from '../components/layout/Footer.jsx';
import AssistantWidget from '../components/assistant/AssistantWidget.jsx';
import { PushPrompt } from '../components/common/PushNotifications.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { captureInviteCode } from '../utils/invite.js';

export default function AppLayout() {
  const location = useLocation();
  const { user } = useAuth();
  const showAssistant = Boolean(user && user.status === 'approved' && (user.role === 'contractor' || user.role === 'supplier'));

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);
  // Invite links (?ref=CODE) are remembered until sign-up.
  useEffect(() => {
    captureInviteCode(location.search);
  }, [location.search]);

  return (
    <div className="app-shell">
      <a href="#main" className="sr-only">
        تخطّى للمحتوى
      </a>
      <Header />
      {user && user.status === 'approved' ? <PushPrompt key={user.id} /> : null}
      <main id="main" className="app-main">
        <div className="page-enter" key={location.pathname}>
          <Outlet />
        </div>
      </main>
      <Footer />
      {showAssistant ? <AssistantWidget key={user.id} /> : null}
      <BottomNav />
    </div>
  );
}
