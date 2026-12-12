import { useState } from 'react';
import Modal from '../common/Modal.jsx';
import { Spinner, FieldError } from '../common/Feedback.jsx';
import { offerService } from '../../services/offers.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatQty } from '../../utils/format.js';

/** The offer's stock as a small colored label. */
export function StockPill({ offer }) {
  if (offer.stock === null || offer.stock === undefined) return <span className="stock-pill none">مالوش رصيد</span>;
  const available = offer.available ?? Math.max(0, offer.stock - (offer.reserved || 0));
  const low = offer.stockIn > 0 && available / offer.stockIn <= 0.15;
  const tone = available <= 0 ? 'out' : low ? 'low' : 'ok';
  return (
    <span className={`stock-pill ${tone}`} data-testid="stock-pill">
      {available <= 0 ? 'نفد' : `متاح ${formatQty(available)} ${offer.unit}`}
    </span>
  );
}

/** Supplier: goods came in (add to stock) or counted the warehouse (set the stock). */
export default function StockModal({ offer, onClose, onSaved }) {
  const toast = useToast();
  const hasStock = offer.stock !== null && offer.stock !== undefined;
  const [mode, setMode] = useState(hasStock ? 'add' : 'set');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const q = Number(quantity);
  const valid = quantity !== '' && q >= 0 && (mode === 'set' || q > 0);
  const after = !valid ? null : mode === 'add' ? (offer.stock || 0) + q : q;

  const submit = async (event) => {
    event.preventDefault();
    if (!valid) {
      setError(mode === 'add' ? 'اكتب الكمية اللي دخلت المخزن.' : 'اكتب الرصيد اللي في المخزن دلوقتي.');
      return;
    }
    setBusy(true);
    try {
      const updated = await offerService.setStock(offer.id, { mode, quantity: q, note: note.trim() });
      toast.success(`رصيد ${offer.itemName} بقى ${formatQty(updated.stock)} ${offer.unit}.`);
      onSaved(updated);
    } catch (err) {
      setError(err.fields?.quantity || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={`رصيد ${offer.itemName} (فئة ${offer.classType})`}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            رجوع
          </button>
          <button type="submit" form="stock-form" className="btn btn-cta" disabled={busy} data-testid="stock-submit">
            {busy ? <Spinner small /> : null} احفظ الرصيد
          </button>
        </>
      }
    >
      <form id="stock-form" className="form" onSubmit={submit} noValidate>
        {hasStock ? (
          <p className="mb-0 small">
            الرصيد دلوقتي <strong>{formatQty(offer.stock)} {offer.unit}</strong>، منهم {formatQty(offer.reserved || 0)} محجوزين لطلبات مفتوحة، والمتاح للطلب{' '}
            <strong>{formatQty(offer.available ?? 0)}</strong>.
          </p>
        ) : (
          <p className="mb-0 small text-danger">العرض ده مالوش رصيد، فمش ظاهر للمقاولين. اكتب الرصيد اللي في المخزن.</p>
        )}
        {hasStock ? (
          <div className="segmented" role="group" aria-label="نوع الحركة">
            <button type="button" className={mode === 'add' ? 'active' : ''} onClick={() => setMode('add')}>
              بضاعة دخلت
            </button>
            <button type="button" className={mode === 'set' ? 'active' : ''} onClick={() => setMode('set')}>
              جرد (الرصيد الفعلي)
            </button>
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="stock-qty">
            {mode === 'add' ? 'الكمية اللي دخلت' : 'الرصيد اللي في المخزن'} ({offer.unit})
          </label>
          <input
            id="stock-qty"
            className="input"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              setError('');
            }}
            data-testid="stock-qty"
            autoFocus
          />
          <FieldError message={error} />
          {after !== null ? <span className="field-hint">الرصيد بعد الحفظ: {formatQty(after)} {offer.unit}</span> : null}
        </div>
        <div className="field">
          <label htmlFor="stock-note">ملاحظة (اختياري)</label>
          <input id="stock-note" className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلًا: شحنة من المصنع" />
        </div>
      </form>
    </Modal>
  );
}
