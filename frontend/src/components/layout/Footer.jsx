import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

const BASE = import.meta.env.BASE_URL;

/** Site footer: what Wasla is, and the pages people look for. */
export default function Footer() {
  const { user } = useAuth();
  return (
    <footer className="site-footer">
      <div className="site-footer__cols">
        <div className="site-footer__about">
          {/* Full logo (dark-blue wordmark) is only used on light backgrounds; in dark mode it sits on a white chip. */}
          <span className="footer-logo-chip">
            <img src={`${BASE}images/wasla-logo-full.png`} alt="وصلة WASLA" width="96" height="54" loading="lazy" />
          </span>
          <p>
            وصلة بتوصّل المقاول بأكتر من مورد لمواد البناء: قارن الأسعار، اطلب، وتابع العربية لحد الموقع. والفاتورة النهائية على الكمية اللي استلمتها
            فعلًا بتوقيع السواق.
          </p>
        </div>
        <nav className="site-footer__col" aria-label="تسوّق">
          <h3>تسوّق</h3>
          <Link to="/products">كل المنتجات</Link>
          <Link to="/prices">أسعار النهارده</Link>
          {user?.role === 'contractor' ? <Link to="/contractor/boq">ارفع مقايسة</Link> : null}
          {user?.role === 'contractor' ? <Link to="/contractor/orders">طلباتي</Link> : null}
        </nav>
        <nav className="site-footer__col" aria-label="انضم لوصلة">
          <h3>انضم لوصلة</h3>
          {user ? (
            <Link to="/profile">حسابي</Link>
          ) : (
            <>
              <Link to="/register?role=contractor">سجّل كمقاول</Link>
              <Link to="/register?role=supplier">سجّل كمورد</Link>
              <Link to="/register?role=driver">سجّل كسواق</Link>
            </>
          )}
        </nav>
        <nav className="site-footer__col" aria-label="عن وصلة">
          <h3>عن وصلة</h3>
          <Link to="/guarantee">ضمان وصلة</Link>
          <Link to="/image-credits">مصادر الصور</Link>
        </nav>
      </div>
      <p className="site-footer__copy">© {new Date().getFullYear()} وصلة. كل الحقوق محفوظة.</p>
    </footer>
  );
}
