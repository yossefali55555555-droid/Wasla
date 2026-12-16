import { Link } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { packageService } from '../../services/packages.js';
import ProductThumb from '../common/ProductThumb.jsx';

/** For home owners: the ready-made packages, one tap from signing up. */
export default function PackagesTeaser({ user }) {
  const { data } = useAsync(() => packageService.list(), []);
  if (!data?.length) return null;
  const to = (slug) => (user?.role === 'customer' ? `/customer/packages/${slug}` : '/register?role=customer');
  return (
    <section className="pkg-teaser" aria-labelledby="pkg-teaser-title">
      <div>
        <h2 id="pkg-teaser-title" className="mb-1">
          بتشطّب بيتك؟ اختار باقة جاهزة
        </h2>
        <p className="muted mb-0">اكتب المساحة، ووصلة تحسبلك الكميات وأسعار الموردين وتوصّلهالك لحد البيت.</p>
      </div>
      <div className="pkg-teaser__list">
        {data.slice(0, 4).map((p) => (
          <Link key={p.id} to={to(p.slug)} className="pkg-chip">
            <ProductThumb imageId={p.imageId} name={p.name} size={44} />
            <span>
              <strong>{p.name}</strong>
              <small>{p.basis.label}</small>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
