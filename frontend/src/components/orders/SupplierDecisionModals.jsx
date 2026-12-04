import { useMemo, useState } from 'react';
import Modal from '../common/Modal.jsx';
import { Spinner, FieldError } from '../common/Feedback.jsx';
import { orderService } from '../../services/orders.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatMoney, formatQty } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';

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
  const [error, setError] = useState('');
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
    setBusy(true);
    try {
      const updated = await orderService.confirm(order.id, when.toISOString());
      onDone(updated);
      toast.success('تم تأكيد الطلب وبلّغنا المقاول بميعاد التسليم.');
    } catch (err) {
      setError(err.fields?.expectedDelivery || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title="تأكيد الطلب وتحديد ميعاد التسليم"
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
          {order.itemName} — {formatQty(order.quantity)} {order.unit} — الإجمالي {formatMoney(order.originalTotal)}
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
          هترفض طلب <strong>{order.itemName}</strong> ({formatQty(order.quantity)} {order.unit}). الحركة دي مش هينفع ترجع فيها.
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
