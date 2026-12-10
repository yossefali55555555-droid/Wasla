import { useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext.jsx';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCart } from '../../context/CartContext.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, OrderStatus, BackLink, Spinner, WhatsappBadge } from '../../components/common/Feedback.jsx';
import OrderTimeline from '../../components/orders/OrderTimeline.jsx';
import OrderChat from '../../components/orders/OrderChat.jsx';
import DeliveryConfirmModal from '../../components/orders/DeliveryConfirmModal.jsx';
import DriverPanel from '../../components/driver/DriverPanel.jsx';
import { ConfirmOrderModal, RejectOrderModal, RescheduleModal } from '../../components/orders/SupplierDecisionModals.jsx';
import SecureImage from '../../components/common/SecureImage.jsx';
import { formatQty, formatDateLong, formatDateTime } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';
import Money from '../../components/common/Money.jsx';
import { leadTimeText } from '../../utils/delivery.js';

function backPathFor(role) {
  if (role === 'admin') return '/admin/orders';
  if (role === 'supplier') return '/supplier/orders';
  if (role === 'staff') return '/team';
  if (role === 'driver') return '/driver';
  return '/contractor/orders';
}

export default function OrderDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: order, error, loading, reload, setData } = useAsync(() => orderService.get(id), [id]);
  // Links from message notifications end in #messages: open the thread.
  useEffect(() => {
    if (!order || window.location.hash !== '#messages') return undefined;
    const t = setTimeout(() => document.getElementById('messages')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    return () => clearTimeout(t);
  }, [order?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [modal, setModal] = useState(null);
  const toast = useToast();
  const [pinBusy, setPinBusy] = useState(false);
  const [seal, setSeal] = useState({ busy: false, result: null });
  const cart = useCart();
  const navigate = useNavigate();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [reordering, setReordering] = useState(false);
  const [asking, setAsking] = useState(false);
  useDocumentTitle(order ? `طلب ${order.itemName}` : 'تفاصيل الطلب');

  if (loading && !order) return <Loading />;
  if (error) {
    return (
      <div className="container">
        <ErrorState error={error} onRetry={reload} />
      </div>
    );
  }
  if (!order) return null;

  const isContractor = user.role === 'contractor';
  const isSupplier = user.role === 'supplier';
  // Receipt is confirmed only on the delivery day (Cairo time).
  const cairoDay = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const wrongDay = Boolean(order.expectedDelivery) && order.status === 'confirmed' && cairoDay(order.expectedDelivery) !== cairoDay(Date.now());
  const askReschedule = async () => {
    setAsking(true);
    try {
      await orderService.requestReschedule(order.id);
      toast.success('بعتنا للمورد يعدّل الميعاد. هيوصلك إشعار لما يعدّله.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAsking(false);
    }
  };
  const supplier = order.supplier || {};
  const contractor = order.contractor || {};

  const handleUpdated = (updated) => {
    setData(updated);
    setModal(null);
  };

  const newPin = async () => {
    setPinBusy(true);
    try {
      setData(await orderService.regeneratePin(order.id));
      toast.success('طلع كود جديد. ابعته للسواق، والكود القديم مبقاش شغال.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPinBusy(false);
    }
  };

  const checkSeal = async () => {
    setSeal({ busy: true, result: null });
    try {
      setSeal({ busy: false, result: await orderService.verifySeal(order.id) });
    } catch (err) {
      setSeal({ busy: false, result: null });
      toast.error(err.message);
    }
  };

  const cancelOrder = async () => {
    try {
      setData(await orderService.cancel(order.id, cancelReason.trim()));
      setCancelOpen(false);
      toast.success('الطلب اتلغى وبلّغنا المورد.');
    } catch (err) {
      toast.error(err.message);
      setCancelOpen(false);
      reload();
    }
  };

  const orderAgain = async () => {
    setReordering(true);
    try {
      const { available, unavailable } = await orderService.reorder(order.id);
      available.forEach(({ offer, quantity }) => cart.add(offer, quantity));
      const changed = available.filter((a) => a.offer.price !== a.oldPrice).length;
      if (!available.length) {
        toast.error('المنتجات دي مبقتش متاحة عند المورد ده. دوّر عليها في العروض.');
        return;
      }
      toast.success(
        `اتضاف ${available.length.toLocaleString('ar-EG')} منتج للسلة بنفس الكميات${changed ? '، وفيه أسعار اتغيرت من الطلب القديم' : ''}.` +
          (unavailable.length ? ` مش متاح دلوقتي: ${unavailable.join('، ')}.` : '')
      );
      navigate('/contractor/cart');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReordering(false);
    }
  };

  const check = order.deliveryCheck;
  const multi = (order.items?.length || 0) > 1;

  return (
    <div className="container">
      <BackLink to={backPathFor(user.role)}>رجوع للطلبات</BackLink>

      <div className="page-header mt-2">
        <div>
          <h1>{order.itemName}</h1>
          <p>
            طلب رقم {order.id.slice(-6)}، {multi ? `${formatQty(order.items.length)} منتجات من مورد واحد` : `${order.categoryName}، فئة ${order.classType}`}
          </p>
        </div>
        <div className="row" style={{ alignItems: 'center', gap: '10px' }}>
          {isContractor && order.status === 'pending' ? (
            <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setCancelOpen(true)} data-testid="cancel-order">
              الغي الطلب
            </button>
          ) : null}
          {isContractor && order.status !== 'pending' && cart.enabled ? (
            <button type="button" className="btn btn-outline btn-sm" onClick={orderAgain} disabled={reordering} data-testid="order-again">
              {reordering ? <Spinner small /> : <Icon name="refresh" size={16} />} اطلبه تاني
            </button>
          ) : null}
          {(isSupplier || user.role === 'admin') && order.status === 'confirmed' ? (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setModal('reschedule')} data-testid="open-reschedule">
              <Icon name="calendar" size={16} /> عدّل الميعاد
            </button>
          ) : null}
          {order.status === 'confirmed' || order.status === 'completed' ? (
            <Link to={`/orders/${order.id}/invoice`} className="btn btn-outline btn-sm" data-testid="open-invoice">
              <Icon name="receipt" size={16} /> {order.status === 'completed' ? 'الفاتورة PDF' : 'الفاتورة المبدئية'}
            </Link>
          ) : null}
          <WhatsappBadge order={order} />
          <OrderStatus status={order.status} cancelled={order.cancelledBy === 'contractor'} />
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="تلغي الطلب؟"
        danger
        confirmLabel="أيوه، الغيه"
        onClose={() => setCancelOpen(false)}
        onConfirm={cancelOrder}
      >
        <p>
          {order.status === 'pending'
            ? 'المورد لسه ما أكدش الطلب، فتقدر تلغيه. هنبلّغ المورد إن الطلب اتلغى.'
            : 'المورد حط سعر نقل أعلى من اللي كان ظاهر لك، فتقدر تلغي الطلب قبل الاستلام. هنبلّغ المورد والسواق إن الطلب اتلغى.'}
        </p>
        <div className="field mb-0">
          <label htmlFor="cancel-reason">السبب (اختياري، بيوصل للمورد)</label>
          <input id="cancel-reason" className="input" maxLength={300} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
        </div>
      </ConfirmDialog>

      {isContractor && order.canCancelForTransport ? (
        <div className="alert alert-warning mb-4 transport-raised" data-testid="transport-raised">
          <span>
            المورد حدد النقل للطلبية دي <strong>{order.transport.amount ? <Money value={order.transport.amount} /> : 'مجاني'}</strong>
            {order.transport.quoted && order.transport.estimate !== null ? (
              <>
                ، وكان ظاهر لك قبل الطلب حوالي <Money value={order.transport.estimate} />
              </>
            ) : null}
            . لو مش مناسبك تقدر تلغي الطلب قبل ما البضاعة تتسلم، أو تتفق معاه من الرسايل.
          </span>
          <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setCancelOpen(true)} data-testid="cancel-for-transport">
            الغي الطلب
          </button>
        </div>
      ) : null}

      {/* Supplier actions on a pending order */}
      {isSupplier && order.status === 'pending' ? (
        <div className="card mb-4">
          <h2>الطلب مستني ردّك</h2>
          <p className="muted">أكّد الطلب وحدد ميعاد التسليم وسعر النقل، أو ارفضه لو مش متاح.</p>
          <div className="btn-group">
            <button type="button" className="btn btn-success" onClick={() => setModal('confirm')} data-testid="supplier-confirm">
              <Icon name="check" size={18} /> أكّد وحدد الميعاد والنقل
            </button>
            <button type="button" className="btn btn-danger-outline" onClick={() => setModal('reject')}>
              ارفض الطلب
            </button>
          </div>
        </div>
      ) : null}

      {/* Supplier/admin: the delivery PIN to hand to the driver */}
      {(isSupplier || user.role === 'admin') && order.status === 'confirmed' && order.deliveryPin ? (
        <div className="card mb-4 pin-card" data-testid="delivery-pin-card">
          <div>
            <h2>كود التسليم</h2>
            <p className="muted">
              {isSupplier
                ? 'ادي الكود ده للسواق. المقاول هيكتبه وقت الاستلام، ومن غيره الاستلام مش هيتأكد.'
                : 'الكود ده مع المورد والسواق بس.'}
            </p>
            {order.deliveryPinLocked ? (
              <div className="alert alert-warning mt-2">
                <Icon name="alert" size={18} />
                <span>الكود اتقفل بعد ٥ محاولات غلط. طلّع كود جديد وابعته للسواق.</span>
              </div>
            ) : null}
          </div>
          <div className="pin-side">
            <span className={`pin-code ${order.deliveryPinLocked ? 'locked' : ''}`} dir="ltr" data-testid="delivery-pin-value">
              {order.deliveryPin}
            </span>
            {isSupplier ? (
              <button type="button" className="btn btn-outline btn-sm" onClick={newPin} disabled={pinBusy}>
                <Icon name="refresh" size={16} /> طلّع كود جديد
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <DriverPanel order={order} role={user.role} onChanged={reload} />

      {/* Contractor: on-site delivery confirmation */}
      {isContractor && order.status === 'confirmed' ? (
        <div className="card mb-4 action-panel">
          <h2>البضاعة وصلت؟</h2>
          <p className="muted">
            {['accepted', 'picked_up'].includes(order.dispatch?.state)
              ? `لما ${order.dispatch.driver?.name || 'السواق'} يوصل الموقع، أكّد الاستلام من هنا وهو موجود: كود التسليم اللي معاه، الكمية اللي وصلت، وتوقيعه.`
              : 'لما السواق يوصل الموقع، أكّد الاستلام من هنا وهو موجود: كود التسليم اللي معاه، اسمه، الكمية اللي وصلت، وتوقيعه.'}
          </p>
          {wrongDay ? (
            <div className="alert alert-warning" data-testid="wrong-day">
              <Icon name="calendar" size={18} />
              <div>
                <p className="mb-2">
                  ميعاد التسليم <strong>{formatDateLong(order.expectedDelivery)}</strong>، والاستلام بيتأكد في نفس يوم الميعاد بس. لو البضاعة وصلت النهارده، المورد لازم يعدّل الميعاد الأول.
                </p>
                <button type="button" className="btn btn-outline btn-sm" onClick={askReschedule} disabled={asking}>
                  {asking ? <Spinner small /> : <Icon name="send" size={16} />} اطلب من المورد يعدّل الميعاد للنهارده
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn-cta btn-lg" onClick={() => setModal('deliver')} data-testid="open-delivery">
              <Icon name="pen" size={18} /> أكّد الاستلام دلوقتي
            </button>
          )}
        </div>
      ) : null}

      <div className="grid sidebar">
        <div className="stack">
          {/* Payment details become visible to the contractor only after confirmation */}
          {isContractor ? (
            order.supplierDetailsVisible ? (
              <div className="payment-box" data-testid="supplier-payment">
                <h3>بيانات الدفع والتواصل مع المورد</h3>
                <dl className="kv two">
                  <div>
                    <dt>المورد</dt>
                    <dd>{supplier.company || supplier.name}</dd>
                  </div>
                  <div>
                    <dt>الموبايل</dt>
                    <dd>
                      <a href={`tel:${supplier.phone}`} className="ltr">
                        {supplier.phone}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt>رقم الدفع (فودافون كاش / إنستاباي)</dt>
                    <dd className="ltr" data-testid="supplier-payment-number">
                      {supplier.paymentNumber || '—'}
                    </dd>
                  </div>
                  {supplier.accountNumber ? (
                    <div>
                      <dt>رقم الحساب البنكي</dt>
                      <dd className="ltr">{supplier.accountNumber}</dd>
                    </div>
                  ) : null}
                  {order.expectedDelivery ? (
                    <div>
                      <dt>التسليم المتوقع</dt>
                      <dd>{formatDateLong(order.expectedDelivery)}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            ) : order.status === 'pending' ? (
              <div className="alert alert-info">بيانات الدفع ورقم المورد هيظهروا هنا أول ما المورد يأكد الطلب.</div>
            ) : null
          ) : null}

          <div className="card">
            <h2>تفاصيل الطلب</h2>
            {multi ? (
              <div className="scroll mb-3">
                <table className="lines-table" data-testid="order-lines">
                  <thead>
                    <tr>
                      <th>المنتج</th>
                      <th className="num">سعر الوحدة</th>
                      <th className="num">المطلوب</th>
                      <th className="num">المستلم</th>
                      <th className="num">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((l) => (
                      <tr key={l.id} className={l.shortageQuantity > 0 ? 'short' : ''}>
                        <td>
                          <strong>{l.itemName}</strong>
                          <div className="xsmall muted">
                            فئة {l.classType}
                            {l.material ? `، ${l.material}` : ''}{l.brand ? `، ماركة ${l.brand}` : ''}
                          </div>
                        </td>
                        <td className="num">
                          <Money value={l.unitPrice} /> / {l.unit}
                        </td>
                        <td className="num">
                          {formatQty(l.quantity)} {l.unit}
                        </td>
                        <td className="num">{l.deliveredQuantity !== null ? `${formatQty(l.deliveredQuantity)} ${l.unit}` : '—'}</td>
                        <td className="num"><Money value={l.finalLine !== null ? l.finalLine : l.lineTotal} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <dl className="kv two">
              {multi ? null : (
              <>
              <div>
                <dt>المنتج</dt>
                <dd>{order.itemName}</dd>
              </div>
              <div>
                <dt>الخامة / المواصفات</dt>
                <dd>{order.material || '—'}</dd>
              </div>
              <div>
                <dt>سعر الوحدة (وقت الطلب)</dt>
                <dd>
                  <Money value={order.unitPrice} /> / {order.unit}
                </dd>
              </div>
              <div>
                <dt>الكمية المطلوبة</dt>
                <dd>
                  {formatQty(order.quantity)} {order.unit}
                </dd>
              </div>
              <div>
                <dt>الكمية المستلمة</dt>
                <dd className={order.hasShortage ? 'text-danger' : ''}>
                  {order.deliveredQuantity !== null ? `${formatQty(order.deliveredQuantity)} ${order.unit}` : '—'}
                </dd>
              </div>
              </>
              )}
              <div>
                <dt>الإجمالي الأصلي</dt>
                <dd className={order.status === 'completed' && order.hasShortage ? 'money-strike' : ''}><Money value={order.originalTotal} /></dd>
              </div>
              <div>
                <dt>الفاتورة النهائية</dt>
                <dd data-testid="final-invoice">
                  {order.finalInvoice !== null ? <span className="money-final"><Money value={order.finalInvoice} /></span> : 'بتتحسب بعد الاستلام'}
                </dd>
              </div>
              <div>
                <dt>النقل (منفصل عن الفاتورة)</dt>
                <dd data-testid="order-transport">
                  {order.transport && order.transport.amount !== null ? (
                    <>
                      {order.transport.amount ? <Money value={order.transport.amount} /> : 'مجاني'}
                      <div className="muted small">حدده المورد وهو بيأكد الطلب</div>
                    </>
                  ) : order.transport ? (
                    <>
                      <span className="muted small">تقدير قبل التأكيد: </span>
                      {!order.transport.fee && !order.transport.perKm ? (
                        'مجاني'
                      ) : order.transport.estimate !== null ? (
                        <>
                          حوالي <Money value={order.transport.estimate} />
                          {order.transport.perKm && order.transport.distanceKm !== null ? (
                            <span className="muted small"> ({formatQty(order.transport.distanceKm)} كم)</span>
                          ) : null}
                        </>
                      ) : (
                        <Money value={order.transport.fee} />
                      )}
                      {order.transport.days !== null ? <div className="muted small">بيوصل عادةً {leadTimeText(order.transport.days)} من التأكيد</div> : null}
                    </>
                  ) : (
                    <span className="muted">المورد بيحدده وهو بيأكد الطلب</span>
                  )}
                </dd>
              </div>
              {order.note ? (
                <div>
                  <dt>ملاحظة المقاول</dt>
                  <dd>{order.note}</dd>
                </div>
              ) : null}
              <div>
                <dt>عنوان التسليم</dt>
                <dd>{order.deliveryAddress || '—'}</dd>
              </div>
              {order.deliveryLocation ? (
                <div>
                  <dt>مكان التسليم</dt>
                  <dd>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${order.deliveryLocation.lat}&mlon=${order.deliveryLocation.lng}#map=17/${order.deliveryLocation.lat}/${order.deliveryLocation.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      افتح على الخريطة <Icon name="external" size={14} />
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>

            {order.hasShortage ? (
              <div className="alert alert-warning mt-3" data-testid="shortage-note">
                <Icon name="alert" size={18} />
                {multi ? (
                  <span>
                    <strong>اتسلم بعجز:</strong>{' '}
                    {order.items
                      .filter((l) => l.shortageQuantity > 0)
                      .map((l) => `${l.itemName} (عجز ${formatQty(l.shortageQuantity)} ${l.unit})`)
                      .join('، ')}
                    . قيمة العجز <Money value={order.shortageAmount} />، والفاتورة اتعدّلت من <Money value={order.originalTotal} /> إلى <Money value={order.finalInvoice} />.
                  </span>
                ) : (
                <span><strong>اتسلم بعجز:</strong> المطلوب {formatQty(order.quantity)} والمستلم {formatQty(order.deliveredQuantity)} {order.unit} (عجز{' '}
                {formatQty(order.shortageQuantity)} {order.unit} بقيمة <Money value={order.shortageAmount} />). الفاتورة اتعدّلت من{' '}
                <Money value={order.originalTotal} /> إلى <Money value={order.finalInvoice} />.</span>
                )}
              </div>
            ) : null}
          </div>

          {order.status === 'completed' ? (
            <div className="card">
              <h2>إثبات الاستلام</h2>
              <dl className="kv two mb-4">
                <div>
                  <dt>اسم السواق</dt>
                  <dd data-testid="driver-name">{order.driverName}</dd>
                </div>
                <div>
                  <dt>وقت الاستلام</dt>
                  <dd>{formatDateTime(order.deliveredAt)}</dd>
                </div>
                {check ? (
                  <div>
                    <dt>كود التسليم</dt>
                    <dd>{check.pinVerified ? 'اتأكد من الكود' : '—'}</dd>
                  </div>
                ) : null}
                {check ? (
                  <div>
                    <dt>مكان التأكيد</dt>
                    <dd className={check.farFromSite ? 'text-danger' : ''} data-testid="delivery-place">
                      {check.locationMissing
                        ? 'مكانش متاح وقت التأكيد'
                        : check.distanceKm !== null
                          ? `${check.farFromSite ? 'بعيد عن الموقع: ' : ''}على بعد ${formatQty(check.distanceKm)} كم من عنوان التسليم`
                          : 'اتسجّل'}
                      {check.location ? (
                        <>
                          {' '}
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${check.location.lat}&mlon=${check.location.lng}#map=17/${check.location.lat}/${check.location.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            الخريطة <Icon name="external" size={14} />
                          </a>
                        </>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {order.deliveryNote ? (
                  <div>
                    <dt>ملاحظة الاستلام</dt>
                    <dd>{order.deliveryNote}</dd>
                  </div>
                ) : null}
              </dl>
              {user.role === 'admin' && check?.userAgent ? (
                <p className="xsmall muted mb-3 ltr-anywhere">الجهاز: {check.userAgent}{check.ip ? ` · IP ${check.ip}` : ''}</p>
              ) : null}
              <div className="evidence-grid">
                <div>
                  <h3 className="small">توقيع السواق</h3>
                  <SecureImage id={order.driverSignatureId} alt="توقيع السواق" />
                </div>
                <div>
                  <h3 className="small">صورة البضاعة</h3>
                  {order.driverPhotoId ? (
                    <SecureImage id={order.driverPhotoId} alt="صورة البضاعة عند الاستلام" />
                  ) : (
                    <div className="empty-state" style={{ padding: 16 }}>
                      مفيش صورة اتصورت وقت الاستلام.
                    </div>
                  )}
                </div>
              </div>
              {order.sealed ? (
                <div className="seal-row">
                  <span className="small muted">
                    <Icon name="shield" size={16} /> بيانات الاستلام دي متختومة ببصمة رقمية، وأي تعديل بعد التوقيع بيبان.
                  </span>
                  {user.role === 'admin' ? (
                    <div className="seal-check">
                      <button type="button" className="btn btn-outline btn-sm" onClick={checkSeal} disabled={seal.busy} data-testid="verify-seal">
                        {seal.busy ? <Spinner small /> : <Icon name="shield" size={16} />} اتأكد إن البيانات متعدلتش
                      </button>
                      {seal.result ? (
                        seal.result.valid ? (
                          <span className="seal-ok" data-testid="seal-result">البيانات زي ما اتسجلت وقت التوقيع.</span>
                        ) : (
                          <span className="seal-bad" data-testid="seal-result">تحذير: بيانات الاستلام أو الصور اتعدلت بعد التوقيع.</span>
                        )
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          <OrderChat
            orderId={order.id}
            counterpartLabel={
              isContractor ? supplier.company || supplier.name : isSupplier ? contractor.company || contractor.name : 'المقاول والمورد'
            }
          />
        </div>

        <div className="stack">
          <div className="card">
            <h2>مراحل الطلب</h2>
            <OrderTimeline order={order} />
          </div>

          <div className="card">
            <h2>الأطراف</h2>
            <dl className="kv">
              <div>
                <dt>المقاول</dt>
                <dd>{contractor.company || contractor.name || '—'}</dd>
              </div>
              {contractor.phone && !isContractor ? (
                <div>
                  <dt>موبايل المقاول</dt>
                  <dd>
                    <a href={`tel:${contractor.phone}`} className="ltr">
                      {contractor.phone}
                    </a>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>المورد</dt>
                <dd>{supplier.company || supplier.name || '—'}</dd>
              </div>
              {supplier.phone && !isSupplier ? (
                <div>
                  <dt>موبايل المورد</dt>
                  <dd>
                    <a href={`tel:${supplier.phone}`} className="ltr">
                      {supplier.phone}
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        </div>
      </div>

      {modal === 'confirm' ? <ConfirmOrderModal order={order} open onClose={() => setModal(null)} onDone={handleUpdated} /> : null}
      {modal === 'reject' ? <RejectOrderModal order={order} open onClose={() => setModal(null)} onDone={handleUpdated} /> : null}
      {modal === 'reschedule' ? <RescheduleModal order={order} open onClose={() => setModal(null)} onDone={handleUpdated} /> : null}
      {modal === 'deliver' ? <DeliveryConfirmModal order={order} open onClose={() => setModal(null)} onDone={handleUpdated} /> : null}
    </div>
  );
}
