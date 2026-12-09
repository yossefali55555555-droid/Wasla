import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import {
  ORDER_STATUS_LABELS,
  ACCOUNT_STATUS_LABELS,
  OFFER_STATUS_LABELS,
  BADGE_LABELS
} from '../../utils/format.js';

const BADGE_ICONS = { cheapest: 'trendDown', priciest: 'trendUp', nearest: 'pin', bestValue: 'star' };

export function Spinner({ small = false, label }) {
  return <span className={`spinner ${small ? 'spinner-sm' : ''}`} role="status" aria-label={label || 'جاري التحميل'} />;
}

export function Loading({ text = 'ثواني بنجهّز البيانات…' }) {
  return (
    <div className="loading-block">
      <Spinner />
      <span>{text}</span>
    </div>
  );
}

export function EmptyState({ icon = 'inbox', title, children, action }) {
  return (
    <div className="empty-state">
      <div className="empty-state__icon" aria-hidden="true">
        <Icon name={icon} size={24} />
      </div>
      {title ? <h3>{title}</h3> : null}
      {children ? <p>{children}</p> : null}
      {action || null}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="empty-state" role="alert">
      <div className="empty-state__icon" aria-hidden="true">
        <Icon name="alert" size={24} />
      </div>
      <h3>حصلت مشكلة</h3>
      <p>{error?.message || 'مش قادرين نجيب البيانات دلوقتي.'}</p>
      {onRetry ? (
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          جرّب تاني
        </button>
      ) : null}
    </div>
  );
}

export function OrderStatus({ status, cancelled = false }) {
  if (status === 'rejected' && cancelled) return <span className="status status-rejected">ملغي</span>;
  return <span className={`status status-${status}`}>{ORDER_STATUS_LABELS[status] || status}</span>;
}

export function AccountStatus({ status }) {
  return <span className={`status status-${status}`}>{ACCOUNT_STATUS_LABELS[status] || status}</span>;
}

export function OfferStatus({ status, active = true }) {
  if (status === 'approved' && !active) return <span className="status status-inactive">متوقف مؤقتًا</span>;
  return <span className={`status status-${status}`}>{OFFER_STATUS_LABELS[status] || status}</span>;
}

export function PriceBadges({ badges = [] }) {
  if (!badges.length) return null;
  return (
    <div className="offer-card__badges">
      {badges.map((badge) => (
        <span key={badge} className={`badge badge-${badge}`}>
          <Icon name={BADGE_ICONS[badge] || 'tag'} size={14} />
          {BADGE_LABELS[badge] || badge}
        </span>
      ))}
    </div>
  );
}

export function FieldError({ message }) {
  if (!message) return null;
  return (
    <span className="field-error" role="alert">
      {message}
    </span>
  );
}

export function BackLink({ to, children = 'رجوع' }) {
  return (
    <Link to={to} className="btn btn-ghost btn-sm">
      <Icon name="back" size={18} />
      {children}
    </Link>
  );
}

/** Marks an order a Wasla team member entered from a WhatsApp chat. */
export function WhatsappBadge({ order }) {
  if (order?.createdVia !== 'whatsapp') return null;
  return (
    <span className="wa-badge" title="الطلب ده اتسجل من محادثة واتساب مع فريق وصلة" data-testid="wa-badge">
      اتعمل من واتساب
    </span>
  );
}
