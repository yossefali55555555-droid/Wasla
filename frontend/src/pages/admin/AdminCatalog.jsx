import { useState } from 'react';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { adminService } from '../../services/admin.js';
import { Loading, ErrorState, EmptyState, Spinner, FieldError } from '../../components/common/Feedback.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import Modal from '../../components/common/Modal.jsx';
import Icon from '../../components/common/Icon.jsx';
import ProductThumb from '../../components/common/ProductThumb.jsx';
import TransportRates from '../../components/admin/TransportRates.jsx';
import { compressPhoto } from '../../utils/image.js';

export default function AdminCatalog() {
  useDocumentTitle('إدارة الكتالوج');
  const toast = useToast();
  const categories = useAsync(() => adminService.categories(), []);
  const [itemFilter, setItemFilter] = useState('');
  const items = useAsync(() => adminService.masterItems(itemFilter), [itemFilter]);

  const [catForm, setCatForm] = useState({ name: '', icon: '' });
  const [catErrors, setCatErrors] = useState({});
  const [catBusy, setCatBusy] = useState(false);

  const [itemForm, setItemForm] = useState({ categoryId: '', name: '', defaultUnit: '' });
  const [itemErrors, setItemErrors] = useState({});
  const [itemBusy, setItemBusy] = useState(false);

  const [deleteCategory, setDeleteCategory] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const [editItem, setEditItem] = useState(null); // { id, name, defaultUnit, original }
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [impact, setImpact] = useState(null);
  const [impactLoading, setImpactLoading] = useState(false);

  const addCategory = async (event) => {
    event.preventDefault();
    if (catForm.name.trim().length < 2) {
      setCatErrors({ name: 'اسم القسم لازم يكون حرفين على الأقل.' });
      return;
    }
    setCatBusy(true);
    setCatErrors({});
    try {
      const created = await adminService.createCategory({ name: catForm.name.trim(), icon: catForm.icon.trim() || '📦' });
      categories.setData((list) => [...(list || []), created].sort((a, b) => a.name.localeCompare(b.name, 'ar')));
      setCatForm({ name: '', icon: '' });
      toast.success(`القسم "${created.name}" اتضاف.`);
    } catch (err) {
      setCatErrors(err.fields || { name: err.message });
      toast.error(err.message);
    } finally {
      setCatBusy(false);
    }
  };

  const addItem = async (event) => {
    event.preventDefault();
    const next = {};
    if (!itemForm.categoryId) next.categoryId = 'اختار القسم.';
    if (itemForm.name.trim().length < 2) next.name = 'اسم المنتج لازم يكون حرفين على الأقل.';
    if (!itemForm.defaultUnit.trim()) next.defaultUnit = 'اكتب وحدة القياس.';
    setItemErrors(next);
    if (Object.keys(next).length) return;
    setItemBusy(true);
    try {
      const created = await adminService.createMasterItem({
        categoryId: itemForm.categoryId,
        name: itemForm.name.trim(),
        defaultUnit: itemForm.defaultUnit.trim()
      });
      await Promise.all([items.reload(), categories.reload()]);
      setItemForm((prev) => ({ ...prev, name: '', defaultUnit: '' }));
      toast.success(`المنتج "${created.name}" اتضاف للكتالوج.`);
    } catch (err) {
      setItemErrors(err.fields || { name: err.message });
      toast.error(err.message);
    } finally {
      setItemBusy(false);
    }
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    const { original } = editItem;
    const name = editItem.name.trim();
    const defaultUnit = editItem.defaultUnit.trim();
    if (name.length < 2) return setEditError('اسم المنتج لازم يكون حرفين على الأقل.');
    if (!defaultUnit) return setEditError('اكتب وحدة القياس.');
    const payload = {};
    if (name !== original.name) payload.name = name;
    if (defaultUnit !== original.defaultUnit) payload.defaultUnit = defaultUnit;
    const kgText = String(editItem.unitKg ?? '').trim();
    const kg = kgText === '' ? null : Number(kgText);
    if (kg !== null && !(kg >= 0)) return setEditError('الوزن لازم يكون رقم.');
    const tons = kg === null ? null : Math.round(kg) / 1000;
    if (tons !== (original.unitTons ?? null)) payload.unitTons = tons;
    if (!Object.keys(payload).length) return setEditItem(null);
    setEditBusy(true);
    setEditError('');
    try {
      const { item, updatedOffers } = await adminService.updateMasterItem(original.id, payload);
      items.setData((list) => (list || []).map((x) => (x.id === item.id ? item : x)));
      setEditItem(null);
      toast.success(updatedOffers ? `اتعدّل المنتج، و${updatedOffers.toLocaleString('ar-EG')} عرض بقوا بالوحدة الجديدة.` : 'اتعدّل المنتج.');
    } catch (err) {
      setEditError(err.message);
    } finally {
      setEditBusy(false);
    }
  };

  const askDeleteItem = async (item) => {
    setDeleteItem(item);
    setImpact(null);
    setImpactLoading(true);
    try {
      setImpact(await adminService.masterItemImpact(item.id));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setImpactLoading(false);
    }
  };

  const confirmDeleteItem = async () => {
    try {
      const result = await adminService.deleteMasterItem(deleteItem.id);
      setDeleteItem(null);
      await Promise.all([items.reload(), categories.reload()]);
      toast.success(`المنتج اتمسح ومعاه ${result.deletedOffers} عرض.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const confirmDeleteCategory = async () => {
    try {
      await adminService.deleteCategory(deleteCategory.id);
      setDeleteCategory(null);
      await categories.reload();
      toast.success('القسم اتمسح.');
    } catch (err) {
      setDeleteCategory(null);
      toast.error(err.message);
    }
  };

  return (
    <div className="stack">
      <div className="grid two">
        <section className="card" aria-labelledby="cat-title">
          <h2 id="cat-title">الأقسام</h2>
          <form className="form" onSubmit={addCategory} noValidate>
            <div className="form-grid two">
              <div className="field">
                <label htmlFor="cat-name">اسم القسم</label>
                <input
                  id="cat-name"
                  className={`input ${catErrors.name ? 'invalid' : ''}`}
                  value={catForm.name}
                  onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                  maxLength={80}
                />
                <FieldError message={catErrors.name} />
              </div>
              <div className="field">
                <label htmlFor="cat-icon">أيقونة (إيموجي)</label>
                <input
                  id="cat-icon"
                  className="input"
                  value={catForm.icon}
                  onChange={(e) => setCatForm((p) => ({ ...p, icon: e.target.value }))}
                  maxLength={8}
                  placeholder="📦"
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={catBusy}>
              {catBusy ? <Spinner small /> : <Icon name="plus" size={18} />} ضيف قسم
            </button>
          </form>

          <hr className="divider" />

          {categories.loading && !categories.data ? <Loading /> : null}
          {categories.error ? <ErrorState error={categories.error} onRetry={categories.reload} /> : null}
          {categories.data && categories.data.length === 0 ? <EmptyState icon="folder" title="مفيش أقسام لسه" /> : null}
          {categories.data && categories.data.length > 0 ? (
            <div className="table-wrap">
              <table className="table" >
                <thead>
                  <tr>
                    <th>القسم</th>
                    <th>عدد المنتجات</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {categories.data.map((category) => (
                    <tr key={category.id}>
                      <td className="bold">
                        {category.name}
                      </td>
                      <td>{category.itemCount}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          disabled={!category.canDelete}
                          title={category.canDelete ? 'امسح القسم' : 'امسح المنتجات اللي جواه الأول'}
                          onClick={() => setDeleteCategory(category)}
                        >
                          امسح
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <p className="xsmall muted mt-2 mb-0">القسم ينفع يتمسح بس لما يكون فاضي من المنتجات.</p>
        </section>

        <section className="card" aria-labelledby="item-title">
          <h2 id="item-title">إضافة منتج للكتالوج</h2>
          <form className="form" onSubmit={addItem} noValidate>
            <div className="field">
              <label htmlFor="item-category">القسم</label>
              <select
                id="item-category"
                className={`select ${itemErrors.categoryId ? 'invalid' : ''}`}
                value={itemForm.categoryId}
                onChange={(e) => setItemForm((p) => ({ ...p, categoryId: e.target.value }))}
              >
                <option value="">— اختار القسم —</option>
                {(categories.data || []).map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <FieldError message={itemErrors.categoryId} />
            </div>
            <div className="form-grid two">
              <div className="field">
                <label htmlFor="item-name">اسم المنتج</label>
                <input
                  id="item-name"
                  className={`input ${itemErrors.name ? 'invalid' : ''}`}
                  value={itemForm.name}
                  onChange={(e) => setItemForm((p) => ({ ...p, name: e.target.value }))}
                  maxLength={120}
                />
                <FieldError message={itemErrors.name} />
              </div>
              <div className="field">
                <label htmlFor="item-unit">وحدة القياس الافتراضية</label>
                <input
                  id="item-unit"
                  className={`input ${itemErrors.defaultUnit ? 'invalid' : ''}`}
                  value={itemForm.defaultUnit}
                  onChange={(e) => setItemForm((p) => ({ ...p, defaultUnit: e.target.value }))}
                  maxLength={30}
                  placeholder="قطعة / متر / طن…"
                  list="unit-suggestions"
                />
                <datalist id="unit-suggestions">
                  {['قطعة', 'متر', 'متر طولي', 'متر مربع', 'متر مكعب', 'طن', 'كيلو', 'لتر', 'كيس', 'لفة'].map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
                <FieldError message={itemErrors.defaultUnit} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={itemBusy}>
              {itemBusy ? <Spinner small /> : <Icon name="plus" size={18} />} ضيف المنتج
            </button>
          </form>
        </section>
      </div>

      <section className="card" aria-labelledby="items-title">
        <div className="section-title">
          <h2 id="items-title">الكتالوج الموحّد</h2>
          <select className="select" style={{ width: 'auto' }} value={itemFilter} onChange={(e) => setItemFilter(e.target.value)} aria-label="فلتر القسم">
            <option value="">كل الأقسام</option>
            {(categories.data || []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        {items.loading && !items.data ? <Loading /> : null}
        {items.error ? <ErrorState error={items.error} onRetry={items.reload} /> : null}
        {items.data && items.data.length === 0 ? <EmptyState icon="layers" title="مفيش منتجات في الكتالوج هنا" /> : null}
        {items.data && items.data.length > 0 ? (
          <div className="table-wrap">
            <table className="table" data-testid="catalog-table">
              <thead>
                <tr>
                  <th>الصورة</th>
                  <th>المنتج</th>
                  <th>القسم</th>
                  <th>الوحدة</th>
                  <th>عدد العروض</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.data.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <ItemPhoto item={item} onChange={(imageId) => items.setData((list) => list.map((i) => (i.id === item.id ? { ...i, imageId } : i)))} />
                    </td>
                    <td className="bold">{item.name}</td>
                    <td>
                      {item.categoryName}
                    </td>
                    <td>
                      {item.defaultUnit}
                      <div className={`xsmall ${item.unitTons === null && item.guessTons === null ? 'text-warning' : 'muted'}`}>
                        {item.unitTons !== null && item.unitTons !== undefined
                          ? `${Math.round(item.unitTons * 1000).toLocaleString('ar-EG')} كجم`
                          : item.guessTons !== null && item.guessTons !== undefined
                            ? `≈ ${Math.round(item.guessTons * 1000).toLocaleString('ar-EG')} كجم`
                            : 'الوزن مش معروف'}
                      </div>
                    </td>
                    <td>{item.offerCount}</td>
                    <td>
                      <div className="btn-group">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setEditError('');
                            setEditItem({ name: item.name, defaultUnit: item.defaultUnit, unitKg: item.unitTons !== null && item.unitTons !== undefined ? String(Math.round(item.unitTons * 1000)) : '', original: item });
                          }}
                        >
                          عدّل
                        </button>
                        <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => askDeleteItem(item)}>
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

      <TransportRates />

      <Modal
        open={Boolean(editItem)}
        title="تعديل منتج"
        onClose={() => !editBusy && setEditItem(null)}
        footer={
          <>
            <button type="submit" form="edit-item-form" className="btn btn-primary" disabled={editBusy}>
              {editBusy ? <Spinner small /> : null} احفظ
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setEditItem(null)} disabled={editBusy}>
              إلغاء
            </button>
          </>
        }
      >
        {editItem ? (
          <form id="edit-item-form" className="stack" onSubmit={saveEdit} noValidate>
            <div className="field mb-0">
              <label htmlFor="edit-item-name">اسم المنتج</label>
              <input id="edit-item-name" className="input" value={editItem.name} onChange={(e) => setEditItem((x) => ({ ...x, name: e.target.value }))} />
            </div>
            <div className="field mb-0">
              <label htmlFor="edit-item-unit">وحدة القياس</label>
              <input id="edit-item-unit" className="input" value={editItem.defaultUnit} onChange={(e) => setEditItem((x) => ({ ...x, defaultUnit: e.target.value }))} />
            </div>
            <div className="field mb-0">
              <label htmlFor="edit-item-kg">وزن الوحدة بالكيلو (للنقل)</label>
              <input
                id="edit-item-kg"
                className="input ltr"
                inputMode="decimal"
                value={editItem.unitKg}
                placeholder={editItem.original.guessTons !== null && editItem.original.guessTons !== undefined ? String(Math.round(editItem.original.guessTons * 1000)) : 'مثلًا 50'}
                onChange={(e) => setEditItem((x) => ({ ...x, unitKg: e.target.value }))}
              />
              <span className="field-hint">
                {editItem.original.guessTons !== null && editItem.original.guessTons !== undefined
                  ? `لو سبته فاضي بنحسبه ${Math.round(editItem.original.guessTons * 1000).toLocaleString('ar-EG')} كجم من اسم الوحدة.`
                  : 'الوحدة دي مش معروف وزنها، فالنقل بيتحسب على أصغر عربية. اكتب الوزن عشان يتحسب صح.'}
              </span>
            </div>
            {editItem.original.offerCount > 0 && editItem.defaultUnit.trim() !== editItem.original.defaultUnit ? (
              <div className="alert alert-warning mb-0">
                فيه {editItem.original.offerCount.toLocaleString('ar-EG')} عرض على المنتج ده. وحدتهم هتبقى «{editItem.defaultUnit.trim() || '—'}» بدل «{editItem.original.defaultUnit}»، بس أسعارهم مش هتتغير، فاتأكد إنها لسه صح للوحدة الجديدة. الطلبات القديمة مش هتتأثر.
              </div>
            ) : null}
            <FieldError message={editError} />
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteItem)}
        title="مسح منتج من الكتالوج"
        danger
        confirmLabel="أيوه، امسح المنتج وعروضه"
        onClose={() => setDeleteItem(null)}
        onConfirm={confirmDeleteItem}
      >
        {deleteItem ? (
          <div className="stack-sm">
            <p className="mb-0">
              هتمسح <strong>{deleteItem.name}</strong> من الكتالوج.
            </p>
            <div className="alert alert-danger">
              <strong>تحذير:</strong> المسح هيمسح معاه كل عروض الموردين على المنتج ده.
              {impactLoading ? ' بنحسب عدد العروض…' : null}
              {impact ? (
                <>
                  {' '}
                  هيتمسح <strong>{impact.offers.total}</strong> عرض ({impact.offers.approved} معتمد، {impact.offers.pending} مستني، {impact.offers.rejected} مرفوض).
                </>
              ) : null}
            </div>
            {impact && impact.openOrders > 0 ? (
              <div className="alert alert-warning">
                فيه {impact.openOrders} طلب مفتوح على العروض دي. الطلبات نفسها مش هتتمسح وهتكمل عادي لأنها محتفظة باسم المنتج والسعر وقت الطلب.
              </div>
            ) : null}
            <p className="small muted mb-0">الطلبات والفواتير القديمة مش هتتأثر.</p>
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleteCategory)}
        title="مسح قسم"
        danger
        confirmLabel="امسح القسم"
        onClose={() => setDeleteCategory(null)}
        onConfirm={confirmDeleteCategory}
      >
        {deleteCategory ? (
          <p className="mb-0">
            هتمسح القسم <strong>{deleteCategory.name}</strong>. القسم فاضي فمفيش حاجة تانية هتتأثر.
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

/** Product photo: upload a file (compressed in the browser first) or paste an https link. */
function ItemPhoto({ item, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState(item.imageUrl || '');
  const inputId = `item-photo-${item.id}`;
  const pick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const small = await compressPhoto(file);
      onChange(await adminService.setItemImage(item.id, small));
      toast.success(`اتحطت صورة ${item.name}.`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };
  const saveLink = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      onChange(await adminService.setItemImageUrl(item.id, url.trim()));
      setLinking(false);
      toast.success(`اتحط لينك صورة ${item.name}.`);
    } catch (error) {
      toast.error(error.fields?.url || error.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      onChange(await adminService.removeItemImage(item.id));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="item-photo">
      <label htmlFor={inputId} className="item-photo__pick" title={item.imageId ? 'غيّر الصورة (رفع)' : 'ارفع صورة'}>
        {busy ? <Spinner small /> : <ProductThumb imageId={item.imageId} name={item.name} size={48} />}
        <span className="sr-only">{item.imageId ? `غيّر صورة ${item.name}` : `ارفع صورة لـ ${item.name}`}</span>
        <input id={inputId} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pick} disabled={busy} />
      </label>
      <span className="item-photo__links">
        <button type="button" className="link-btn xsmall" onClick={() => setLinking((v) => !v)}>
          لينك
        </button>
        {item.imageId && !busy ? (
          <button type="button" className="link-btn xsmall" onClick={remove}>
            شيل
          </button>
        ) : null}
      </span>
      {linking ? (
        <form className="item-photo__url" onSubmit={saveLink}>
          <input className="input input-sm ltr" type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} aria-label={`لينك صورة ${item.name}`} autoFocus />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !url.trim()}>
            حفظ
          </button>
        </form>
      ) : null}
    </div>
  );
}
