import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { homePathFor } from '../utils/format.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const BASE = import.meta.env.BASE_URL;

const FEATURES = [
  { icon: '📋', title: 'كتالوج موحّد', text: 'كل المنتجات بأسماء ووحدات ثابتة، فالمقارنة بقت تفاحة بتفاحة.' },
  { icon: '📍', title: 'الأقرب ليك', text: 'رتّب الموردين حسب المسافة من موقعك وشوف كام كيلو بينكم.' },
  { icon: '📊', title: 'قارن الأسعار', text: 'أرخص وأغلى ومتوسط السعر لكل منتج برسومات واضحة.' },
  { icon: '✍️', title: 'استلام بتوقيع', text: 'السواق بيوقّع على موبايلك والفاتورة بتتظبط على الكمية اللي وصلت فعلًا.' }
];

export default function Home() {
  useDocumentTitle('');
  const { user } = useAuth();

  return (
    <>
      <section className="hero">
        <div className="hero__inner">
          <div>
            {/* Icon (not the dark wordmark) on the navy hero. */}
            <span className="brand__chip" style={{ height: 64, marginBottom: 16 }}>
              <img src={`${BASE}images/wasla-logo-icon.png`} alt="" style={{ height: 54 }} />
            </span>
            <h1>
              مواد البناء من <em>المورد</em> لـ<em>الموقع</em> في وصلة واحدة
            </h1>
            <p>منصة بتجمع المقاولين وموردين مواد البناء في مصر: قارن الأسعار، اطلب، وتابع لحد ما البضاعة توصل ويتوقّع على استلامها.</p>
            <div className="btn-group mt-4">
              {user ? (
                <Link to={homePathFor(user)} className="btn btn-cta btn-lg">
                  كمّل على حسابك ←
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn btn-cta btn-lg">
                    ابدأ مجانًا
                  </Link>
                  <Link to="/login" className="btn btn-outline btn-lg" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.5)' }}>
                    عندي حساب
                  </Link>
                </>
              )}
            </div>
          </div>
          <div className="hero__logo-chip">
            <img src={`${BASE}images/wasla-logo-full.png`} alt="وصلة WASLA" />
          </div>
        </div>
      </section>

      <div className="container">
        <section className="section" aria-labelledby="features-title">
          <h2 id="features-title">ليه وصلة؟</h2>
          <div className="feature-grid">
            {FEATURES.map((feature) => (
              <div className="card feature" key={feature.title}>
                <span className="feature__icon" aria-hidden="true">
                  {feature.icon}
                </span>
                <div>
                  <h3 className="mb-0">{feature.title}</h3>
                  <p className="muted small mb-0">{feature.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="section grid two">
          <div className="card">
            <h2>👷 للمقاول</h2>
            <ul>
              <li>تصفح عروض معتمدة من موردين متراجعين.</li>
              <li>رتّب حسب الأقرب لموقع الشغل.</li>
              <li>اطلب وحدد مكان التسليم على الخريطة.</li>
              <li>استلم وخلي السواق يوقّع، والفاتورة تتحسب على اللي وصل.</li>
            </ul>
          </div>
          <div className="card">
            <h2>🏪 للمورد</h2>
            <ul>
              <li>اعرض منتجاتك من الكتالوج الموحّد بأسعارك.</li>
              <li>استقبل طلبات المقاولين القريبين منك.</li>
              <li>أكّد الطلب وحدد ميعاد التسليم.</li>
              <li>اعرف الفاتورة النهائية أول ما البضاعة تتسلم.</li>
            </ul>
          </div>
        </section>
      </div>
    </>
  );
}
