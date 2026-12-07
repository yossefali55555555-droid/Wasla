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
import Money from '../common/Money.jsx';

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
  // The driver who accepted the job, when there is one (still editable).
  // A Wasla driver took the order: no name to type, the code and signature are enough.
  const waslaDriver = ['accepted', 'picked_up'].includes(order.dispatch?.state) ? order.dispatch?.driver : null;
  const [driverName, setDriverName] = useState('');
  const [pin, setPin] = useState('');
  // Device location at confirmation: 'locating' | 'ok' | 'denied' | 'unavailable'
  const [geo, setGeo] = useState({ state: 'locating', coords: null });
  const lines = order.items && order.items.length ? order.items : [{ id: order.id, itemName: order.itemName, unit: order.unit, unitPrice: order.unitPrice, quantity: order.quantity }];
  const multi = lines.length > 1;
  const fullQuantities = () => Object.fromEntries(lines.map((l) => [l.id, l.quantity]));
  const [quantities, setQuantities] = useState(fullQuantities);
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
      setPin('');
      setQuantities(fullQuantities());
      setDeliveryNote('');
      setPhoto(null);
      setPhotoPreview('');
      setSigned(false);
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order.id]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    if (!('geolocation' in navigator)) {
      setGeo({ state: 'unavailable', coords: null });
      return undefined;
    }
    setGeo({ state: 'locating', coords: null });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!cancelled) {
          setGeo({
            state: 'ok',
            coords: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }
          });
        }
      },
      (err) => {
        if (!cancelled) setGeo({ state: err.code === 1 ? 'denied' : 'unavailable', coords: null });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(
    () => () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    },
    [photoPreview]
  );

  const qtyOf = (l) => quantities[l.id] ?? l.quantity;
  const shortLines = lines.filter((l) => qtyOf(l) < l.quantity);
  const shortage = shortLines.length > 0;
  const estimated = Math.round(lines.reduce((sum, l) => sum + previewTotal(l.unitPrice, qtyOf(l)), 0) * 100) / 100;
  const shortageSummary = shortLines.map((l) => `${l.itemName} ناقص ${formatQty(Math.round((l.quantity - qtyOf(l)) * 1000) / 1000)} ${l.unit}`).join('، ');
  // Single-line orders keep the original field names.
  const deliveredQuantity = qtyOf(lines[0]);
  const setDeliveredQuantity = (q) => setQuantities((prev) => ({ ...prev, [lines[0].id]: q }));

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
    if (!/^\d{4}$/.test(pin)) nextErrors.deliveryPin = 'اكتب كود التسليم (٤ أرقام) اللي مع السواق.';
    if (!waslaDriver && driverName.trim().length < 2) nextErrors.driverName = 'اكتب اسم السواق.';
    lines.forEach((l, index) => {
      const q = qtyOf(l);
      if (!(q >= 0) || q > l.quantity) {
        nextErrors[multi ? `items.${index}` : 'deliveredQuantity'] = `الكمية لازم تكون بين صفر و ${formatQty(l.quantity)}.`;
      }
    });
    if (!signatureRef.current || signatureRef.current.isEmpty()) nextErrors.signature = 'خلّي السواق يوقّع الأول.';
    if (shortage && !photo) nextErrors.photo = 'في حالة العجز لازم تصوّر البون أو الحمولة.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error(Object.values(nextErrors)[0]);
      return;
    }

    setBusy(true);
    try {
      const signatureBlob = await signatureRef.current.toBlob();
      const formData = new FormData();
      if (!waslaDriver) formData.append('driverName', driverName.trim());
      formData.append('deliveryPin', pin);
      if (geo.coords) {
        formData.append('lat', String(geo.coords.lat));
        formData.append('lng', String(geo.coords.lng));
        formData.append('accuracy', String(Math.round(geo.coords.accuracy || 0)));
      }
      formData.append('items', JSON.stringify(lines.map((l) => ({ id: l.id, deliveredQuantity: qtyOf(l) }))));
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
          <span>اعمل الخطوة دي والسواق واقف معاك: خد منه كود التسليم، اكتب اسمه، راجع الكمية، وخليه يوقّع على الشاشة.</span>
        </div>

        <div className="field">
          <label htmlFor="delivery-pin">
            كود التسليم اللي مع السواق<span className="required">*</span>
          </label>
          <input
            id="delivery-pin"
            className={`input pin-input ${errors.deliveryPin ? 'invalid' : ''}`}
            value={pin}
            onChange={(e) => {
              const digits = e.target.value
                .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
                .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
                .replace(/\D/g, '')
                .slice(0, 4);
              setPin(digits);
              if (digits.length === 4) setErrors((prev) => ({ ...prev, deliveryPin: '' }));
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            dir="ltr"
            placeholder="0000"
            required
            data-testid="delivery-pin"
          />
          <span className="field-hint">المورد بيدي الكود ده للسواق. بيثبت إن السواق جاي من المورد ده.</span>
          <FieldError message={errors.deliveryPin} />
        </div>

        {waslaDriver ? (
          <div className="driver-line card-muted" style={{ padding: '.75rem', borderRadius: 'var(--radius-md)' }} data-testid="wasla-driver">
            <span className="driver-line__avatar" aria-hidden="true">
              <Icon name="truck" size={20} />
            </span>
            <div>
              <span className="small muted">السواق</span>
              <div>
                <strong>{waslaDriver.name}</strong>
                {waslaDriver.vehicleType ? <span className="small muted"> · {waslaDriver.vehicleType}</span> : null}
              </div>
            </div>
          </div>
        ) : (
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
        )}

        {multi ? (
          <div className="delivery-lines">
            <span className="label">الكميات اللي اتسلمت فعلًا</span>
            {lines.map((l, index) => (
              <div className={`delivery-line ${qtyOf(l) < l.quantity ? 'short' : ''}`} key={l.id}>
                <div className="delivery-line__name">
                  {l.itemName} <span className="muted small">(<Money value={l.unitPrice} /> / {l.unit})</span>
                </div>
                <QuantityStepper
                  id={`delivered-qty-${l.id}`}
                  label={`المستلم من ${l.itemName}`}
                  unit={l.unit}
                  value={qtyOf(l)}
                  onChange={(q) => setQuantities((prev) => ({ ...prev, [l.id]: q }))}
                  min={0}
                  max={l.quantity}
                  invalid={Boolean(errors[`items.${index}`])}
                />
                <span className="field-hint">
                  المطلوب: {formatQty(l.quantity)} {l.unit}
                </span>
                <FieldError message={errors[`items.${index}`]} />
              </div>
            ))}
            <div className="invoice-live" aria-live="polite">
              <div className="row-between">
                <span className="muted small">الإجمالي الأصلي</span>
                <span className={shortage ? 'money-strike' : ''}><Money value={order.originalTotal} /></span>
              </div>
              <div className="row-between">
                <span className="muted small">الإجمالي المتوقع بعد الاستلام</span>
                <span className="money-final" data-testid="live-total">
                  <Money value={estimated} />
                </span>
              </div>
              <span className="xsmall muted">الفاتورة النهائية بتتحسب على السيرفر.</span>
            </div>
          </div>
        ) : (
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
                <strong><Money value={order.unitPrice} /></strong>
              </div>
              <div className="row-between">
                <span className="muted small">الإجمالي الأصلي</span>
                <span className={shortage ? 'money-strike' : ''}><Money value={order.originalTotal} /></span>
              </div>
              <div className="row-between">
                <span className="muted small">الإجمالي المتوقع بعد الاستلام</span>
                <span className="money-final" data-testid="live-total">
                  <Money value={estimated} />
                </span>
              </div>
              <span className="xsmall muted">الفاتورة النهائية بتتحسب على السيرفر.</span>
            </div>
          </div>
        )}

        {shortage ? (
          <div className="alert alert-warning" role="alert" data-testid="shortage-warning">
            <Icon name="alert" size={18} />
            <span>فيه عجز: {shortageSummary}. هنبلّغ المورد والإدارة بالعجز والفاتورة هتتعدّل، ولازم تصوّر البون أو الحمولة.</span>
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
          <label htmlFor="delivery-photo">
            {shortage ? (
              <>
                صورة البون أو الحمولة<span className="required">*</span>
              </>
            ) : (
              'صورة البضاعة (اختياري)'
            )}
          </label>
          {shortage && !photo ? <span className="field-hint">مطلوبة لأن فيه عجز: الصورة بتثبت اللي وصل فعلًا.</span> : null}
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

        <p className={`geo-status ${geo.state}`} aria-live="polite">
          <Icon name="locate" size={16} />
          {geo.state === 'locating' ? 'بنسجّل مكان الاستلام…' : null}
          {geo.state === 'ok' ? 'اتسجّل مكان الاستلام.' : null}
          {geo.state === 'denied' ? 'إذن الموقع مقفول. تقدر تكمّل، بس الاستلام هيتسجّل من غير مكان.' : null}
          {geo.state === 'unavailable' ? 'مقدرناش نحدد المكان. تقدر تكمّل عادي.' : null}
        </p>
      </form>
    </Modal>
  );
}
