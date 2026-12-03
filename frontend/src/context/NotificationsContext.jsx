import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { notificationService } from '../services/notifications.js';

const NotificationsContext = createContext(null);
const POLL_INTERVAL_MS = 30000;

/**
 * Keeps the unread badge and the latest 8 notifications fresh:
 * on load, on every route change, every ~30 s, and when the tab becomes visible.
 */
export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const activeRef = useRef(false);

  const enabled = Boolean(user && user.status === 'approved');

  const refresh = useCallback(async () => {
    if (!enabled || activeRef.current) return;
    activeRef.current = true;
    setLoading(true);
    try {
      const data = await notificationService.list(8);
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      /* transient errors are ignored; the next poll retries */
    } finally {
      activeRef.current = false;
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setNotifications([]);
      setUnreadCount(0);
      return undefined;
    }
    refresh();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, refresh]);

  // Refresh on navigation so actions on other pages show up quickly.
  useEffect(() => {
    if (enabled) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const markAllRead = useCallback(async () => {
    await notificationService.markAllRead();
    setNotifications((list) => list.map((item) => ({ ...item, isRead: true })));
    setUnreadCount(0);
  }, []);

  const markRead = useCallback(async (id) => {
    const data = await notificationService.markRead(id);
    setNotifications((list) => list.map((item) => (item.id === id ? { ...item, isRead: true } : item)));
    setUnreadCount(data.unreadCount);
  }, []);

  const value = useMemo(
    () => ({ notifications, unreadCount, loading, refresh, markAllRead, markRead, enabled }),
    [notifications, unreadCount, loading, refresh, markAllRead, markRead, enabled]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationsProvider');
  return ctx;
}
