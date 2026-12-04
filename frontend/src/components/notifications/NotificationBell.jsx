import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationsContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { timeAgo } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';

export default function NotificationBell() {
  const { notifications, unreadCount, markAllRead, markRead, refresh, loading } = useNotifications();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    refresh();
    const onClick = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('touchstart', onClick, { passive: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('touchstart', onClick);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleOpenItem = async (item) => {
    setOpen(false);
    if (!item.isRead) {
      markRead(item.id).catch(() => {});
    }
    if (item.link) navigate(item.link);
  };

  const handleMarkAll = async () => {
    try {
      await markAllRead();
      toast.success('كل الإشعارات اتعلّمت مقروءة.');
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="notif-wrapper" ref={wrapperRef}>
      <button
        type="button"
        className="icon-btn"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `الإشعارات، ${unreadCount} جديد` : 'الإشعارات'}
        data-testid="notification-bell"
      >
        <Icon name="bell" />
        {unreadCount > 0 ? (
          <span className="badge-count" data-testid="notification-count">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="notif-dropdown" role="menu" aria-label="آخر الإشعارات">
          <div className="notif-dropdown__head">
            <h3>الإشعارات</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleMarkAll} disabled={unreadCount === 0}>
              علّم الكل كمقروء
            </button>
          </div>
          {notifications.length === 0 ? (
            <div className="empty-state" style={{ border: 0, borderRadius: 0 }}>
              <div className="empty-state__icon" aria-hidden="true">
                <Icon name="bellOff" size={24} />
              </div>
              <p>{loading ? 'بنحمّل الإشعارات…' : 'مفيش إشعارات لحد دلوقتي.'}</p>
            </div>
          ) : (
            <ul className="notif-list">
              {notifications.map((item) => (
                <li key={item.id} className={`notif-item ${item.isRead ? '' : 'unread'}`}>
                  <button type="button" role="menuitem" onClick={() => handleOpenItem(item)}>
                    <span className="notif-item__msg">{item.message}</span>
                    <span className="notif-item__time">{timeAgo(item.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="notif-dropdown__foot">
            <Link to="/notifications" onClick={() => setOpen(false)}>
              كل الإشعارات
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
