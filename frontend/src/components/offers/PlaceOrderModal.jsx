import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../common/Modal.jsx';
import SiteSelector from '../orders/SiteSelector.jsx';
import MapPicker from '../maps/MapPicker.jsx';
import QuantityStepper from '../orders/QuantityStepper.jsx';
import { Spinner, FieldError } from '../common/Feedback.jsx';
import { orderService } from '../../services/orders.js';
import { useToast } from '../../context/ToastContext.jsx';
import { previewTotal, formatKm, formatQty } from '../../utils/format.js';
import Icon from '../common/Icon.jsx';
import Money from '../common/Money.jsx';
import DeliveryInfo from './DeliveryInfo.jsx';
import TransportQuote from './TransportQuote.jsx';
import SupplierRating from './SupplierRating.jsx';
import ProductThumb from '../common/ProductThumb.jsx';
import { useTransportQuote } from '../../hooks/useTransportQuote.js';

/** Contractor places an order: quantity, optional note, delivery location on a map. */
export default function PlaceOrderModal({ offer, open, onClose, initialLocation, initialQuantity }) {
  const toast = useToast();
  const navigate = useNavigate();
  const mapRef = useRef(null);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [location, setLocation] = useState(initialLocation || null);
  const [address, setAddress] = useState('');
  const [siteId, setSiteId] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const transport = useTransportQuote(offer ? [{ offerId: offer.id, quantity: Number(quantity) || 0 }] : [], offer ? location : null);

  useEffect(() => {
    if (open) {
      setQuantity(initialQuantity > 0 ? initialQuantity : 1);
      setNote('');
      setErrors({});
      setAddress('');
      setSiteId(null);
      setLocation(initialLocation || null);
    }
  }, [open, initialLocation]);

  if (!offer) return null;

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!(quantity > 0)) nextErrors.quantity = 'الكمية لازم تكون أكبر من صفر.';
    else if (typeof offer.available === 'number' && quantity > offer.available)
      nextErrors.quantity = offer.available > 0 ? `المتاح ${formatQty(offer.available)} ${offer.unit} بس.` : 'المنتج ده نفد من المخزن.';
    if (!location) nextErrors.deliveryLocation = 'حدد مكان التسليم على الخريطة.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setBusy(true);
    try {
      const order = await orderService.create({
        offerId: offer.id,
        quantity,
        note: note.trim(),
        deliveryLocation: { lat: location.lat, lng: location.lng },
        deliveryAddress: address.trim(),
        ...(siteId ? { siteId } : {})
      });
      onClose();
      navigate(`/orders/${order.id}`);
      toast.success('تم إرسال طلبك للمورد. هنبلّغك أول ما يأكده.');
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
      title={`طلب ${offer.itemName}`}
      onClose={busy ? undefined : onClose}
      onOpened={() => mapRef.current?.invalidateSize()}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            إلغاء
          </button>
          <button type="submit" form="place-order-form" className="btn btn-cta" disabled={busy || offer.available === 0} data-testid="place-order-submit">
            {busy ? <Spinner small /> : <Icon name="cart" size={18} />} ابعت الطلب
          </button>
        </>
      }
    >
      <form id="place-order-form" className="form" onSubmit={submit} noValidate>
        <div className="order-product">
          <ProductThumb imageId={offer.imageId} name={offer.itemName} size={88} />
          <div className="order-product__info">
            <div className="order-product__price">
              <Money value={offer.price} /> <span className="muted small">/ {offer.unit}</span>
            </div>
            <div className="small">
              فئة {offer.classType}
              {offer.brand ? `، ماركة ${offer.brand}` : ''}
              {offer.material ? `، ${offer.material}` : ''}
            </div>
            <div className="small">
              <strong>{offer.supplier.company || offer.supplier.name}</strong>
              {typeof offer.distanceKm === 'number' ? <span className="muted">، على بعد {formatKm(offer.distanceKm)}</span> : null}
            </div>
            <SupplierRating rating={offer.supplier.rating} compact />
            {offer.description ? <div className="xsmall muted">{offer.description}</div> : null}
          </div>
        </div>

        <div className="grid two">
          <div className="stack-sm">
            <QuantityStepper
              id="order-qty"
              label="الكمية"
              unit={offer.unit}
              value={quantity}
              onChange={setQuantity}
              min={0.001}
              max={typeof offer.available === 'number' && offer.available > 0 ? offer.available : 1000000}
            />
            {typeof offer.available === 'number' ? (
              <span className={`small ${offer.available > 0 ? 'muted' : 'text-danger'}`} data-testid="order-available">
                {offer.available > 0 ? `المتاح في المخزن: ${formatQty(offer.available)} ${offer.unit}` : 'المنتج ده نفد من المخزن ومينفعش يتطلب دلوقتي.'}
              </span>
            ) : null}
            <FieldError message={errors.quantity} />
          </div>
          <div className="invoice-live">
            <div className="row-between">
              <span className="muted small">الإجمالي التقريبي</span>
              <span className="money-final"><Money value={previewTotal(offer.price, quantity)} /></span>
            </div>
            <span className="small"><DeliveryInfo compact delivery={offer.supplier?.delivery} /></span>
            <span className="xsmall muted">السعر بيتثبت على الطلب لحظة الإرسال، وأي تغيير بعد كده مش هيأثر عليه.</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="order-note">ملاحظة للمورد (اختياري)</label>
          <textarea
            id="order-note"
            className="textarea"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="مثلًا: التسليم الصبح بدري، الدور الأرضي"
          />
        </div>

        <SiteSelector
          idPrefix="order-site"
          location={location}
          address={address}
          onPick={({ location: loc, address: addr, siteId: picked }) => {
            if (loc) setLocation(loc);
            if (addr) setAddress(addr);
            setSiteId(picked || null);
          }}
        />

        {open ? (
          <MapPicker
            ref={mapRef}
            idPrefix="delivery"
            name="delivery"
            label="مكان التسليم *"
            value={location}
            onChange={setLocation}
            onAddress={setAddress}
            autoLocate={!initialLocation}
          />
        ) : null}
        <FieldError message={errors.deliveryLocation || errors['deliveryLocation.lat']} />
        <TransportQuote quote={transport.quotes?.[0]} loading={transport.loading} needsSite={!location} />

        <div className="field">
          <label htmlFor="order-address">عنوان التسليم بالتفصيل</label>
          <input
            id="order-address"
            className="input"
            maxLength={300}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="الشارع، رقم العمارة، علامة مميزة"
          />
        </div>
      </form>
    </Modal>
  );
}
