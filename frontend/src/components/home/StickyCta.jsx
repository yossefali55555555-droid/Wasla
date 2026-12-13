import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import Icon from '../common/Icon.jsx';

const KEY = 'wasla-sticky-cta-closed';

/**
 * On phones, a slim sign-up bar. It waits until the visitor has scrolled past
 * the first screen and spent a few seconds on the page, steps aside near the
 * footer, and once closed stays closed for the visit.
 */
export default function StickyCta() {
  const [scrolled, setScrolled] = useState(false);
  const [waited, setWaited] = useState(false);
  const [nearEnd, setNearEnd] = useState(false);
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 6000);
    const on = () => {
      const y = window.scrollY;
      const end = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(y > window.innerHeight * 0.9);
      setNearEnd(end - y < 420);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('scroll', on);
    };
  }, []);

  const close = () => {
    setClosed(true);
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
  };

  const show = scrolled && waited && !nearEnd && !closed;
  // Rendered on <body> so the page's entrance animation can't pin it inside the page.
  return createPortal(
    <div className={`sticky-cta${show ? ' is-on' : ''}`} aria-hidden={!show}>
      <span className="sticky-cta__text">قارن واطلب مواد البناء من موبايلك</span>
      <Link to="/register" className="btn btn-cta btn-sm" tabIndex={show ? undefined : -1}>
        سجّل مجانًا
      </Link>
      <button type="button" className="sticky-cta__close" onClick={close} aria-label="اقفل" tabIndex={show ? undefined : -1}>
        <Icon name="x" size={16} />
      </button>
    </div>,
    document.body
  );
}
