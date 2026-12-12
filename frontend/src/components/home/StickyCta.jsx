import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

/** On phones, after the hero scrolls away, a slim bar keeps the sign-up one tap away. */
export default function StickyCta() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 520);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <div className={`sticky-cta${show ? ' is-on' : ''}`} aria-hidden={!show}>
      <span>قارن واطلب مواد البناء من موبايلك</span>
      <Link to="/register" className="btn btn-cta btn-sm" tabIndex={show ? undefined : -1}>
        سجّل مجانًا
      </Link>
    </div>
  );
}
