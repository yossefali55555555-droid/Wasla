import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { catalogService, offerService } from '../../services/offers.js';
import { Loading, ErrorState, EmptyState, OfferStatus, Spinner, FieldError } from '../../components/common/Feedback.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import { formatMoney, formatDateTime } from '../../utils/format.js';

const EMPTY_FORM = { categoryId: '', masterItemId: '', classType: '', material: '', price: '', description: '', unitConfirmed: false };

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
  // Links from the assistant (?category=&item=) preselect the product.
  const [form, setForm] = useState(() => ({
    ...EMPTY_FORM,
    categoryId: searchParams.get('category') || '',
    masterItemId: searchParams.get('item') || ''
  }));
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);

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
        description: form.description.trim()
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

  const noLocation = !user.location;

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>عروضي</h1>
          <p>اختار المنتج من الكتالوج وحط سعرك. كل عرض بيتراجع من الإدارة قبل ما يظهر.</p>
        </div>
      </div>

      <div className="grid sidebar">
        <section className="card" aria-labelledby="new-offer-title">
          <h2 id="new-offer-title">عرض جديد</h2>
          {noLocation ? (
            <div className="alert alert-warning mb-3">
              لازم تحدد مكان نشاطك الأول. <Link to="/profile">روح لحسابي</Link>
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
                        {category.icon} {category.name}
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

      <section className="section">
        <div className="section-title">
          <h2>كل عروضي</h2>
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
          <div className="table-wrap">
            <table className="table" data-testid="my-offers-table">
              <thead>
                <tr>
                  <th>المنتج</th>
                  <th>القسم</th>
                  <th>الفئة</th>
                  <th>الخامة</th>
                  <th>السعر</th>
                  <th>الحالة</th>
                  <th>تاريخ الإضافة</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {offers.data.map((offer) => (
                  <tr key={offer.id}>
                    <td className="bold">{offer.itemName}</td>
                    <td>
                      {offer.categoryIcon} {offer.categoryName}
                    </td>
                    <td>{offer.classType}</td>
                    <td>{offer.material}</td>
                    <td className="nowrap">
                      {formatMoney(offer.price)} / {offer.unit}
                    </td>
                    <td>
                      <OfferStatus status={offer.status} active={offer.active} />
                    </td>
                    <td className="nowrap">{formatDateTime(offer.createdAt)}</td>
                    <td>
                      <div className="btn-group" style={{ flexWrap: 'nowrap' }}>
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
            هتمسح عرض <strong>{toDelete.itemName}</strong> (فئة {toDelete.classType}) بسعر {formatMoney(toDelete.price)}. الطلبات القديمة مش هتتأثر لأنها محتفظة بالسعر وقت الطلب.
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
