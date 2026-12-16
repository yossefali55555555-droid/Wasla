import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Icon from '../components/common/Icon.jsx';
import { InstallAppCard } from '../components/common/InstallApp.jsx';
import { homePathFor } from '../utils/format.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import JourneyCard from '../components/home/JourneyCard.jsx';
import RotatingWord from '../components/home/RotatingWord.jsx';
import StickyCta from '../components/home/StickyCta.jsx';
import { useCatalog, useLiveItems, PriceTicker, QuickQuote } from '../components/home/LivePrices.jsx';
import ShopByCategory from '../components/home/ShopByCategory.jsx';
import BoqBanner from '../components/home/BoqBanner.jsx';
import PackagesTeaser from '../components/home/PackagesTeaser.jsx';
import HeaderSearch from '../components/layout/HeaderSearch.jsx';

const WORDS = ['الحديد', 'الأسمنت', 'الزلط', 'الطوب', 'السيراميك', 'الدهانات'];

const STEPS = [
  { title: 'قارن واطلب', text: 'شوف أسعار نفس المنتج من كل الموردين المعتمدين، وحدد مكان التسليم على الخريطة.' },
  { title: 'المورد يأكد', text: 'المورد يحدد ميعاد التسليم، وبيانات الدفع ورقمه بيظهروا لك على طول.' },
  { title: 'استلم بتوقيع', text: 'السواق يوقّع على موبايلك وانت بتسجل الكمية اللي وصلت فعلًا.' },
  { title: 'فاتورة على المستلم', text: 'الفاتورة النهائية بتتحسب على الكمية المستلمة، وأي عجز بيتسجل ويتبلّغ.' }
];

const FEATURES = [
  { icon: 'layers', title: 'كتالوج موحّد', text: 'كل منتج له اسم ووحدة قياس ثابتة، فالمقارنة بين الموردين دقيقة.' },
  { icon: 'pin', title: 'الأقرب لموقعك', text: 'رتّب الموردين حسب المسافة من موقع الشغل.' },
  { icon: 'chart', title: 'تحليل الأسعار', text: 'أرخص وأغلى ومتوسط سعر لكل منتج في نظرة واحدة.' },
  { icon: 'shield', title: 'موردين متراجعين', text: 'كل حساب وكل عرض بيتراجع من الإدارة قبل ما يظهر.' }
];

export default function Home() {
  useDocumentTitle('');
  const { user } = useAuth();
  const catalog = useCatalog();
  const live = useLiveItems(catalog ?? null);

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__inner">
          <div>
            <h1 id="hero-title">
              <span className="sr-only">اطلب مواد البناء من المورد لحد موقعك، بسعر واضح وتسليم موثّق</span>
              <span aria-hidden="true">
                اطلب <RotatingWord words={WORDS} />
                <br />
                من المورد لحد موقعك
              </span>
            </h1>
            <p className="hero__lead">
              وصلة بتجمع المقاولين وموردين مواد البناء في مصر. قارن الأسعار، اطلب، وتابع الطلب لحد ما البضاعة توصل ويتوقّع على استلامها.
            </p>
            <div className="btn-group">
              {user ? (
                <Link to={homePathFor(user)} className="btn btn-cta btn-lg">
                  افتح لوحة التحكم
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn btn-cta btn-lg">
                    إنشاء حساب مجاني
                  </Link>
                  <Link to="/products" className="btn btn-outline btn-lg">
                    اتفرج على المنتجات والأسعار
                  </Link>
                </>
              )}
            </div>
          </div>

          <JourneyCard />
        </div>
      </section>

      <PriceTicker items={live} />

      <div className="container">
        <div className="section home-search mobile-only">
          <HeaderSearch />
        </div>

        <div className="section">
          <ShopByCategory catalog={catalog} />
        </div>

        {!user || user.role === 'customer' ? (
          <div className="section">
            <PackagesTeaser user={user} />
          </div>
        ) : null}

        <div className="section">
          <QuickQuote items={live} signedIn={Boolean(user)} />
        </div>

        {!user || user.role === 'contractor' ? (
          <div className="section">
            <BoqBanner signedIn={Boolean(user)} />
          </div>
        ) : null}

        <section className="section" aria-labelledby="steps-title">
          <div className="lead-section">
            <h2 id="steps-title">الطلب من أوله لآخره في مكان واحد</h2>
            <p>من أول ما تقارن الأسعار لحد ما السواق يوقّع على الاستلام، كل خطوة متسجلة.</p>
          </div>
          <ol className="steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="steps__num">{(index + 1).toLocaleString('ar-EG')}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className="section">
          <InstallAppCard />
        </div>

        <section className="section" aria-label="مميزات وصلة">
          <div className="feature-grid">
            {FEATURES.map((feature) => (
              <div className="feature" key={feature.title}>
                <span className="feature__icon">
                  <Icon name={feature.icon} />
                </span>
                <div>
                  <h3 className="mb-0" style={{ fontSize: 'var(--fs-md)', color: 'var(--color-text)' }}>
                    {feature.title}
                  </h3>
                  <p className="muted small mb-0">{feature.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="section grid two">
          <div className="card role-panel">
            <h2>
              <Icon name="hardhat" size={22} />
              للمقاولين
            </h2>
            <ul className="check-list">
              <li><Icon name="check" size={16} />عروض معتمدة من موردين متراجعين</li>
              <li><Icon name="check" size={16} />ترتيب الموردين حسب المسافة من موقع الشغل</li>
              <li><Icon name="check" size={16} />تحديد مكان التسليم على الخريطة</li>
              <li><Icon name="check" size={16} />فاتورة على الكمية اللي وصلت فعلًا</li>
            </ul>
            {!user ? (
              <Link to="/register" className="btn btn-primary">
                سجّل كمقاول
              </Link>
            ) : null}
          </div>
          <div className="card role-panel">
            <h2>
              <Icon name="store" size={22} />
              للموردين
            </h2>
            <ul className="check-list">
              <li><Icon name="check" size={16} />اعرض منتجاتك من الكتالوج الموحّد بأسعارك</li>
              <li><Icon name="check" size={16} />استقبل طلبات المقاولين القريبين منك</li>
              <li><Icon name="check" size={16} />أكّد الطلب وحدد ميعاد التسليم</li>
              <li><Icon name="check" size={16} />اعرف الفاتورة النهائية أول ما البضاعة تتسلم</li>
            </ul>
            {!user ? (
              <Link to="/register" className="btn btn-outline">
                سجّل كمورد
              </Link>
            ) : null}
          </div>
        </section>
      </div>
      {!user ? <StickyCta /> : null}
    </>
  );
}
