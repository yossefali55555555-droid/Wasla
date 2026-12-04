import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState, OrderStatus, BackLink } from '../../components/common/Feedback.jsx';
import OrderTimeline from '../../components/orders/OrderTimeline.jsx';
import DeliveryConfirmModal from '../../components/orders/DeliveryConfirmModal.jsx';
import { ConfirmOrderModal, RejectOrderModal } from '../../components/orders/SupplierDecisionModals.jsx';
import SecureImage from '../../components/common/SecureImage.jsx';
import { formatMoney, formatQty, formatDateLong, formatDateTime } from '../../utils/format.js';
import Icon from '../../components/common/Icon.jsx';

function backPathFor(role) {
  if (role === 'admin') return '/admin/orders';
  if (role === 'supplier') return '/supplier/orders';
  return '/contractor/orders';
}

export default function OrderDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: order, error, loading, reload, setData } = useAsync(() => orderService.get(id), [id]);
  const [modal, setModal] = useState(null);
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
  const supplier = order.supplier || {};
  const contractor = order.contractor || {};

  const handleUpdated = (updated) => {
    setData(updated);
    setModal(null);
  };

  return (
    <div className="container">
      <BackLink to={backPathFor(user.role)}>رجوع للطلبات</BackLink>

      <div className="page-header mt-2">
        <div>
          <h1>{order.itemName}</h1>
          <p>
            طلب رقم {order.id.slice(-6)}، {order.categoryName}، فئة {order.classType}
          </p>
        </div>
        <OrderStatus status={order.status} />
      </div>

      {/* Supplier actions on a pending order */}
      {isSupplier && order.status === 'pending' ? (
        <div className="card mb-4">
          <h2>الطلب مستني ردّك</h2>
          <p className="muted">أكّد الطلب وحدد ميعاد التسليم، أو ارفضه لو مش متاح.</p>
          <div className="btn-group">
            <button type="button" className="btn btn-success" onClick={() => setModal('confirm')} data-testid="supplier-confirm">
              <Icon name="check" size={18} /> أكّد وحدد الميعاد
            </button>
            <button type="button" className="btn btn-danger-outline" onClick={() => setModal('reject')}>
              ارفض الطلب
            </button>
          </div>
        </div>
      ) : null}

      {/* Contractor: on-site delivery confirmation */}
      {isContractor && order.status === 'confirmed' ? (
        <div className="card mb-4 action-panel">
          <h2>البضاعة وصلت؟</h2>
          <p className="muted">لما السواق يوصل الموقع، أكّد الاستلام من هنا وهو موجود: اسمه، الكمية اللي وصلت، وتوقيعه.</p>
          <button type="button" className="btn btn-cta btn-lg" onClick={() => setModal('deliver')} data-testid="open-delivery">
            <Icon name="pen" size={18} /> أكّد الاستلام دلوقتي
          </button>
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
            <dl className="kv two">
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
                  {formatMoney(order.unitPrice)} / {order.unit}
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
              <div>
                <dt>الإجمالي الأصلي</dt>
                <dd className={order.status === 'completed' && order.hasShortage ? 'money-strike' : ''}>{formatMoney(order.originalTotal)}</dd>
              </div>
              <div>
                <dt>الفاتورة النهائية</dt>
                <dd data-testid="final-invoice">
                  {order.finalInvoice !== null ? <span className="money-final">{formatMoney(order.finalInvoice)}</span> : 'بتتحسب بعد الاستلام'}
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
                <span><strong>اتسلم بعجز:</strong> المطلوب {formatQty(order.quantity)} والمستلم {formatQty(order.deliveredQuantity)} {order.unit} (عجز{' '}
                {formatQty(order.shortageQuantity)} {order.unit} بقيمة {formatMoney(order.shortageAmount)}). الفاتورة اتعدّلت من{' '}
                {formatMoney(order.originalTotal)} إلى {formatMoney(order.finalInvoice)}.</span>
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
                {order.deliveryNote ? (
                  <div>
                    <dt>ملاحظة الاستلام</dt>
                    <dd>{order.deliveryNote}</dd>
                  </div>
                ) : null}
              </dl>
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
            </div>
          ) : null}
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
      {modal === 'deliver' ? <DeliveryConfirmModal order={order} open onClose={() => setModal(null)} onDone={handleUpdated} /> : null}
    </div>
  );
}
