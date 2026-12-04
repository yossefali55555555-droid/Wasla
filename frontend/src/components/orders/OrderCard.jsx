import { Link } from 'react-router-dom';
import { OrderStatus } from '../common/Feedback.jsx';
import { formatMoney, formatQty, formatDateTime, formatDateLong } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';

/** Compact order summary used in contractor/supplier order lists. */
export default function OrderCard({ order, viewerRole, actions }) {
  const counterpart = viewerRole === 'supplier' ? order.contractor : order.supplier;
  const counterpartLabel = viewerRole === 'supplier' ? 'المقاول' : 'المورد';

  return (
    <article className="card order-card" data-testid="order-card">
      <div className="order-card__head">
        <div>
          <h3 className="order-card__title">{order.itemName}</h3>
          <span className="muted xsmall">
            {order.categoryName}، فئة {order.classType}، طلب رقم {order.id.slice(-6)}
          </span>
        </div>
        <OrderStatus status={order.status} />
      </div>

      <dl className="kv">
        <div>
          <dt>{counterpartLabel}</dt>
          <dd>{counterpart?.company || counterpart?.name || '—'}</dd>
        </div>
        <div>
          <dt>الكمية</dt>
          <dd>
            {formatQty(order.quantity)} {order.unit}
            {order.deliveredQuantity !== null && order.deliveredQuantity !== order.quantity ? (
              <span className="text-danger"> (اتسلم {formatQty(order.deliveredQuantity)})</span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>{order.status === 'completed' ? 'الفاتورة النهائية' : 'الإجمالي'}</dt>
          <dd>
            {order.status === 'completed' ? (
              <span className="money-final">{formatMoney(order.finalInvoice)}</span>
            ) : (
              formatMoney(order.originalTotal)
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

      {order.hasShortage ? <div className="alert alert-warning"><Icon name="alert" size={18} /> الطلب ده اتسلم بعجز {formatQty(order.shortageQuantity)} {order.unit}.</div> : null}

      <div className="btn-group mt-2">
        <Link to={`/orders/${order.id}`} className="btn btn-outline btn-sm">
          التفاصيل
        </Link>
        {actions}
      </div>
    </article>
  );
}
