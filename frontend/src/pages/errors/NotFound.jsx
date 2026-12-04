import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { homePathFor } from '../../utils/format.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import Icon from '../../components/common/Icon.jsx';

export default function NotFound() {
  useDocumentTitle('الصفحة مش موجودة');
  const { user } = useAuth();
  return (
    <div className="container">
      <div className="card status-page">
        <div className="status-page__icon neutral" aria-hidden="true">
            <Icon name="compass" size={28} />
          </div>
        <h1 style={{ fontSize: 'var(--fs-xl)' }}>الصفحة دي مش موجودة</h1>
        <p className="muted">يمكن اللينك غلط أو الصفحة اتنقلت.</p>
        <Link to={user ? homePathFor(user) : '/'} className="btn btn-primary">
          ارجع للرئيسية
        </Link>
      </div>
    </div>
  );
}
