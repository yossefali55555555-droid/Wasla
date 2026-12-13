import { Link } from 'react-router-dom';
import Icon from '../common/Icon.jsx';

/** "Upload your bill of quantities and we turn it into orders." */
export default function BoqBanner({ signedIn }) {
  return (
    <section className="boq-banner" aria-labelledby="boq-title">
      <div className="boq-banner__icon" aria-hidden="true">
        <Icon name="clipboard" size={34} />
      </div>
      <div className="boq-banner__text">
        <h2 id="boq-title" className="mb-1">
          عندك مقايسة؟ ارفعها وسيب الباقي علينا
        </h2>
        <p className="mb-0">صوّر المقايسة أو ارفع ملف الإكسل، ووصلة تطلّعلك المنتجات والكميات وأرخص الموردين في طلب واحد جاهز.</p>
      </div>
      <Link to={signedIn ? '/contractor/boq' : '/register?role=contractor'} className="btn btn-lg boq-banner__cta">
        <Icon name="plusSquare" size={18} /> ارفع المقايسة
      </Link>
    </section>
  );
}
