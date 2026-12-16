import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import Icon from '../components/common/Icon.jsx';

const ToastContext = createContext(null);
let idCounter = 0;

/**
 * Centralized toasts. The provider sits above the router, so toasts survive
 * page re-renders and navigation. Toasts are queued with requestAnimationFrame
 * + setTimeout so they appear AFTER the UI update that triggered them and are
 * not wiped out by the re-render.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback(
    (type, message, duration = 4500) => {
      if (!message) return;
      const schedule = (fn) => {
        if (typeof window !== 'undefined' && window.requestAnimationFrame) {
          window.requestAnimationFrame(() => setTimeout(fn, 0));
        } else {
          setTimeout(fn, 0);
        }
      };
      schedule(() => {
        idCounter += 1;
        const id = idCounter;
        // The same message twice (e.g. a button pressed again) shows once, freshly timed.
        setToasts((list) => {
          list.forEach((t) => {
            if (t.type === type && t.message === message) {
              clearTimeout(timers.current.get(t.id));
              timers.current.delete(t.id);
            }
          });
          const others = list.filter((t) => !(t.type === type && t.message === message));
          return [...others.slice(-3), { id, type, message }];
        });
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), type === 'error' ? Math.max(duration, 6500) : duration)
        );
      });
    },
    [dismiss]
  );

  const api = useMemo(
    () => ({
      success: (message, duration) => push('success', message, duration),
      error: (message, duration) => push('error', message, duration),
      info: (message, duration) => push('info', message, duration),
      warning: (message, duration) => push('warning', message, duration)
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'}>
            <Icon name={toast.type === 'success' ? 'checkCircle' : toast.type === 'error' ? 'ban' : toast.type === 'warning' ? 'alert' : 'info'} />
            <span className="toast__msg">{toast.message}</span>
            <button type="button" className="toast__close" onClick={() => dismiss(toast.id)} aria-label="إغلاق">
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
