import StockModal, { StockPill } from '../../components/offers/StockModal.jsx';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { catalogService, offerService } from '../../services/offers.js';
import { Loading, ErrorState, EmptyState, OfferStatus, Spinner, FieldError } from '../../components/common/Feedback.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import Modal from '../../components/common/Modal.jsx';
import Icon from '../../components/common/Icon.jsx';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import OfferImport from '../../components/supplier/OfferImport.jsx';

const OFFER_FILTERS = [
  { value: '', label: 'الكل', test: () => true },
  { value: 'approved', label: 'شغالة', test: (o) => o.status === 'approved' && o.active },
  { value: 'pending', label: 'مستنية الموافقة', test: (o) => o.status === 'pending' || Boolean(o.pendingPrice) },
  { value: 'paused', label: 'موقوفة', test: (o) => o.status === 'approved' && !o.active },
  { value: 'rejected', label: 'مرفوضة', test: (o) => o.status === 'rejected' }
];
import { formatDateTime } from '../../utils/format.js';
import Money from '../../components/common/Money.jsx';

const EMPTY_FORM = { categoryId: '', masterItemId: '', classType: '', material: '', price: '', description: '', brand: '', warehouseId: '', stock: '', unitConfirmed: false };

/**
 * Supplier offer creation + management.
 * The product can ONLY be chosen from the admin's master catalog
 * (category → dependent item dropdown). The unit is filled automatically.
 */
export default function SupplierOffers() {
  useDocumentTitle('عروضي');
  const { user } = useAuth();
  const toast = useToast();
  const categories = useAsync(() => catalogService.categories(), []);
  const offers = useAsync(() => offerService.mine(), []);
  const [searchParams] = useSearchParams();
  const [offerFilter, setOfferFilter] = useUrlParam('status', '', ['approved', 'pending', 'rejected', 'paused']);
  // Opened from the dashboard (?status=…): go straight to the list.
  useEffect(() => {
    if (offerFilter && offers.data) document.getElementById('my-offers')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [Boolean(offers.data)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from the warehouses page with a product: go straight to the form.
  useEffect(() => {
    if (searchParams.get('item')) document.querySelector('[data-testid="offer-form"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Links from the assistant (?category=&item=) preselect the product.
  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    categoryId: searchParams.get('category') || '',
    masterItemId: searchParams.get('item') || '',
    warehouseId: searchParams.get('warehouse') || ''
  }));
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [priceFor, setPriceFor] = useState(null);
  const [stockFor, setStockFor] = useState(null);

  // Dependent dropdown: load master items whenever the category changes.
  useEffect(() => {
    if (!form.categoryId) {
      setItems([]);
      return undefined;
    }
    let cancelled = false;
    setItemsLoading(true);
    catalogService
      .items(form.categoryId)
      .then((rows) => {
        if (!cancelled) setItems(rows);
      })
      .catch((error) => {
        if (!cancelled) toast.error(error.message);
      })
      .finally(() => {
        if (!cancelled) setItemsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [form.categoryId, toast]);

  const selectedItem = useMemo(() => items.find((item) => item.id === form.masterItemId) || null, [items, form.masterItemId]);
  const unit = selectedItem ? selectedItem.defaultUnit : '';

  const set = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'categoryId') {
        next.masterItemId = '';
        next.unitConfirmed = false;
      }
      if (key === 'masterItemId') next.unitConfirmed = false;
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!form.categoryId) next.categoryId = 'اختار القسم.';
    if (!form.masterItemId) next.masterItemId = 'اختار المنتج من الكتالوج.';
    if (!form.classType) next.classType = 'اختار الفئة.';
    if (form.material.trim().length < 2) next.material = 'اكتب الخامة / المواصفات.';
    const price = Number(form.price);
    if (!(price > 0)) next.price = 'السعر لازم يكون رقم أكبر من صفر.';
    const stock = Number(form.stock);
    if (form.stock === '' || !(stock >= 0)) next.stock = 'اكتب الرصيد اللي عندك في المخزن.';
    if (!form.unitConfirmed) next.unitConfirmed = 'أكّد وحدة القياس.';
    setErrors(next);
    if (Object.keys(next).length) {
      toast.error(Object.values(next)[0]);
      return;
    }

    setBusy(true);
    try {
      const created = await offerService.create({
        categoryId: form.categoryId,
        masterItemId: form.masterItemId,
        classType: form.classType,
        material: form.material.trim(),
        price,
        unitConfirmed: true,
        description: form.description.trim(),
        brand: form.brand.trim(),
        warehouseId: form.warehouseId || warehouses[0]?.id,
        stock
      });
      offers.setData((list) => [created, ...(list || [])]);
      setForm((prev) => ({ ...EMPTY_FORM, categoryId: prev.categoryId }));
      toast.success('العرض اتبعت للإدارة للمراجعة. هيظهر للمقاولين أول ما يتوافق عليه.');
    } catch (err) {
      setErrors(err.fields || {});
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (offer) => {
    try {
      await offerService.setActive(offer.id, !offer.active);
      offers.setData((list) => list.map((o) => (o.id === offer.id ? { ...o, active: !offer.active } : o)));
      toast.success(offer.active ? 'العرض اتوقف مؤقتًا.' : 'العرض رجع يشتغل.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const confirmDelete = async () => {
    try {
      await offerService.remove(toDelete.id);
      offers.setData((list) => list.filter((o) => o.id !== toDelete.id));
      setToDelete(null);
      toast.success('العرض اتمسح.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const cancelPriceChange = async (offer) => {
    try {
      await offerService.cancelPrice(offer.id);
      offers.setData((list) => list.map((o) => (o.id === offer.id ? { ...o, pendingPrice: null } : o)));
      toast.success('اتلغى طلب تغيير السعر.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const warehouses = user.warehouses || [];
  const noLocation = warehouses.length === 0;
  const filterDef = OFFER_FILTERS.find((f) => f.value === offerFilter) || OFFER_FILTERS[0];
  const shownOffers = (offers.data || []).filter(filterDef.test);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>عروضي</h1>
          <p>اختار المنتج من الكتالوج وحط سعرك. كل عرض بيتراجع من الإدارة قبل ما يظهر.</p>
        </div>
      </div>

      {!user.delivery ? (
        <div className="alert alert-warning" data-testid="delivery-nudge">
          <span>
            حدد <strong>ميعاد التسليم</strong> بتاعك من البروفايل. المقاول بيشوفه جنب كل عرض قبل ما يطلب.{' '}
            <Link to="/profile#delivery">حددهم دلوقتي</Link>
          </span>
        </div>
      ) : null}
      <OfferImport disabled={noLocation} warehouses={warehouses} onDone={offers.reload} />

      <div className="grid sidebar">
        <section className="card" aria-labelledby="new-offer-title">
          <h2 id="new-offer-title">عرض جديد</h2>
          {noLocation ? (
            <div className="alert alert-warning mb-3">
              <span>
                لازم تضيف مخزن واحد على الأقل الأول. <Link to="/supplier/warehouses">ضيف مخزن</Link>
              </span>
            </div>
          ) : null}
          {categories.loading && !categories.data ? <Loading /> : null}
          {categories.error ? <ErrorState error={categories.error} onRetry={categories.reload} /> : null}
          {categories.data ? (
            <form className="form" onSubmit={submit} noValidate data-testid="offer-form">
              <div className="form-grid two">
                <div className="field">
                  <label htmlFor="offer-category">
                    1. القسم<span className="required">*</span>
                  </label>
                  <select
                    id="offer-category"
                    className={`select ${errors.categoryId ? 'invalid' : ''}`}
                    value={form.categoryId}
                    onChange={set('categoryId')}
                  >
                    <option value="">— اختار القسم —</option>
                    {categories.data.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  <FieldError message={errors.categoryId} />
                </div>

                <div className="field">
                  <label htmlFor="offer-item">
                    2. المنتج<span className="required">*</span>
                  </label>
                  <select
                    id="offer-item"
                    className={`select ${errors.masterItemId ? 'invalid' : ''}`}
                    value={form.masterItemId}
                    onChange={set('masterItemId')}
                    disabled={!form.categoryId || itemsLoading}
                  >
                    <option value="">{!form.categoryId ? 'اختار القسم الأول' : itemsLoading ? 'بنحمّل…' : '— اختار المنتج —'}</option>
                    {items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  {form.categoryId && !itemsLoading && items.length === 0 ? (
                    <span className="field-hint">مفيش منتجات في القسم ده لسه.</span>
                  ) : null}
                  <FieldError message={errors.masterItemId} />
                </div>

                <div className="field">
                  <label htmlFor="offer-unit">3. وحدة القياس (من الكتالوج)</label>
                  <input id="offer-unit" className="input" value={unit} readOnly placeholder="بتتملى تلقائي" data-testid="offer-unit" />
                </div>

                <div className="field">
                  <span className="label">
                    4. الفئة<span className="required">*</span>
                  </span>
                  <div className="segmented" role="radiogroup" aria-label="الفئة">
                    {['A', 'B', 'C'].map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        role="radio"
                        aria-checked={form.classType === cls}
                        className={form.classType === cls ? 'active' : ''}
                        onClick={() => setForm((prev) => ({ ...prev, classType: cls }))}
                        data-testid={`class-${cls}`}
                      >
                        {cls}
                      </button>
                    ))}
                  </div>
                  <span className="field-hint">A أعلى جودة، C اقتصادي.</span>
                  <FieldError message={errors.classType} />
                </div>

                <div className="field span-2">
                  <label htmlFor="offer-material">
                    5. الخامة / المواصفات<span className="required">*</span>
                  </label>
                  <input
                    id="offer-material"
                    className={`input ${errors.material ? 'invalid' : ''}`}
                    value={form.material}
                    onChange={set('material')}
                    maxLength={200}
                    placeholder="مثلًا: نحاس إيطالي، ضمان 5 سنين"
                  />
                  <FieldError message={errors.material} />
                </div>

                {warehouses.length > 1 ? (
                  <div className="field span-2">
                    <label htmlFor="offer-warehouse">
                      المخزن<span className="required">*</span>
                    </label>
                    <select id="offer-warehouse" className="select" value={form.warehouseId || warehouses[0].id} onChange={set('warehouseId')}>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                    <span className="field-hint">المسافة والنقل بيتحسبوا من المخزن ده.</span>
                  </div>
                ) : null}

                <div className="field span-2">
                  <label htmlFor="offer-brand">الماركة (اختياري)</label>
                  <input id="offer-brand" className="input" value={form.brand} onChange={set('brand')} maxLength={60} placeholder="مثلًا: عز، بشاي، السويدي" />
                  <span className="field-hint">المقاول بيدوّر بالماركة. اكتبها زي ما الناس بتقولها.</span>
                </div>

                <div className="field">
                  <label htmlFor="offer-price">
                    6. السعر (ج.م) {unit ? `لكل ${unit}` : ''}
                    <span className="required">*</span>
                  </label>
                  <input
                    id="offer-price"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    className={`input ${errors.price ? 'invalid' : ''}`}
                    value={form.price}
                    onChange={set('price')}
                  />
                  <FieldError message={errors.price} />
                </div>

                <div className="field">
                  <label htmlFor="offer-stock">
                    الرصيد في المخزن {unit ? `(${unit})` : ''}
                    <span className="required">*</span>
                  </label>
                  <input
                    id="offer-stock"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    className={`input ${errors.stock ? 'invalid' : ''}`}
                    value={form.stock}
                    onChange={set('stock')}
                    data-testid="offer-stock-input"
                  />
                  <FieldError message={errors.stock} />
                  <span className="field-hint">المقاول مش هيقدر يطلب أكتر من المتاح، والرصيد بيقل لوحده لما الطلب يتسلم.</span>
                </div>

                <div className="field">
                  <span className="label">7. تأكيد الوحدة</span>
                  <label className="checkbox">
                    <input type="checkbox" checked={form.unitConfirmed} onChange={set('unitConfirmed')} disabled={!unit} data-testid="unit-confirm" />
                    <span>السعر ده لكل {unit || '…'}</span>
                  </label>
                  <FieldError message={errors.unitConfirmed} />
                </div>

                <div className="field span-2">
                  <label htmlFor="offer-description">8. وصف (اختياري)</label>
                  <textarea id="offer-description" className="textarea" value={form.description} onChange={set('description')} maxLength={1000} />
                </div>
              </div>

              <button type="submit" className="btn btn-cta btn-lg" disabled={busy || noLocation} data-testid="offer-submit">
                {busy ? <Spinner small /> : null} ابعت العرض للمراجعة
              </button>
            </form>
          ) : null}
        </section>

        <aside className="card card-muted">
          <h3>إزاي العروض بتشتغل؟</h3>
          <ol className="small">
            <li>بتختار المنتج من الكتالوج الموحّد (مش بتكتب اسمه).</li>
            <li>الإدارة بتراجع العرض.</li>
            <li>أول ما يتوافق عليه، بيظهر للمقاولين وبيوصلك إشعار.</li>
            <li>تقدر توقّف العرض مؤقتًا أو تمسحه في أي وقت.</li>
          </ol>
          <p className="small muted mb-0">مش لاقي منتجك؟ اطلب من الإدارة تضيفه للكتالوج.</p>
        </aside>
      </div>

      <section className="section" id="my-offers">
        <div className="section-title">
          <h2>كل عروضي</h2>
          <Link to="/supplier/prices" className="btn btn-outline btn-sm">
            حدّث كل الأسعار مرة واحدة
          </Link>
          {offers.data ? <span className="muted small">{offers.data.length} عرض</span> : null}
        </div>
        {offers.loading && !offers.data ? <Loading /> : null}
        {offers.error ? <ErrorState error={offers.error} onRetry={offers.reload} /> : null}
        {offers.data && offers.data.length === 0 ? (
          <EmptyState icon="tag" title="لسه مضفتش عروض">
            ضيف أول عرض من الفورم اللي فوق، وهيظهر للمقاولين بعد موافقة الإدارة.
          </EmptyState>
        ) : null}
        {offers.data && offers.data.length > 0 ? (
          <div className="tabs mb-3" role="tablist" aria-label="فلتر العروض">
            {OFFER_FILTERS.map((f) => (
              <button
                key={f.value || 'all'}
                type="button"
                role="tab"
                aria-selected={offerFilter === f.value}
                className={offerFilter === f.value ? 'active' : ''}
                onClick={() => setOfferFilter(f.value)}
              >
                {f.label} ({offers.data.filter(f.test).length.toLocaleString('ar-EG')})
              </button>
            ))}
          </div>
        ) : null}
        {offers.data && offers.data.length > 0 && shownOffers.length === 0 ? (
          <EmptyState icon="tag" title="مفيش عروض هنا">
            مفيش عروض بالحالة دي.
          </EmptyState>
        ) : null}
        {offers.data && shownOffers.length > 0 ? (
          <div className="table-wrap" id="offers-table">
            <table className="table" data-testid="my-offers-table">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>القسم</th>
                  <th>الفئة</th>
                  <th>الخامة</th>
                  <th>السعر</th>
                  <th>الرصيد</th>
                  <th>الحالة</th>
                  <th>تاريخ الإضافة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {shownOffers.map((offer) => (
                  <tr key={offer.id}>
                    <td className="bold">{offer.itemName}</td>
                    <td>
                      {offer.categoryName}
                    </td>
                    <td>{offer.classType}</td>
                    <td>
                      {offer.material}
                      <BrandCell offer={offer} onSaved={(brand) => offers.setData((list) => list.map((o) => (o.id === offer.id ? { ...o, brand } : o)))} />
                      <WarehouseCell offer={offer} warehouses={warehouses} onSaved={(warehouse) => offers.setData((list) => list.map((o) => (o.id === offer.id ? { ...o, warehouse } : o)))} />
                    </td>
                    <td className="nowrap">
                      <Money value={offer.price} /> / {offer.unit}
                      {offer.pendingPrice ? (
                        <div className="price-pending" data-testid="price-pending">
                          <Icon name="clock" size={14} /> <Money value={offer.pendingPrice.price} /> مستني موافقة الإدارة{' '}
                          <button type="button" className="link-btn" onClick={() => cancelPriceChange(offer)}>
                            إلغاء
                          </button>
                        </div>
                      ) : null}
                    </td>
                    <td className="nowrap">
                      <StockPill offer={offer} />
                      {offer.status !== 'rejected' ? (
                        <div>
                          <button type="button" className="link-btn small" onClick={() => setStockFor(offer)} data-testid="edit-stock">
                            {offer.stock === null ? 'اكتب الرصيد' : 'عدّل الرصيد'}
                          </button>
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <OfferStatus status={offer.status} active={offer.active} />
                    </td>
                    <td className="nowrap">{formatDateTime(offer.createdAt)}</td>
                    <td>
                      <div className="btn-group" style={{ flexWrap: 'nowrap' }}>
                        {offer.status !== 'rejected' ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPriceFor(offer)} data-testid="edit-price">
                            عدّل السعر
                          </button>
                        ) : null}
                        {offer.status !== 'rejected' ? (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => toggleActive(offer)}>
                            {offer.active ? 'وقّف' : 'شغّل'}
                          </button>
                        ) : null}
                        <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setToDelete(offer)}>
                          امسح
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {stockFor ? (
        <StockModal
          offer={stockFor}
          onClose={() => setStockFor(null)}
          onSaved={(updated) => {
            offers.setData((list) => list.map((o) => (o.id === updated.id ? updated : o)));
            setStockFor(null);
          }}
        />
      ) : null}

      {priceFor ? (
        <PriceModal
          offer={priceFor}
          onClose={() => setPriceFor(null)}
          onSaved={(updated) => {
            offers.setData((list) => list.map((o) => (o.id === updated.id ? updated : o)));
            setPriceFor(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="تمسح العرض؟"
        danger
        confirmLabel="أيوه، امسحه"
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
      >
        {toDelete ? (
          <p className="mb-0">
            هتمسح عرض <strong>{toDelete.itemName}</strong> (فئة {toDelete.classType}) بسعر <Money value={toDelete.price} />. الطلبات القديمة مش هتتأثر لأنها محتفظة بالسعر وقت الطلب.
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

function PriceModal({ offer, onClose, onSaved }) {
  const toast = useToast();
  const [value, setValue] = useState(String(offer.pendingPrice?.price ?? offer.price));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = Number(String(value).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,،٬]/g, ''));
  const valid = Number.isFinite(next) && next > 0;
  const change = valid ? Math.round(((next - offer.price) / offer.price) * 1000) / 10 : 0;
  const needsApproval = offer.status === 'approved';

  const submit = async (event) => {
    event.preventDefault();
    if (!valid) {
      setError('اكتب سعر صحيح أكبر من صفر.');
      return;
    }
    setBusy(true);
    try {
      const updated = await offerService.changePrice(offer.id, next, note.trim());
      toast.success(
        !needsApproval
          ? 'السعر اتعدّل. العرض لسه مستني موافقة الإدارة.'
          : next === offer.price
            ? 'السعر زي ما هو.'
            : 'اتبعت السعر الجديد للإدارة. العرض شغال بالسعر الحالي لحد الموافقة.'
      );
      onSaved(updated);
    } catch (err) {
      setError(err.fields?.price || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={`سعر ${offer.itemName} (فئة ${offer.classType})`}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            رجوع
          </button>
          <button type="submit" form="price-form" className="btn btn-cta" disabled={busy || !valid} data-testid="price-submit">
            {busy ? <Spinner small /> : null} {needsApproval ? 'ابعت للموافقة' : 'احفظ السعر'}
          </button>
        </>
      }
    >
      <form id="price-form" className="form" onSubmit={submit} noValidate>
        <p className="mb-0">
          السعر الحالي: <strong><Money value={offer.price} /></strong> / {offer.unit}
        </p>
        <div className="field">
          <label htmlFor="new-price">السعر الجديد (جنيه / {offer.unit})</label>
          <input
            id="new-price"
            className={`input ltr ${error ? 'invalid' : ''}`}
            inputMode="decimal"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError('');
            }}
            autoFocus
            data-testid="new-price"
          />
          {valid && change !== 0 ? (
            <span className={`field-hint ${change > 0 ? 'text-danger' : 'text-success'}`}>
              {change > 0 ? 'زيادة' : 'تخفيض'} {Math.abs(change).toLocaleString('ar-EG')}٪ عن السعر الحالي
            </span>
          ) : null}
          <FieldError message={error} />
        </div>
        {needsApproval ? (
          <div className="field">
            <label htmlFor="price-note">سبب التغيير (اختياري)</label>
            <input id="price-note" className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلًا: زيادة سعر المصنع" />
          </div>
        ) : null}
        <div className="alert alert-info mb-0">
          <Icon name="info" size={18} />
          <span>
            {needsApproval
              ? 'السعر الجديد بيظهر للمقاولين بعد موافقة الإدارة. لحد كده العرض شغال بالسعر الحالي، والطلبات اللي اتعملت قبل كده سعرها متثبت.'
              : 'العرض لسه مستني موافقة الإدارة، فالسعر هيتعدّل على طول وهيتراجع مع العرض.'}
          </span>
        </div>
      </form>
    </Modal>
  );
}

/** The offer's brand, editable in place (a label: no admin review). */
function BrandCell({ offer, onSaved }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(offer.brand || '');
  const [busy, setBusy] = useState(false);
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const brand = await offerService.setBrand(offer.id, value.trim());
      onSaved(brand);
      setEditing(false);
      toast.success('اتحفظت الماركة.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };
  if (!editing) {
    return (
      <div className="small">
        {offer.brand ? <span className="brand-tag">{offer.brand}</span> : null}{' '}
        <button type="button" className="link-btn" onClick={() => setEditing(true)}>
          {offer.brand ? 'غيّر الماركة' : 'ضيف الماركة'}
        </button>
      </div>
    );
  }
  return (
    <form className="row mt-1" onSubmit={save} style={{ flexWrap: 'nowrap' }}>
      <input className="input input-sm" value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} aria-label={`ماركة ${offer.itemName}`} autoFocus />
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
        حفظ
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
        إلغاء
      </button>
    </form>
  );
}

/** Which warehouse the offer leaves from; changeable when there are several. */
function WarehouseCell({ offer, warehouses, onSaved }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!warehouses.length) return null;
  const current = offer.warehouse?.id || '';
  if (warehouses.length === 1) {
    return <div className="xsmall muted">من {offer.warehouse?.name || warehouses[0].name}</div>;
  }
  const change = async (event) => {
    const id = event.target.value;
    setBusy(true);
    try {
      onSaved(await offerService.setWarehouse(offer.id, id));
      toast.success('اتغيّر المخزن.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <select className="select input-sm mt-1" value={current} onChange={change} disabled={busy} aria-label={`مخزن ${offer.itemName}`}>
      {!current ? <option value="">اختار المخزن</option> : null}
      {warehouses.map((w) => (
        <option key={w.id} value={w.id}>
          من {w.name}
        </option>
      ))}
    </select>
  );
}
