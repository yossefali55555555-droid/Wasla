import { formatDateTime, formatDateLong } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';

/** Order → Confirmed → Delivered (or Rejected) timeline. */
export default function OrderTimeline({ order }) {
  const steps = [
    {
      key: 'ordered',
      title: 'اتعمل الطلب',
      time: order.createdAt,
      state: 'done'
    }
  ];

  if (order.status === 'rejected') {
    steps.push({
      key: 'rejected',
      title: order.cancelledBy === 'contractor' ? 'المقاول لغى الطلب' : 'المورد رفض الطلب',
      time: order.rejectedAt,
      state: 'rejected',
      note: order.rejectionReason ? `السبب: ${order.rejectionReason}` : ''
    });
  } else {
    steps.push({
      key: 'confirmed',
      title: 'المورد أكّد الطلب',
      time: order.confirmedAt,
      state: order.confirmedAt ? 'done' : 'current',
      note: order.expectedDelivery ? `التسليم المتوقع: ${formatDateLong(order.expectedDelivery)}` : 'مستني المورد يأكد ويحدد ميعاد التسليم'
    });
    steps.push({
      key: 'delivered',
      title: 'اتسلم في الموقع',
      time: order.deliveredAt,
      state: order.deliveredAt ? 'done' : order.status === 'confirmed' ? 'current' : 'todo',
      note: order.deliveredAt
        ? `السواق: ${order.driverName}${order.hasShortage ? ' — اتسلم بعجز' : ''}`
        : order.status === 'confirmed'
          ? 'أكد الاستلام من موبايلك والسواق موجود'
          : ''
    });
  }

  return (
    <ol className="timeline" aria-label="مراحل الطلب">
      {steps.map((step) => (
        <li key={step.key} className={step.state}>
          <span className="timeline__dot" aria-hidden="true">
            {step.state === 'done' ? <Icon name="check" size={14} strokeWidth={2.6} /> : step.state === 'rejected' ? <Icon name="x" size={14} strokeWidth={2.6} /> : null}
          </span>
          <div className="timeline__title">{step.title}</div>
          {step.time ? <div className="timeline__time">{formatDateTime(step.time)}</div> : null}
          {step.note ? <div className="small muted">{step.note}</div> : null}
        </li>
      ))}
    </ol>
  );
}
