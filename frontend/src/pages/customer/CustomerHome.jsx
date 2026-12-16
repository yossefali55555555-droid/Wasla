import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { packageService } from '../../services/packages.js';
import { orderService } from '../../services/orders.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import ProductThumb from '../../components/common/ProductThumb.jsx';
import OrderCard from '../../components/orders/OrderCard.jsx';
import Icon from '../../components/common/Icon.jsx';

/** Home customer: pick a ready-made package, see his orders. Nothing more. */
export default function CustomerHome() {
  useDocumentTitle('الرئيسية');
  const { user } = useAuth();
  const packages = useAsync(() => packageService.list(), []);
  const orders = useAsync(() => orderService.list(), []);
  const active = (orders.data || []).filter((o) => o.status === 'pending' || o.status === 'confirmed');

  return (
    <div className="container">
      <div className="page-header">
        <h1>أهلًا {user.name.split(' ')[0]}، بتجهّز لإيه؟</h1>
        <p>اختار الشغلانة، اكتب المساحة، ووصلة تحسبلك كل اللي محتاجه وتجيبهولك لحد البيت.</p>
      </div>

      {packages.loading && !packages.data ? <Loading /> : null}
      {packages.error ? <ErrorState error={packages.error} onRetry={packages.reload} /> : null}

      <div className="pkg-grid" data-testid="package-grid">
        {(packages.data || []).map((p) => (
          <Link key={p.id} to={`/customer/packages/${p.slug}`} className="pkg-card">
            <span className="pkg-card__media">
              <ProductThumb imageId={p.imageId} name={p.name} fill />
            </span>
            <span className="pkg-card__body">
              <strong>{p.name}</strong>
              <span className="muted small">{p.description}</span>
              <span className="pkg-card__go">
                ابدأ <Icon name="chevronLeft" size={16} />
              </span>
            </span>
          </Link>
        ))}
      </div>

      {active.length ? (
        <section className="section">
          <div className="row-between">
            <h2 className="mb-0">طلباتك الجارية</h2>
            <Link to="/customer/orders" className="btn btn-ghost btn-sm">
              كل طلباتي
            </Link>
          </div>
          <div className="offer-grid mt-3">
            {active.slice(0, 4).map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="section card cust-more">
        <div>
          <h2 className="mb-1">محتاج حاجة مش في الباقات؟</h2>
          <p className="muted mb-0">دوّر على أي منتج وشوف أسعاره عند الموردين.</p>
        </div>
        <Link to="/products" className="btn btn-outline">
          <Icon name="search" size={18} /> دوّر على منتج
        </Link>
      </section>
    </div>
  );
}
