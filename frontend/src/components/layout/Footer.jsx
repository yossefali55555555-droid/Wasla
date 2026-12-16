import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import BrandLogo from '../common/BrandLogo.jsx';


/** Site footer: what Wasla is, and the pages people look for. */
export default function Footer() {
  const { user } = useAuth();
  return (
    <footer className="site-footer">
      <div className="site-footer__cols">
        <div className="site-footer__about">
          <BrandLogo className="footer-logo" />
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
          {user?.role === 'customer' ? <Link to="/customer">الباقات</Link> : null}
          {user?.role === 'customer' ? <Link to="/customer/orders">طلباتي</Link> : null}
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
              <Link to="/register?role=customer">صاحب بيت؟ سجّل كعميل</Link>
            </>
          )}
        </nav>
        <nav className="site-footer__col" aria-label="عن وصلة">
          <h3>عن وصلة</h3>
          <Link to="/guarantee">ضمان وصلة</Link>
        </nav>
      </div>
      <p className="site-footer__copy">© {new Date().getFullYear()} وصلة. كل الحقوق محفوظة.</p>
    </footer>
  );
}
