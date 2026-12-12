import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { Loading, ErrorState, EmptyState } from '../components/common/Feedback.jsx';

/** Credits for product photos used under free licenses (Wikimedia Commons). */
export default function ImageCredits() {
  useDocumentTitle('مصادر الصور');
  const { data, error, loading, reload } = useAsync(() => api.get('/public/image-credits'), []);
  return (
    <div className="container stack" data-testid="image-credits">
      <div>
        <h1>مصادر الصور</h1>
        <p className="muted mb-0">بعض صور المنتجات على وصلة من ويكيميديا كومنز، بالرخص الحرة اللي أصحابها اختاروها. دي بيانات كل صورة.</p>
      </div>
      {loading && !data ? <Loading /> : null}
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {data && !data.credits.length ? <EmptyState icon="image" title="مفيش صور من مصادر خارجية" /> : null}
      {data?.credits.length ? (
        <ul className="credits-list">
          {data.credits.map((c) => (
            <li key={c.url} className="card credits-item">
              <img src={c.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
              <div className="small">
                <div>
                  <strong>{c.products.slice(0, 3).join('، ')}</strong>
                  {c.products.length > 3 ? ` و${(c.products.length - 3).toLocaleString('ar-EG')} منتج تاني` : ''}
                </div>
                <div className="ltr" style={{ textAlign: 'start' }}>
                  {c.author ? `${c.author}, ` : ''}
                  {c.licenseUrl ? (
                    <a href={c.licenseUrl} target="_blank" rel="noopener noreferrer">{c.license}</a>
                  ) : (
                    c.license
                  )}
                  {c.source ? (
                    <>
                      {', '}
                      <a href={c.source} target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>
                    </>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
