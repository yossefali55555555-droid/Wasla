import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Modal from '../../components/common/Modal.jsx';
import SiteSelector from '../../components/orders/SiteSelector.jsx';
import MapPicker from '../../components/maps/MapPicker.jsx';
import QuantityStepper from '../../components/orders/QuantityStepper.jsx';
import { Spinner, FieldError } from '../../components/common/Feedback.jsx';
import Icon from '../../components/common/Icon.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { formatQty, previewTotal } from '../../utils/format.js';
import Money from '../../components/common/Money.jsx';
import ProductThumb from '../../components/common/ProductThumb.jsx';
import DeliveryInfo from '../../components/offers/DeliveryInfo.jsx';
import TransportQuote from '../../components/offers/TransportQuote.jsx';
import { useTransportQuote } from '../../hooks/useTransportQuote.js';
import WhatsappOrderButton from '../../components/common/WhatsappOrderButton.jsx';

const supplierLabel = (s) => s.company || s.name;
const groupTotal = (lines) => Math.round(lines.reduce((sum, l) => sum + previewTotal(l.price, l.quantity), 0) * 100) / 100;

/** Contractor cart: products grouped by supplier; each supplier becomes one order. */
export default function CartPage() {
  const cart = useCart();
  const [checkout, setCheckout] = useState(null); // supplier id being ordered
  useDocumentTitle('السلة');

  const group = cart.groups.find((g) => g.supplier.id === checkout) || null;

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>السلة</h1>
          <p>كل مورد بيتبعتله طلب واحد فيه كل منتجاته. بيتأكد مرة واحدة، والاستلام بيتعمل مرة واحدة.</p>
        </div>
      </div>

      {cart.groups.length === 0 ? (
        <div className="empty-state card" data-testid="cart-empty">
          <Icon name="cart" size={32} />
          <p>السلة فاضية. ضيف منتجات من صفحة العروض، ولو كذا منتج من نفس المورد هيتطلبوا مع بعض في طلب واحد.</p>
          <Link to="/contractor/browse" className="btn btn-cta">
            تصفح العروض
          </Link>
        </div>
      ) : (
        cart.groups.map((g) => (
          <section className="card cart-group" key={g.supplier.id} data-testid="cart-group">
            <div className="cart-group__head">
              <h2 className="mb-0">
                <Icon name="store" size={20} /> {supplierLabel(g.supplier)}
              </h2>
              <span className="muted small">{formatQty(g.lines.length)} {g.lines.length === 1 ? 'منتج' : 'منتجات'}</span>
            </div>

            <ul className="cart-lines">
              {g.lines.map((line) => (
                <li className="cart-line" key={line.offerId} data-testid="cart-line">
                  <div className="cart-line__main">
                    <ProductThumb imageId={line.imageId} name={line.itemName} size={44} />
                    <div>
                    <div className="cart-line__name">{line.itemName}{line.brand ? <span className="brand-tag ms-1">{line.brand}</span> : null}</div>
                    <div className="muted small">
                      فئة {line.classType}
                      {line.material ? `، ${line.material}` : ''}، <Money value={line.price} /> / {line.unit}
                    </div>
                    <div className="cart-line__controls mt-2">
                      <div className="stepper-field">
                        <QuantityStepper
                          id={`cart-qty-${line.offerId}`}
                          label="الكمية"
                          unit={line.unit}
                          value={line.quantity}
                          onChange={(q) => cart.setQuantity(line.offerId, q)}
                          min={0.001}
                          max={1000000}
                        />
                      </div>
                      <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => cart.remove(line.offerId)}>
                        <Icon name="trash" size={16} /> شيل
                      </button>
                    </div>
                    </div>
                  </div>
                  <div className="cart-line__total"><Money value={previewTotal(line.price, line.quantity)} /></div>
                </li>
              ))}
            </ul>

            <div className="cart-total">
              <span>إجمالي البضاعة التقريبي</span>
              <span className="money-final"><Money value={groupTotal(g.lines)} /></span>
            </div>
            <div className="cart-transport small">
              <DeliveryInfo delivery={g.supplier.delivery} />
            </div>
            <p className="xsmall muted">السعر بيتثبت على الطلب لحظة الإرسال من عرض المورد الحالي.</p>
            <button type="button" className="btn btn-cta btn-lg" onClick={() => setCheckout(g.supplier.id)} data-testid="cart-checkout">
              <Icon name="send" size={18} /> ابعت الطلب لـ {supplierLabel(g.supplier)}
            </button>
          </section>
        ))
      )}

      {cart.groups.length ? (
        <section className="card wa-order-card" aria-labelledby="cart-wa-title">
          <div>
            <h2 id="cart-wa-title" className="h3 mb-0">تحب تكمّل الطلب على واتساب؟</h2>
            <p className="muted small mb-0">ابعت السلة دي لفريق وصلة على واتساب، وإحنا نسجّل الطلب في حسابك ونبلغك أول ما المورد يأكده.</p>
          </div>
          <WhatsappOrderButton
            source="cart"
            lines={cart.groups.flatMap((g) => g.lines.map((l) => ({ name: `${l.itemName} (${supplierLabel(g.supplier)})`, quantity: l.quantity, unit: l.unit, offerId: l.offerId })))}
          />
        </section>
      ) : null}

      {group ? <CheckoutModal group={group} onClose={() => setCheckout(null)} /> : null}
    </div>
  );
}

function CheckoutModal({ group, onClose }) {
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const mapRef = useRef(null);
  const [note, setNote] = useState('');
  const [location, setLocation] = useState(null);
  const [address, setAddress] = useState('');
  const [siteId, setSiteId] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const transport = useTransportQuote((group?.lines || []).map((l) => ({ offerId: l.offerId, quantity: l.quantity })), group ? location : null);

  useEffect(() => {
    setErrors({});
  }, [group.supplier.id]);

  const submit = async (event) => {
    event.preventDefault();
    if (!location) {
      setErrors({ deliveryLocation: 'حدد مكان التسليم على الخريطة.' });
      return;
    }
    setBusy(true);
    try {
      const order = await orderService.create({
        items: group.lines.map((l) => ({ offerId: l.offerId, quantity: l.quantity })),
        note: note.trim(),
        deliveryLocation: { lat: location.lat, lng: location.lng },
        deliveryAddress: address.trim(),
        ...(siteId ? { siteId } : {})
      });
      cart.removeMany(group.lines.map((l) => l.offerId));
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
      open
      size="lg"
      title={`طلب من ${supplierLabel(group.supplier)}`}
      onClose={busy ? undefined : onClose}
      onOpened={() => mapRef.current?.invalidateSize()}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            رجوع للسلة
          </button>
          <button type="submit" form="cart-order-form" className="btn btn-cta" disabled={busy} data-testid="cart-order-submit">
            {busy ? <Spinner small /> : <Icon name="send" size={18} />} ابعت الطلب
          </button>
        </>
      }
    >
      <form id="cart-order-form" className="form" onSubmit={submit} noValidate>
        <div className="alert alert-info">
          <span>
            {group.lines.map((l) => `${formatQty(l.quantity)} ${l.unit} ${l.itemName}`).join('، ')}. الإجمالي التقريبي{' '}
            <strong><Money value={groupTotal(group.lines)} /></strong>، والنقل بيتحسب تحت أول ما تحدد مكان التسليم.
          </span>
        </div>

        <div className="field">
          <label htmlFor="cart-note">ملاحظة للمورد (اختياري)</label>
          <textarea
            id="cart-note"
            className="textarea"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="مثلًا: التسليم الصبح بدري، الدور الأرضي"
          />
        </div>

        <SiteSelector
          idPrefix="cart-site"
          location={location}
          address={address}
          onPick={({ location: loc, address: addr, siteId: picked }) => {
            if (loc) setLocation(loc);
            if (addr) setAddress(addr);
            setSiteId(picked || null);
          }}
        />

        <MapPicker
          ref={mapRef}
          idPrefix="cart-delivery"
          name="cart-delivery"
          label="مكان التسليم *"
          value={location}
          onChange={setLocation}
          onAddress={setAddress}
          autoLocate
        />
        <FieldError message={errors.deliveryLocation || errors['deliveryLocation.lat']} />
        <TransportQuote quote={transport.quotes?.[0]} loading={transport.loading} needsSite={!location} />

        <div className="field">
          <label htmlFor="cart-address">عنوان التسليم بالتفصيل</label>
          <input
            id="cart-address"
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
