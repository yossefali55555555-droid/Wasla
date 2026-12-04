import { PushSettingsCard } from '../../components/common/PushNotifications.jsx';
import { useNavigate } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { notificationService } from '../../services/notifications.js';
import { useNotifications } from '../../context/NotificationsContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading, ErrorState, EmptyState } from '../../components/common/Feedback.jsx';
import { formatDateTime, timeAgo } from '../../utils/format.js';

export default function NotificationsPage() {
  useDocumentTitle('الإشعارات');
  const navigate = useNavigate();
  const toast = useToast();
  const { markAllRead, markRead, refresh } = useNotifications();
  const { data, error, loading, reload, setData } = useAsync(() => notificationService.list(100), []);

  const handleMarkAll = async () => {
    try {
      await markAllRead();
      setData((prev) => (prev ? { ...prev, unreadCount: 0, notifications: prev.notifications.map((n) => ({ ...n, isRead: true })) } : prev));
      toast.success('كل الإشعارات اتعلّمت مقروءة.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const open = async (item) => {
    if (!item.isRead) {
      try {
        await markRead(item.id);
      } catch {
        /* ignore */
      }
      refresh();
    }
    if (item.link) navigate(item.link);
  };

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>الإشعارات</h1>
          <p>كل التحديثات على حسابك وطلباتك.</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={handleMarkAll} disabled={!data || data.unreadCount === 0}>
          علّم الكل كمقروء
        </button>
      </div>

      <div className="mb-4">
        <PushSettingsCard />
      </div>

      {loading && !data ? <Loading /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && data.notifications.length === 0 ? (
        <EmptyState icon="bellOff" title="مفيش إشعارات">
          أول ما يحصل أي جديد على طلباتك أو عروضك هتلاقيه هنا.
        </EmptyState>
      ) : null}
      {data && data.notifications.length > 0 ? (
        <ul className="list-plain stack-sm">
          {data.notifications.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="card"
                onClick={() => open(item)}
                style={{
                  width: '100%',
                  textAlign: 'right',
                  cursor: 'pointer',
                  background: item.isRead ? 'var(--color-surface)' : 'var(--color-info-bg)'
                }}
              >
                <div className="row-between">
                  <span className="small" style={{ flex: 1 }}>
                    {!item.isRead ? <span className="status status-confirmed" style={{ marginInlineEnd: 8 }}>جديد</span> : null}
                    {item.message}
                  </span>
                </div>
                <span className="xsmall muted" title={formatDateTime(item.createdAt)}>
                  {timeAgo(item.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
