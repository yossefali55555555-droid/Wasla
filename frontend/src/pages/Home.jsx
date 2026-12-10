import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Icon from '../components/common/Icon.jsx';
import { InstallAppCard } from '../components/common/InstallApp.jsx';
import { homePathFor } from '../utils/format.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import Money from '../components/common/Money.jsx';

// Illustrative sample for the hero sheet (not live data).
const SAMPLE = {
  item: 'حديد تسليح 16 مم',
  unit: 'طن',
  rows: [
    { supplier: 'مخازن النيل للحديد', price: 41800, km: 3.2, badge: 'nearest' },
    { supplier: 'الشروق للتوريدات', price: 40950, km: 11.6, badge: 'cheapest' },
    { supplier: 'حديد الدلتا', price: 43200, km: 7.4 }
  ]
};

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
  const max = Math.max(...SAMPLE.rows.map((r) => r.price));
  const min = Math.min(...SAMPLE.rows.map((r) => r.price));

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__inner">
          <div>
            <h1 id="hero-title">مواد البناء من المورد للموقع، بسعر واضح وتسليم موثّق</h1>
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

          <figure className="sheet" aria-label={`مثال لمقارنة أسعار ${SAMPLE.item}`}>
            <div className="sheet__head">
              <div>
                <p className="sheet__title">{SAMPLE.item}</p>
                <p className="sheet__sub">سعر ال{SAMPLE.unit} من 3 موردين قريبين</p>
              </div>
              <span className="badge badge-class">فئة A</span>
            </div>
            {SAMPLE.rows.map((row) => (
              <div className="sheet__row" key={row.supplier}>
                <div>
                  <div className="sheet__supplier">
                    {row.supplier}
                    {row.badge === 'cheapest' ? (
                      <span className="badge badge-cheapest">
                        <Icon name="trendDown" size={14} />
                        الأرخص
                      </span>
                    ) : null}
                    {row.badge === 'nearest' ? (
                      <span className="badge badge-nearest">
                        <Icon name="pin" size={14} />
                        الأقرب
                      </span>
                    ) : null}
                  </div>
                  <div className="sheet__meta">
                    <Icon name="pin" size={13} />
                    {row.km.toLocaleString('ar-EG')} كم من الموقع
                  </div>
                </div>
                <div className="sheet__price"><Money value={row.price} /></div>
                <div className="sheet__bar" aria-hidden="true">
                  <span className={row.price === min ? 'cheap' : ''} style={{ width: `${Math.round((row.price / max) * 100)}%` }} />
                </div>
              </div>
            ))}
            <figcaption className="sheet__foot">
              <span>متوسط السعر <Money value={Math.round(SAMPLE.rows.reduce((s, r) => s + r.price, 0) / SAMPLE.rows.length)} /></span>
              <span>مثال توضيحي</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <div className="container">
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
    </>
  );
}
