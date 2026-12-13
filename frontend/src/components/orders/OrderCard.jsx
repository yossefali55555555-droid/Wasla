import { Link } from 'react-router-dom';
import { OrderStatus, WhatsappBadge } from '../common/Feedback.jsx';
import { formatQty, formatDateTime, formatDateLong, linesText } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';
import Money from '../common/Money.jsx';
import { TripStrip } from './OrderJourney.jsx';

/** Compact order summary used in contractor/supplier order lists. */
export default function OrderCard({ order, viewerRole, actions }) {
  const counterpart = viewerRole === 'supplier' ? order.contractor : order.supplier;
  const counterpartLabel = viewerRole === 'supplier' ? 'المقاول' : 'المورد';
  const multi = (order.items?.length || 0) > 1;

  return (
    <article className="card order-card" data-testid="order-card">
      <div className="order-card__head">
        <div>
          <h3 className="order-card__title">{order.itemName}</h3>
          <span className="muted xsmall">
            {multi ? `${formatQty(order.items.length)} منتجات` : `${order.categoryName}، فئة ${order.classType}`}، طلب رقم {order.id.slice(-6)}
          </span>
        </div>
        <span className="row" style={{ gap: '6px', alignItems: 'center' }}>
          {order.unreadMessages ? (
            <span className="badge badge-chat" title="رسايل جديدة" data-testid="unread-messages">
              <Icon name="chat" size={14} /> {order.unreadMessages.toLocaleString('ar-EG')}
            </span>
          ) : null}
          <WhatsappBadge order={order} />
          <OrderStatus status={order.status} cancelled={order.cancelledBy === 'contractor'} />
        </span>
      </div>

      <dl className="kv">
        <div>
          <dt>{counterpartLabel}</dt>
          <dd>{counterpart?.company || counterpart?.name || '—'}</dd>
        </div>
        <div>
          <dt>{multi ? 'المنتجات' : 'الكمية'}</dt>
          <dd>
            {linesText(order)}
            {!multi && order.deliveredQuantity !== null && order.deliveredQuantity !== order.quantity ? (
              <span className="text-danger"> (اتسلم {formatQty(order.deliveredQuantity)})</span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>{order.status === 'completed' ? 'الفاتورة النهائية' : 'الإجمالي'}</dt>
          <dd>
            {order.status === 'completed' ? (
              <span className="money-final"><Money value={order.finalInvoice} /></span>
            ) : (
              <Money value={order.originalTotal} />
            )}
          </dd>
        </div>
        {order.expectedDelivery && order.status === 'confirmed' ? (
          <div>
            <dt>التسليم المتوقع</dt>
            <dd>{formatDateLong(order.expectedDelivery)}</dd>
          </div>
        ) : null}
        <div>
          <dt>تاريخ الطلب</dt>
          <dd>{formatDateTime(order.createdAt)}</dd>
        </div>
      </dl>

      {order.status !== 'rejected' ? <TripStrip order={order} compact /> : null}

      {order.hasShortage ? (
        <div className="alert alert-warning">
          <Icon name="alert" size={18} />{' '}
          {multi
            ? `الطلب ده اتسلم بعجز في ${order.items.filter((l) => l.shortageQuantity > 0).map((l) => l.itemName).join('، ')}.`
            : `الطلب ده اتسلم بعجز ${formatQty(order.shortageQuantity)} ${order.unit}.`}
        </div>
      ) : null}

      <div className="btn-group mt-2">
        <Link to={`/orders/${order.id}`} className="btn btn-outline btn-sm">
          التفاصيل
        </Link>
        {actions}
      </div>
    </article>
  );
}
