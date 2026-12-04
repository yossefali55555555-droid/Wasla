import { useEffect, useRef, useState } from 'react';
import Modal from '../common/Modal.jsx';
import { Spinner, FieldError } from '../common/Feedback.jsx';
import QuantityStepper from './QuantityStepper.jsx';
import SignaturePad from './SignaturePad.jsx';
import { orderService } from '../../services/orders.js';
import { useToast } from '../../context/ToastContext.jsx';
import { compressPhoto } from '../../utils/image.js';
import { formatMoney, formatQty, previewTotal } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';

/**
 * ONE-step on-site delivery confirmation on the contractor's device while the
 * driver is present: driver name, delivered quantity (stepper), driver
 * signature (canvas) and an optional photo. Sent as multipart FormData.
 * The live total shown here is only a preview — the server computes the
 * real final invoice from the snapshotted unit price.
 */
export default function DeliveryConfirmModal({ order, open, onClose, onDone }) {
  const toast = useToast();
  const signatureRef = useRef(null);
  const [driverName, setDriverName] = useState('');
  const [deliveredQuantity, setDeliveredQuantity] = useState(order.quantity);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [signed, setSigned] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setDriverName('');
      setDeliveredQuantity(order.quantity);
      setDeliveryNote('');
      setPhoto(null);
      setPhotoPreview('');
      setSigned(false);
      setErrors({});
    }
  }, [open, order.quantity]);

  useEffect(
    () => () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    },
    [photoPreview]
  );

  const shortage = deliveredQuantity < order.quantity;
  const shortageQty = Math.round((order.quantity - deliveredQuantity) * 1000) / 1000;
  const estimated = previewTotal(order.unitPrice, deliveredQuantity);

  const onPhotoChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setErrors((prev) => ({ ...prev, photo: '' }));
    try {
      const compressed = await compressPhoto(file);
      if (compressed.size > 4 * 1024 * 1024) throw new Error('الصورة كبيرة زيادة حتى بعد الضغط.');
      setPhoto(compressed);
      setPhotoPreview(URL.createObjectURL(compressed));
    } catch (error) {
      setErrors((prev) => ({ ...prev, photo: error.message }));
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = () => {
    setPhoto(null);
    setPhotoPreview('');
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (driverName.trim().length < 2) nextErrors.driverName = 'اكتب اسم السواق.';
    if (!(deliveredQuantity >= 0) || deliveredQuantity > order.quantity) {
      nextErrors.deliveredQuantity = `الكمية لازم تكون بين صفر و ${formatQty(order.quantity)}.`;
    }
    if (!signatureRef.current || signatureRef.current.isEmpty()) nextErrors.signature = 'خلّي السواق يوقّع الأول.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error(Object.values(nextErrors)[0]);
      return;
    }

    setBusy(true);
    try {
      const signatureBlob = await signatureRef.current.toBlob();
      const formData = new FormData();
      formData.append('driverName', driverName.trim());
      formData.append('deliveredQuantity', String(deliveredQuantity));
      formData.append('deliveryNote', deliveryNote.trim());
      formData.append('signature', signatureBlob, 'signature.png');
      if (photo) formData.append('photo', photo, photo.name || 'delivery-photo.jpg');

      const updated = await orderService.deliver(order.id, formData);
      onDone(updated);
      if (updated.hasShortage) {
        toast.warning(`تم الاستلام بعجز. الفاتورة النهائية: ${formatMoney(updated.finalInvoice)}`);
      } else {
        toast.success(`تم الاستلام بنجاح. الفاتورة النهائية: ${formatMoney(updated.finalInvoice)}`);
      }
    } catch (error) {
      setErrors(error.fields || {});
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      size="lg"
      onClose={busy ? undefined : onClose}
      closeOnBackdrop={false}
      title="تأكيد الاستلام في الموقع"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            رجوع
          </button>
          <button type="submit" form="delivery-form" className="btn btn-cta btn-lg" disabled={busy || photoBusy} data-testid="delivery-submit">
            {busy ? <Spinner small /> : <Icon name="check" size={18} />} أكّد الاستلام
          </button>
        </>
      }
    >
      <form id="delivery-form" className="form" onSubmit={submit} noValidate>
        <div className="alert alert-info">
          <Icon name="truck" size={18} />
          <span>اعمل الخطوة دي والسواق واقف معاك: اكتب اسمه، راجع الكمية، وخليه يوقّع على الشاشة.</span>
        </div>

        <div className="field">
          <label htmlFor="driver-name">
            اسم السواق<span className="required">*</span>
          </label>
          <input
            id="driver-name"
            className={`input ${errors.driverName ? 'invalid' : ''}`}
            value={driverName}
            onChange={(e) => setDriverName(e.target.value)}
            maxLength={100}
            autoComplete="off"
            required
          />
          <FieldError message={errors.driverName} />
        </div>

        <div className="grid two">
          <div className="stack-sm">
            <QuantityStepper
              id="delivered-qty"
              label="الكمية اللي اتسلمت فعلًا"
              unit={order.unit}
              value={deliveredQuantity}
              onChange={setDeliveredQuantity}
              min={0}
              max={order.quantity}
              invalid={Boolean(errors.deliveredQuantity)}
            />
            <span className="field-hint">
              الكمية المطلوبة: {formatQty(order.quantity)} {order.unit}
            </span>
            <FieldError message={errors.deliveredQuantity} />
          </div>

          <div className="invoice-live" aria-live="polite">
            <div className="row-between">
              <span className="muted small">سعر الوحدة</span>
              <strong>{formatMoney(order.unitPrice)}</strong>
            </div>
            <div className="row-between">
              <span className="muted small">الإجمالي الأصلي</span>
              <span className={shortage ? 'money-strike' : ''}>{formatMoney(order.originalTotal)}</span>
            </div>
            <div className="row-between">
              <span className="muted small">الإجمالي المتوقع بعد الاستلام</span>
              <span className="money-final" data-testid="live-total">
                {formatMoney(estimated)}
              </span>
            </div>
            <span className="xsmall muted">الفاتورة النهائية بتتحسب على السيرفر.</span>
          </div>
        </div>

        {shortage ? (
          <div className="alert alert-warning" role="alert" data-testid="shortage-warning">
            <Icon name="alert" size={18} />
            <span>الكمية المستلمة أقل من المطلوبة بـ {formatQty(shortageQty)} {order.unit}. هنبلّغ المورد والإدارة بالعجز والفاتورة هتتعدّل.</span>
          </div>
        ) : null}

        <div className="field">
          <span className="label">
            توقيع السواق<span className="required">*</span>
          </span>
          <SignaturePad
            ref={signatureRef}
            invalid={Boolean(errors.signature)}
            onChange={(hasInk) => {
              setSigned(hasInk);
              if (hasInk) setErrors((prev) => ({ ...prev, signature: '' }));
            }}
          />
          <FieldError message={errors.signature} />
          {signed ? null : <span className="field-hint">التوقيع بيقوم مقام البصمة.</span>}
        </div>

        <div className="field">
          <label htmlFor="delivery-photo">صورة البضاعة (اختياري)</label>
          <input
            id="delivery-photo"
            type="file"
            accept="image/*"
            capture="environment"
            className="input"
            onChange={onPhotoChange}
            disabled={photoBusy}
            data-testid="delivery-photo"
          />
          {photoBusy ? <span className="field-hint">بنجهّز الصورة…</span> : null}
          <FieldError message={errors.photo} />
          {photoPreview ? (
            <div className="photo-preview mt-2">
              <img src={photoPreview} alt="معاينة صورة البضاعة" />
              <button type="button" className="btn btn-danger-outline btn-sm mt-2" onClick={removePhoto}>
                شيل الصورة
              </button>
            </div>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="delivery-note">ملاحظة (اختياري)</label>
          <textarea
            id="delivery-note"
            className="textarea"
            maxLength={500}
            value={deliveryNote}
            onChange={(e) => setDeliveryNote(e.target.value)}
            placeholder="مثلًا: كرتونة واحدة مفتوحة"
          />
        </div>
      </form>
    </Modal>
  );
}
