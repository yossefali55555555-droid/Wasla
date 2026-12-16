import { useLayoutEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { orderService } from '../../services/orders.js';
import { uploadUrl } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading, ErrorState, BackLink, Spinner } from '../../components/common/Feedback.jsx';
import Icon from '../../components/common/Icon.jsx';
import { formatQty, formatDateTime } from '../../utils/format.js';
import { elementToPdf, downloadBlob, canShareFiles, shareFile } from '../../utils/pdf.js';
import Money from '../../components/common/Money.jsx';
import { quoteDetails } from '../../utils/delivery.js';

const invoiceNumber = (order) => `WS-${order.id.slice(-8).toUpperCase()}`;
const party = (p) => (p ? p.company || p.name : '—');

/** Printable/exportable invoice: preliminary once confirmed, final once delivered. */
export default function InvoicePage() {
  const { id } = useParams();
  const toast = useToast();
  const sheetRef = useRef(null);
  const [busy, setBusy] = useState(null); // 'download' | 'share'
  const { data: order, loading, error, reload } = useAsync(() => orderService.get(id), [id]);
  useDocumentTitle(order ? `فاتورة ${invoiceNumber(order)}` : 'الفاتورة');

  // The sheet is a fixed A4 width (for the PDF). On narrow screens shrink it to
  // fit instead of making people scroll sideways; the export uses the real size.
  const scrollRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: null });
  const [exporting, setExporting] = useState(false);
  useLayoutEffect(() => {
    const box = scrollRef.current;
    const sheet = sheetRef.current;
    if (!box || !sheet || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const scale = Math.min(1, box.clientWidth / sheet.offsetWidth);
      setFit({ scale, height: scale < 1 ? Math.ceil(sheet.offsetHeight * scale) : null });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    ro.observe(sheet);
    return () => ro.disconnect();
  }, [order]);

  if (loading && !order) return <Loading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!order) return null;

  const available = order.status === 'confirmed' || order.status === 'completed';
  if (!available) {
    return (
      <div className="container">
        <BackLink to={`/orders/${order.id}`}>رجوع للطلب</BackLink>
        <div className="empty-state card">
          <Icon name="receipt" size={32} />
          <p>الفاتورة بتطلع بعد ما المورد يأكد الطلب.</p>
        </div>
      </div>
    );
  }

  const final = order.status === 'completed';
  const goods = final ? order.finalInvoice : order.originalTotal;
  // Transport as fixed on the order: separate from the goods, paid to the supplier.
  const t = order.transport;
  const transportAmount = !t ? null : t.amount !== null ? t.amount : t.estimate !== null ? t.estimate : t.perKm ? null : t.fee;
  const byWasla = t?.by === 'wasla';
  const filename = `wasla-${final ? 'invoice' : 'proforma'}-${invoiceNumber(order)}.pdf`;
  const title = `${final ? 'فاتورة' : 'فاتورة مبدئية'} ${invoiceNumber(order)} من وصلة`;
  const shareSupported = canShareFiles();

  const run = async (kind) => {
    setBusy(kind);
    setExporting(true);
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const blob = await elementToPdf(sheetRef.current);
      if (kind === 'share') {
        try {
          await shareFile(blob, filename, title);
        } catch (err) {
          if (err && err.name === 'AbortError') return; // user closed the share sheet
          downloadBlob(blob, filename);
          toast.info('المشاركة مش متاحة هنا، فنزّلنا الملف بدلها.');
        }
      } else {
        downloadBlob(blob, filename);
        toast.success('اتنزّلت الفاتورة.');
      }
    } catch (err) {
      toast.error(err.message || 'مقدرناش نعمل الـ PDF. جرّب «اطبع» واختار «حفظ كـ PDF».');
    } finally {
      setExporting(false);
      setBusy(null);
    }
  };

  const lines = order.items && order.items.length ? order.items : [];

  return (
    <div className="container invoice-page">
      <div className="invoice-toolbar no-print">
        <BackLink to={`/orders/${order.id}`}>رجوع للطلب</BackLink>
        <div className="invoice-toolbar__actions">
          <button type="button" className="btn btn-cta" onClick={() => run('download')} disabled={Boolean(busy)} data-testid="invoice-download">
            {busy === 'download' ? <Spinner small /> : <Icon name="download" size={18} />} نزّل PDF
          </button>
          {shareSupported ? (
            <button type="button" className="btn btn-outline" onClick={() => run('share')} disabled={Boolean(busy)} data-testid="invoice-share">
              {busy === 'share' ? <Spinner small /> : <Icon name="share" size={18} />} ابعتها
            </button>
          ) : null}
          <button type="button" className="btn btn-outline" onClick={() => window.print()} disabled={Boolean(busy)}>
            <Icon name="printer" size={18} /> اطبع
          </button>
        </div>
      </div>

      <div className="invoice-scroll" ref={scrollRef}>
        <div
          className="invoice-fit"
          style={!exporting && fit.scale < 1 ? { height: fit.height } : undefined}
        >
        <article
          className="invoice-sheet"
          ref={sheetRef}
          dir="rtl"
          data-testid="invoice-sheet"
          style={!exporting && fit.scale < 1 ? { transform: `scale(${fit.scale})` } : undefined}
        >
          <header className="inv-head">
            <div>
              <div className="inv-brand">وصلة</div>
              <div className="inv-sub">منصة توريد مواد البناء</div>
            </div>
            <div className="inv-title">
              <h1>{final ? 'فاتورة' : 'فاتورة مبدئية'}</h1>
              <div className="inv-no" dir="ltr">
                {invoiceNumber(order)}
              </div>
            </div>
          </header>

          <dl className="inv-meta">
            <div>
              <dt>تاريخ الطلب</dt>
              <dd>{formatDateTime(order.createdAt)}</dd>
            </div>
            <div>
              <dt>تأكيد المورد</dt>
              <dd>{order.confirmedAt ? formatDateTime(order.confirmedAt) : '—'}</dd>
            </div>
            <div>
              <dt>{final ? 'الاستلام' : 'ميعاد التسليم المتوقع'}</dt>
              <dd>{final ? formatDateTime(order.deliveredAt) : order.expectedDelivery ? formatDateTime(order.expectedDelivery) : '—'}</dd>
            </div>
          </dl>

          <section className="inv-parties">
            <div>
              <h2>المورد</h2>
              <p className="inv-strong">{party(order.supplier)}</p>
              {order.supplier.company ? <p>{order.supplier.name}</p> : null}
              {order.supplier.phone ? <p dir="ltr" className="inv-ltr">{order.supplier.phone}</p> : null}
              {order.supplier.address ? <p>{order.supplier.address}</p> : null}
            </div>
            <div>
              <h2>المقاول</h2>
              <p className="inv-strong">{party(order.contractor)}</p>
              {order.contractor.company ? <p>{order.contractor.name}</p> : null}
              {order.contractor.phone ? <p dir="ltr" className="inv-ltr">{order.contractor.phone}</p> : null}
              {order.deliveryAddress ? <p>التسليم: {order.deliveryAddress}</p> : null}
            </div>
          </section>

          <table className="inv-table">
            <thead>
              <tr>
                <th>المنتج</th>
                <th className="n">سعر الوحدة</th>
                <th className="n">المطلوب</th>
                {final ? <th className="n">المستلم</th> : null}
                <th className="n">الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className={final && l.shortageQuantity > 0 ? 'short' : ''}>
                  <td>
                    <span className="inv-strong">{l.itemName}</span>
                    <span className="inv-small">
                      فئة {l.classType}
                      {l.material ? `، ${l.material}` : ''}
                    </span>
                  </td>
                  <td className="n">
                    <Money value={l.unitPrice} /> / {l.unit}
                  </td>
                  <td className="n">
                    {formatQty(l.quantity)} {l.unit}
                  </td>
                  {final ? (
                    <td className="n">
                      {formatQty(l.deliveredQuantity ?? 0)} {l.unit}
                    </td>
                  ) : null}
                  <td className="n"><Money value={final ? l.finalLine ?? 0 : l.lineTotal} /></td>
                </tr>
              ))}
            </tbody>
          </table>

          <section className="inv-totals">
            {final && order.hasShortage ? (
              <>
                <div>
                  <span>إجمالي الطلب</span>
                  <span><Money value={order.originalTotal} /></span>
                </div>
                <div className="inv-minus">
                  <span>خصم العجز</span>
                  <span>− <Money value={order.shortageAmount} /></span>
                </div>
              </>
            ) : null}
            <div className="inv-grand">
              <span>{final ? 'المستحق للمورد (البضاعة)' : 'الإجمالي المتوقع للبضاعة'}</span>
              <span><Money value={goods} /></span>
            </div>
            {transportAmount !== null ? (
              <>
                <div className="inv-transport">
                  <span>
                    النقل {byWasla ? '(للسواق اللي وصّل)' : '(للمورد)'}
                    {byWasla ? <span className="inv-small-block">{quoteDetails(t)}</span> : null}
                  </span>
                  <span>{transportAmount === 0 ? 'مجاني' : <Money value={transportAmount} />}</span>
                </div>
                <div className="inv-total-all">
                  <span>إجمالي اللي هيدفعه المقاول</span>
                  <span><Money value={goods + transportAmount} /></span>
                </div>
              </>
            ) : (
              <div className="inv-note-row">
                <span>النقل</span>
                <span>ما اتحسبش للطلب ده، اتفق عليه مع المورد</span>
              </div>
            )}
          </section>

          {order.supplier.paymentNumber || order.supplier.accountNumber ? (
            <section className="inv-box">
              <h2>الدفع للمورد</h2>
              {order.supplier.paymentNumber ? (
                <p>
                  رقم الدفع: <span dir="ltr" className="inv-ltr">{order.supplier.paymentNumber}</span>
                </p>
              ) : null}
              {order.supplier.accountNumber ? (
                <p>
                  الحساب البنكي: <span dir="ltr" className="inv-ltr">{order.supplier.accountNumber}</span>
                </p>
              ) : null}
            </section>
          ) : null}

          {final ? (
            <section className="inv-box inv-delivery">
              <div>
                <h2>إثبات الاستلام</h2>
                <p>السواق: {order.driverName}</p>
                <p>{order.deliveryCheck?.pinVerified ? 'اتأكد بكود التسليم من المورد.' : 'استلام قبل كود التسليم.'}</p>
                {order.deliveryNote ? <p>ملاحظة: {order.deliveryNote}</p> : null}
                {order.sealRef ? (
                  <p className="inv-small">
                    بيانات الاستلام متختومة ببصمة رقمية. المرجع: <span dir="ltr">{order.sealRef}</span>
                  </p>
                ) : null}
              </div>
              {order.driverSignatureId ? (
                <figure>
                  <img src={uploadUrl(order.driverSignatureId)} alt="توقيع السواق" />
                  <figcaption>توقيع السواق</figcaption>
                </figure>
              ) : null}
            </section>
          ) : (
            <p className="inv-note">
              دي فاتورة مبدئية بالأسعار اللي اتثبتت وقت الطلب. الفاتورة النهائية بتطلع بعد الاستلام، وبتتعدّل لو فيه عجز.
            </p>
          )}

          <footer className="inv-foot">
            فاتورة معاملة صادرة من منصة وصلة، والأسعار مثبتة من عرض المورد وقت الطلب. دي مش فاتورة ضريبية إلكترونية.
            {` اتعملت ${formatDateTime(new Date())}.`}
          </footer>
        </article>
        </div>
      </div>
    </div>
  );
}
