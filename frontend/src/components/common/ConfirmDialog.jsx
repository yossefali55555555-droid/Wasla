import { useState } from 'react';
import Modal from './Modal.jsx';
import { Spinner } from './Feedback.jsx';

/** Confirmation modal used before destructive or important actions. */
export default function ConfirmDialog({
  open,
  title = 'متأكد؟',
  children,
  confirmLabel = 'أيوه، كمّل',
  cancelLabel = 'لأ، رجوع',
  danger = false,
  onConfirm,
  onClose
}) {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={handleConfirm} disabled={busy} data-autofocus>
            {busy ? <Spinner small /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
