import { useRef, useState } from 'react';
import { api } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Spinner } from '../common/Feedback.jsx';
import Icon from '../common/Icon.jsx';
import { formatQty } from '../../utils/format.js';
import { downloadBlob } from '../../utils/pdf.js';
import { loadCatalog, supplierTemplate, readTemplate, supplierRowsFromTemplate } from '../../utils/catalogSheets.js';
import Money from '../common/Money.jsx';

const BATCH = 100;

/**
 * Many offers at once: download an Excel file with every catalog product
 * already listed, type prices, upload it back. Products can't be typed in.
 */
export default function OfferImport({ disabled, onDone, warehouses = [] }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState(null); // { fileName, lines, problems }
  const [done, setDone] = useState(null);
  const [warehouseId, setWarehouseId] = useState('');

  const download = async () => {
    setBusy('template');
    try {
      const catalog = await loadCatalog();
      if (!catalog.length) throw new Error('الكتالوج فاضي دلوقتي.');
      downloadBlob(supplierTemplate(catalog), 'wasla-offers-template.xlsx');
      toast.success(`اتنزّل الملف وفيه ${formatQty(catalog.length)} منتج. اكتب سعرك قدام اللي بتبيعه وارفعه هنا.`);
    } catch (err) {
      toast.error(err.message || 'مقدرناش نعمل الملف.');
    } finally {
      setBusy('');
    }
  };

  const onFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy('read');
    setDone(null);
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error('ارفع ملف Excel (.xlsx) اللي نزّلته من هنا.');
      const sheet = await readTemplate(file);
      if (!sheet) throw new Error('الملف ده مش نموذج وصلة. نزّل النموذج من الزرار اللي فوق واملاه.');
      const { lines, problems } = supplierRowsFromTemplate(sheet, await loadCatalog());
      if (!lines.length && !problems.length) throw new Error('مفيش ولا سعر مكتوب في الملف. اكتب سعرك قدام المنتجات اللي بتبيعها.');
      setPreview({ fileName: file.name, lines, problems });
    } catch (err) {
      toast.error(err.message || 'مقدرناش نقرا الملف.');
    } finally {
      setBusy('');
    }
  };

  const send = async () => {
    if (!preview?.lines.length) return;
    setBusy('send');
    const total = { created: 0, updated: 0, requested: 0, unchanged: 0, skipped: [] };
    try {
      for (let i = 0; i < preview.lines.length; i += BATCH) {
        const rows = preview.lines.slice(i, i + BATCH).map(({ masterItemId, classType, price, material, description, stock }) => ({
          ...(stock !== undefined ? { stock } : {}),
          masterItemId,
          classType,
          price,
          material,
          description
        }));
        const { result } = await api.post('/offers/import', { rows, warehouseId: warehouseId || warehouses[0]?.id });
        total.created += result.created;
        total.updated += result.updated;
        total.requested += result.requested;
        total.unchanged += result.unchanged;
        total.skipped.push(...result.skipped);
      }
      setDone(total);
      setPreview(null);
      toast.success('اتبعتت العروض.');
      onDone?.();
    } catch (err) {
      // Batches already sent stay saved; show what went through.
      if (total.created || total.updated || total.requested) {
        setDone(total);
        onDone?.();
      }
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="card offer-import" aria-labelledby="offer-import-title" data-testid="offer-import">
      <div className="offer-import-head">
        <div>
          <h2 id="offer-import-title" className="mb-1">
            <Icon name="download" size={20} /> ضيف عروض كتير مرة واحدة بملف Excel
          </h2>
          <p className="muted mb-0">نزّل الملف، هتلاقي فيه كل منتجات وصلة جاهزة. اكتب سعرك قدام المنتجات اللي بتبيعها بس، وارفعه.</p>
        </div>
        <div className="offer-import-actions">
          <button type="button" className="btn btn-outline" onClick={download} disabled={Boolean(busy)} data-testid="offer-template">
            {busy === 'template' ? <Spinner small /> : <Icon name="download" size={18} />} نزّل الملف
          </button>
          <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={onFile} aria-label="ارفع ملف العروض" data-testid="offer-file" />
          <button type="button" className="btn btn-cta" onClick={() => fileRef.current?.click()} disabled={Boolean(busy) || disabled}>
            {busy === 'read' ? <Spinner small /> : <Icon name="plusSquare" size={18} />} ارفع الملف بعد ما تملاه
          </button>
        </div>
      </div>
      {disabled ? <p className="small text-danger mt-2 mb-0">لازم تحدد مكان نشاطك من «حسابي» الأول قبل ما ترفع عروض.</p> : null}

      {preview ? (
        <div className="offer-import-preview" data-testid="offer-import-preview">
          <div className="row-between">
            <strong>
              {preview.lines.length ? `لقينا ${formatQty(preview.lines.length)} سعر في «${preview.fileName}»` : `مفيش أسعار صالحة في «${preview.fileName}»`}
            </strong>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreview(null)} disabled={busy === 'send'}>
              إلغاء
            </button>
          </div>
          {preview.problems.length ? (
            <div className="alert alert-warning mt-2">
              <Icon name="alert" size={18} />
              <div>
                <strong>{formatQty(preview.problems.length)} سطر مش هيتبعت:</strong>
                <ul className="small mb-0">
                  {preview.problems.slice(0, 6).map((p) => (
                    <li key={`${p.row}-${p.message}`}>
                      سطر {formatQty(p.row)}
                      {p.name ? ` (${p.name})` : ''}: {p.message}
                    </li>
                  ))}
                  {preview.problems.length > 6 ? <li>وغيرهم {formatQty(preview.problems.length - 6)}</li> : null}
                </ul>
              </div>
            </div>
          ) : null}
          {preview.lines.length ? (
            <>
              <div className="table-wrap mt-2">
                <table className="table">
                  <thead>
                    <tr>
                      <th>المنتج</th>
                      <th>الفئة</th>
                      <th>السعر</th>
                      <th>المواصفات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.lines.slice(0, 8).map((l) => (
                      <tr key={`${l.masterItemId}-${l.classType}`}>
                        <td>
                          {l.name}
                          <div className="xsmall muted">{l.categoryName}</div>
                        </td>
                        <td>{l.classType}</td>
                        <td className="nowrap">
                          <Money value={l.price} /> / {l.unit}
                        </td>
                        <td className="small">{l.material || <span className="muted">{l.name}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.lines.length > 8 ? <p className="small muted">و{formatQty(preview.lines.length - 8)} منتج تاني.</p> : null}
              <p className="small muted">
                المنتجات الجديدة هتتراجع من الإدارة قبل ما تظهر. ولو عندك عرض شغال على نفس المنتج ونفس الفئة، السعر الجديد بيروح للإدارة توافق عليه والعرض يفضل بسعره القديم لحد كده.
              </p>
              {warehouses.length > 1 ? (
                <div className="field">
                  <label htmlFor="import-warehouse">العروض دي من أنهي مخزن؟</label>
                  <select id="import-warehouse" className="select" value={warehouseId || warehouses[0].id} onChange={(e) => setWarehouseId(e.target.value)}>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <button type="button" className="btn btn-primary btn-lg" onClick={send} disabled={busy === 'send'} data-testid="offer-import-send">
                {busy === 'send' ? <Spinner small /> : <Icon name="check" size={18} />} ابعت {formatQty(preview.lines.length)} عرض
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {done ? (
        <div className="alert alert-success mt-3" role="status" data-testid="offer-import-done">
          <Icon name="checkCircle" size={18} />
          <div>
            <strong>اتبعت الملف.</strong>
            <ul className="small mb-0">
              {done.created ? <li>{formatQty(done.created)} عرض جديد مستني موافقة الإدارة.</li> : null}
              {done.updated ? <li>{formatQty(done.updated)} عرض لسه تحت المراجعة اتحدّث.</li> : null}
              {done.requested ? <li>{formatQty(done.requested)} طلب تغيير سعر راح للإدارة.</li> : null}
              {done.unchanged ? <li>{formatQty(done.unchanged)} عرض زي ما هو (نفس السعر).</li> : null}
              {done.skipped.length ? <li>{formatQty(done.skipped.length)} سطر اتساب: {done.skipped[0].reason}</li> : null}
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}
