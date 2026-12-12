import { Link } from 'react-router-dom';

const BASE = import.meta.env.BASE_URL;

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        {/* Full logo (dark-blue wordmark) is only used on light backgrounds; in dark mode it sits on a white chip. */}
        <span className="footer-logo-chip">
          <img src={`${BASE}images/wasla-logo-full.png`} alt="وصلة WASLA" width="96" height="54" loading="lazy" />
        </span>
        <p className="mb-0">وصلة — بنوصّل المقاول بالمورد، من المخزن للموقع.</p>
        <p className="mb-0">
          <Link to="/products">المنتجات</Link>
          <span aria-hidden="true"> | </span>
          <Link to="/prices">أسعار مواد البناء النهارده</Link>
          <span aria-hidden="true"> | </span>
          <Link to="/guarantee">ضمان وصلة</Link>
          <span aria-hidden="true"> | </span>
          <Link to="/image-credits">مصادر الصور</Link>
        </p>
        <p className="mb-0 xsmall">© {new Date().getFullYear()} وصلة. كل الحقوق محفوظة.</p>
      </div>
    </footer>
  );
}
