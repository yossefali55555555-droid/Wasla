import { useEffect, useState } from 'react';
import { useReducedMotion } from './useReducedMotion.js';
import Icon from '../common/Icon.jsx';
import Money from '../common/Money.jsx';

const STAGE_MS = 3600;
const STAGES = ['قارن', 'المورد أكّد', 'في الطريق', 'اتسلم'];
const ROWS = [
  { name: 'مورد ١', price: 43200, km: 7.4 },
  { name: 'مورد ٢', price: 40950, km: 11.6, cheapest: true },
  { name: 'مورد ٣', price: 41800, km: 3.2, nearest: true }
];
const MAX = Math.max(...ROWS.map((r) => r.price));

/**
 * The hero's moving picture: one order going through Wasla, from comparing
 * prices to the signed delivery. Advances by itself; tap a stage to jump.
 * Illustrative numbers, not live data.
 */
export default function JourneyCard() {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState(0);
  const [paused, setPaused] = useState(false);
  const auto = !reduced && !paused;

  useEffect(() => {
    if (!auto) return undefined;
    const t = setTimeout(() => setStage((s) => (s + 1) % STAGES.length), STAGE_MS);
    return () => clearTimeout(t);
  }, [auto, stage]);

  return (
    <figure
      className={`journey${reduced ? ' is-still' : ''}`}
      aria-label="مثال لطلب على وصلة من المقارنة لحد التسليم"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="journey__head">
        <div>
          <p className="journey__title">حديد تسليح 16 مم</p>
          <p className="journey__sub">٥ طن لموقع في الشيخ زايد</p>
        </div>
        <span className="journey__live">
          <i aria-hidden="true" /> مثال
        </span>
      </div>

      <div className="journey__stage" key={stage}>
        {stage === 0 ? <Compare /> : null}
        {stage === 1 ? <Confirmed /> : null}
        {stage === 2 ? <OnTheWay /> : null}
        {stage === 3 ? <Delivered /> : null}
      </div>

      <div className="journey__tabs" role="tablist" aria-label="مراحل الطلب">
        {STAGES.map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={i === stage}
            className={`${i === stage ? 'active' : ''}${i < stage ? ' done' : ''}`}
            onClick={() => setStage(i)}
          >
            <span className="journey__bar">{i === stage && auto ? <span key={stage} style={{ animationDuration: `${STAGE_MS}ms` }} /> : null}</span>
            {label}
          </button>
        ))}
      </div>
    </figure>
  );
}

function Compare() {
  return (
    <div className="jr-compare">
      {ROWS.map((r, i) => (
        <div className={`jr-row${r.cheapest ? ' is-best' : ''}`} key={r.name} style={{ '--d': `${i * 140}ms` }}>
          <div className="jr-row__top">
            <span className="jr-row__name">
              {r.name}
              {r.cheapest ? (
                <span className="badge badge-cheapest jr-pop">
                  <Icon name="trendDown" size={13} /> الأرخص
                </span>
              ) : null}
              {r.nearest ? (
                <span className="badge badge-nearest jr-pop">
                  <Icon name="pin" size={13} /> الأقرب
                </span>
              ) : null}
            </span>
            <span className="jr-row__price">
              <Money value={r.price} />
            </span>
          </div>
          <span className="jr-row__bar">
            <span style={{ width: `${Math.round((r.price / MAX) * 100)}%` }} />
          </span>
          <span className="jr-row__meta">{r.km.toLocaleString('ar-EG')} كم من الموقع</span>
        </div>
      ))}
      <p className="jr-note">وفّرت <strong><Money value={(43200 - 40950) * 5} /></strong> على ٥ طن بالمقارنة</p>
    </div>
  );
}

function Confirmed() {
  return (
    <div className="jr-confirm">
      <span className="jr-stamp">
        <Icon name="checkCircle" size={22} /> اتأكد
      </span>
      <dl className="jr-facts">
        <div>
          <dt>ميعاد التسليم</dt>
          <dd>بكرة الصبح</dd>
        </div>
        <div>
          <dt>النقل</dt>
          <dd>نقل جامبو، سعر ثابت</dd>
        </div>
        <div>
          <dt>كود التسليم</dt>
          <dd className="jr-pin">
            {['٤', '٧', '١', '٩'].map((d, i) => (
              <span key={i} style={{ '--d': `${300 + i * 120}ms` }}>
                {d}
              </span>
            ))}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function OnTheWay() {
  return (
    <div className="jr-road">
      <div className="jr-road__ends">
        <span>
          <Icon name="store" size={18} /> المخزن
        </span>
        <span>
          <Icon name="pin" size={18} /> الموقع
        </span>
      </div>
      <div className="jr-road__track">
        <span className="jr-road__line" />
        <span className="jr-truck" style={{ animationDuration: `${STAGE_MS - 600}ms` }}>
          <Icon name="truck" size={26} />
        </span>
      </div>
      <p className="jr-note">السواق شحن البضاعة، وانت شايف مكانه على الخريطة لحد ما يوصل.</p>
    </div>
  );
}

function Delivered() {
  return (
    <div className="jr-done">
      <svg className="jr-sign" viewBox="0 0 220 60" aria-hidden="true">
        <path d="M8 42c18-26 30-30 34-16s-8 22 2 18 20-30 30-26-6 26 6 22 18-20 26-14 4 14 14 10 24-16 40-14 22 6 52 2" />
      </svg>
      <div className="jr-done__row">
        <span className="jr-check">
          <Icon name="check" size={20} />
        </span>
        <div>
          <strong>اتسلم بتوقيع السواق</strong>
          <p className="jr-note mb-0">الفاتورة على الكمية اللي وصلت فعلًا.</p>
        </div>
      </div>
      <div className="jr-total">
        <span>الفاتورة النهائية</span>
        <strong>
          <Money value={40950 * 5} />
        </strong>
      </div>
    </div>
  );
}
