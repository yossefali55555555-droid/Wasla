import { useMemo, useState } from 'react';
import Modal from '../common/Modal.jsx';
import { Spinner, FieldError } from '../common/Feedback.jsx';
import { orderService } from '../../services/orders.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatQty, linesText } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';
import Money from '../common/Money.jsx';

function localISODate(offsetDays = 0) {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  const tz = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tz).toISOString().slice(0, 10);
}

/** Supplier accepts a pending order and sets the expected delivery date + time. */
export function ConfirmOrderModal({ order, open, onClose, onDone }) {
  const toast = useToast();
  const minDate = useMemo(() => localISODate(0), []);
  const [date, setDate] = useState(() => localISODate(1));
  const [time, setTime] = useState('10:00');
  // What the contractor saw before ordering (from the supplier's own terms).
  const quoted = order.transport?.quoted && order.transport.estimate !== null ? order.transport.estimate : null;
  const [fee, setFee] = useState(() => (quoted !== null ? String(quoted) : order.transport?.quoted && !order.transport.perKm ? String(order.transport.fee) : ''));
  const [error, setError] = useState('');
  const feeNumber = fee.trim() === '' ? NaN : Number(fee.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('٫', '.'));
  const raised = Number.isFinite(feeNumber) && (quoted === null ? feeNumber > 0 : feeNumber > quoted);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!date || !time) {
      setError('حدد اليوم والساعة.');
      return;
    }
    // The browser interprets date + time in the supplier's local timezone.
    const when = new Date(`${date}T${time}`);
    if (Number.isNaN(when.getTime())) {
      setError('الميعاد مش صحيح.');
      return;
    }
    if (when.getTime() < Date.now() - 5 * 60 * 1000) {
      setError('الميعاد لازم يكون في المستقبل.');
      return;
    }
    if (!(feeNumber >= 0)) {
      setError('اكتب سعر النقل للطلبية دي (اكتب ٠ لو مجاني).');
      return;
    }
    setBusy(true);
    try {
      const updated = await orderService.confirm(order.id, when.toISOString(), feeNumber);
      onDone(updated);
      toast.success('تم تأكيد الطلب وبلّغنا المقاول بميعاد التسليم.');
    } catch (err) {
      setError(err.fields?.expectedDelivery || err.fields?.transportFee || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title="تأكيد الطلب: ميعاد التسليم والنقل"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            رجوع
          </button>
          <button type="submit" form="confirm-order-form" className="btn btn-success" disabled={busy} data-testid="confirm-order-submit">
            {busy ? <Spinner small /> : <Icon name="check" size={18} />} أكّد الطلب
          </button>
        </>
      }
    >
      <form id="confirm-order-form" className="form" onSubmit={submit} noValidate>
        <div className="alert alert-info">
          {linesText(order)} — الإجمالي <Money value={order.originalTotal} />
        </div>
        <div className="form-grid two">
          <div className="field">
            <label htmlFor="delivery-date">
              يوم التسليم المتوقع<span className="required">*</span>
            </label>
            <input id="delivery-date" type="date" className="input" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="delivery-time">
              الساعة<span className="required">*</span>
            </label>
            <input id="delivery-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="transport-fee">
            سعر النقل للطلبية دي (ج.م)<span className="required">*</span>
          </label>
          <input id="transport-fee" className="input ltr" inputMode="decimal" placeholder="٠ لو مجاني" value={fee} onChange={(e) => setFee(e.target.value)} required data-testid="transport-fee" />
          <span className="field-hint">
            {quoted !== null ? (
              <>
                المقاول شاف قبل ما يطلب إن النقل حوالي <Money value={quoted} />
                {order.transport.distanceKm !== null ? ` (${formatQty(order.transport.distanceKm)} كم)` : ''}.
              </>
            ) : (
              'المقاول ما شافش رقم للنقل قبل ما يطلب.'
            )}{' '}
            النقل بيتدفع لك لوحده، برا فاتورة البضاعة.
          </span>
          {raised ? (
            <div className="alert alert-warning small mt-1">
              {quoted !== null ? 'السعر ده أعلى من اللي المقاول شافه' : 'المقاول ما كانش شايف سعر للنقل'}، فهيقدر يلغي الطلب قبل الاستلام لو مش مناسبه.
            </div>
          ) : null}
        </div>
        <p className="small muted mb-0">بعد التأكيد، المقاول هيشوف رقم الدفع ورقم موبايلك علشان يتواصل معاك.</p>
        <FieldError message={error} />
      </form>
    </Modal>
  );
}

/** Supplier rejects a pending order (optional reason). */
export function RejectOrderModal({ order, open, onClose, onDone }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await orderService.reject(order.id, reason.trim());
      onDone(updated);
      toast.info('تم رفض الطلب وبلّغنا المقاول.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title="رفض الطلب"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            رجوع
          </button>
          <button type="button" className="btn btn-danger" onClick={submit} disabled={busy}>
            {busy ? <Spinner small /> : null} ارفض الطلب
          </button>
        </>
      }
    >
      <div className="form">
        <p className="mb-0">
          هترفض طلب <strong>{order.itemName}</strong> ({linesText(order)}). الحركة دي مش هينفع ترجع فيها.
        </p>
        <div className="field">
          <label htmlFor="reject-reason">السبب (اختياري)</label>
          <textarea
            id="reject-reason"
            className="textarea"
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="مثلًا: الكمية مش متوفرة دلوقتي"
          />
        </div>
        <FieldError message={error} />
      </div>
    </Modal>
  );
}

const cairoParts = (iso) => {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const time = d.toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
  return { date, time };
};

/** Supplier or admin moves the delivery date of a confirmed order. */
export function RescheduleModal({ order, open, onClose, onDone }) {
  const toast = useToast();
  const minDate = useMemo(() => localISODate(0), []);
  const start = order.expectedDelivery ? cairoParts(order.expectedDelivery) : { date: localISODate(0), time: '10:00' };
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const when = new Date(`${date}T${time}`);
    if (!date || !time || Number.isNaN(when.getTime())) {
      setError('حدد اليوم والساعة.');
      return;
    }
    if (date < minDate) {
      setError('الميعاد مينفعش يبقى في يوم فات.');
      return;
    }
    setBusy(true);
    try {
      const updated = await orderService.reschedule(order.id, when.toISOString(), reason.trim());
      onDone(updated);
      toast.success('الميعاد اتعدّل وبلّغنا المقاول والسواق.');
    } catch (err) {
      setError(err.fields?.expectedDelivery || err.message);
    } finally {
      setBusy(false);
    }
  };

  const setToday = () => {
    const now = cairoParts(new Date().toISOString());
    setDate(now.date);
    setTime(now.time);
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title="عدّل ميعاد التسليم"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            رجوع
          </button>
          <button type="submit" form="reschedule-form" className="btn btn-primary" disabled={busy} data-testid="reschedule-submit">
            {busy ? <Spinner small /> : <Icon name="calendar" size={18} />} احفظ الميعاد
          </button>
        </>
      }
    >
      <form id="reschedule-form" className="form" onSubmit={submit} noValidate>
        <p className="muted small">المقاول بيقدر يأكد الاستلام بس في يوم الميعاد. لو البضاعة هتوصل في يوم تاني، عدّله هنا.</p>
        <button type="button" className="btn btn-outline btn-sm" onClick={setToday}>
          البضاعة وصلت النهارده
        </button>
        <div className="form-grid two">
          <div className="field">
            <label htmlFor="resched-date">اليوم</label>
            <input id="resched-date" type="date" className="input" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="resched-time">الساعة</label>
            <input id="resched-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="resched-reason">السبب (اختياري)</label>
          <input id="resched-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="مثلًا: العربية خرجت بدري" />
        </div>
        <FieldError message={error} />
      </form>
    </Modal>
  );
}
