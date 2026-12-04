import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';

/**
 * Accessible modal: nearly full-screen sheet on phones, centered dialog on
 * larger screens. Locks body scroll, closes on Escape / backdrop click and
 * restores focus when closed. `onOpened` fires after the open animation —
 * used to call map.invalidateSize() for Leaflet maps inside modals.
 */
export default function Modal({ open, title, onClose, children, footer, size = 'md', onOpened, closeOnBackdrop = true, labelledBy }) {
  const generatedId = useId();
  const titleId = labelledBy || `modal-title-${generatedId}`;
  const dialogRef = useRef(null);
  const previousFocus = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    previousFocus.current = document.activeElement;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);

    const focusTimer = setTimeout(() => {
      const target = dialogRef.current?.querySelector('[data-autofocus], input, select, textarea, button:not(.modal__close)');
      (target || dialogRef.current)?.focus?.();
    }, 30);
    const openedTimer = setTimeout(() => onOpened?.(), 220);

    return () => {
      document.body.style.overflow = originalOverflow;
      document.removeEventListener('keydown', onKey);
      clearTimeout(focusTimer);
      clearTimeout(openedTimer);
      if (previousFocus.current && previousFocus.current.focus) previousFocus.current.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        className={`modal ${size === 'lg' ? 'modal-lg' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="modal__head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="إغلاق">
            <Icon name="x" />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer ? <div className="modal__foot">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}
