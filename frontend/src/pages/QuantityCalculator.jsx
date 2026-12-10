import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useAuth } from '../context/AuthContext.jsx';
import Icon from '../components/common/Icon.jsx';
import Money from '../components/common/Money.jsx';
import WhatsappOrderButton from '../components/common/WhatsappOrderButton.jsx';
import { formatQty } from '../utils/format.js';
import {
  SYSTEMS,
  WALLS,
  DEFAULT_ASSUMPTIONS,
  estimate,
  suggestedWallArea,
  toBoqLines,
  saveHandoff,
  PACKAGES,
  packageEstimate,
  costRange
} from '../utils/quantityCalc.js';

const DESCRIPTION = 'احسب ببلاش كام طن حديد وكام طن أسمنت ورمل وزلط وطوب محتاجهم لدور أو عمارة، من المساحة وعدد الأدوار.';

function readUrl() {
  const p = new URLSearchParams(window.location.search);
  return {
    area: p.get('area') || '',
    floors: p.get('floors') || '1',
    system: SYSTEMS[p.get('system')] ? p.get('system') : 'beams',
    walls: p.get('walls') !== '0',
    wallThickness: WALLS[p.get('wt')] ? p.get('wt') : '12',
    wallArea: p.get('wa') || ''
  };
}

/** Public quantity calculator: no sign-in, shareable link, hands off to the BOQ. */
export default function QuantityCalculator() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(readUrl);
  const [wallTouched, setWallTouched] = useState(() => Boolean(readUrl().wallArea));
  const [prices, setPrices] = useState(null);
  const [copied, setCopied] = useState(false);
  useDocumentTitle('حاسبة كميات مواد البناء');

  useEffect(() => {
    const meta = document.querySelector('meta[name="description"]');
    const before = meta?.getAttribute('content');
    meta?.setAttribute('content', DESCRIPTION);
    return () => {
      if (meta && before) meta.setAttribute('content', before);
    };
  }, []);

  // Today's prices are a bonus: the calculator works without them.
  useEffect(() => {
    let alive = true;
    api
      .get('/public/prices')
      .then((d) => alive && setPrices(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const wallArea = wallTouched ? form.wallArea : String(suggestedWallArea(form.area, form.floors) || '');
  const result = useMemo(() => estimate({ ...form, wallArea }), [form, wallArea]);

  // Keep the link shareable: the address always reproduces this estimate.
  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (form.area) p.set('area', form.area);
    if (form.floors && form.floors !== '1') p.set('floors', form.floors);
    if (form.system !== 'beams') p.set('system', form.system);
    if (!form.walls) p.set('walls', '0');
    if (form.walls && form.wallThickness !== '12') p.set('wt', form.wallThickness);
    if (form.walls && wallTouched && form.wallArea) p.set('wa', form.wallArea);
    return p.toString();
  }, [form, wallTouched]);
  useEffect(() => {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, [query]);

  const shareUrl = `${window.location.origin}/calculator${query ? `?${query}` : ''}`;
  const shareText = result
    ? `حسبة كميات لـ ${formatQty(result.totalArea)} م² (${formatQty(Number(form.floors))} دور) على وصلة:\n` +
      `حديد ${formatQty(result.steelT)} طن، أسمنت ${formatQty(result.cementT)} طن، رمل ${formatQty(result.sand)} م³، زلط ${formatQty(result.gravel)} م³` +
      (result.bricks ? `، طوب ${formatQty(result.bricks)} طوبة` : '') +
      `\n${shareUrl}`
    : `احسب كميات الحديد والأسمنت لعمارتك على وصلة:\n${shareUrl}`;

  const cost = useMemo(() => costRange(prices, result), [prices, result]);

  const pickPackage = (pkg) => {
    setWallTouched(false);
    setForm((f) => ({ ...f, ...pkg.input, wallArea: '' }));
    document.getElementById('calc-input-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const order = () => {
    saveHandoff(toBoqLines(result));
    if (user?.role === 'contractor') navigate('/contractor/boq');
    else if (user?.role === 'admin') navigate('/admin/boq');
    else navigate('/register?role=contractor');
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  const tiles = result
    ? [
        { label: 'حديد تسليح', value: result.steelT, unit: 'طن', key: 'steel' },
        { label: 'أسمنت', value: result.cementT, unit: 'طن', hint: `${formatQty(result.cementBags)} شكارة`, key: 'cement' },
        { label: 'رمل', value: result.sand, unit: 'م³', key: 'sand' },
        { label: 'زلط', value: result.gravel, unit: 'م³', key: 'gravel' },
        ...(result.bricks ? [{ label: 'طوب أحمر', value: result.bricks, unit: 'طوبة', key: 'bricks' }] : []),
        { label: 'خرسانة مسلحة', value: result.concrete, unit: 'م³', hint: 'للعلم', key: 'concrete', quiet: true }
      ]
    : [];

  return (
    <div className="container stack calc-page" data-testid="quantity-calculator">
      <header className="prices-hero">
        <div>
          <h1>حاسبة كميات مواد البناء</h1>
          <p className="muted mb-0">اكتب مساحة الدور وعدد الأدوار، واعرف تقريباً هتحتاج كام طن حديد وأسمنت ورمل وزلط وطوب.</p>
        </div>
      </header>

      <section className="calc-packages" aria-labelledby="calc-pkg-title">
        <h2 id="calc-pkg-title" className="h3 mb-0">باقات جاهزة</h2>
        <p className="small muted mb-0">اختار أقرب باقة لشغلك، وعدّل المساحة والأدوار بعدها.</p>
        <div className="calc-packages__list">
          {PACKAGES.map((pkg) => {
            const r = packageEstimate(pkg);
            const c = costRange(prices, r);
            const activePkg = form.area === pkg.input.area && form.floors === pkg.input.floors && form.walls === pkg.input.walls && !wallTouched;
            return (
              <button key={pkg.id} type="button" className={`calc-package${activePkg ? ' is-active' : ''}`} onClick={() => pickPackage(pkg)} aria-pressed={activePkg} data-testid={`pkg-${pkg.id}`}>
                <strong>{pkg.name}</strong>
                <span className="xsmall muted">{pkg.desc}</span>
                {r ? (
                  <span className="small">
                    {formatQty(r.steelT)} طن حديد، {formatQty(r.cementBags)} شكارة أسمنت
                    {r.bricks ? `، ${formatQty(Math.round(r.bricks / 1000))} ألف طوبة` : ''}
                  </span>
                ) : null}
                {c ? (
                  <span className="calc-package__cost">
                    <span className="xsmall muted">{c.what} بأسعار النهارده</span>
                    <span className="nowrap"><Money value={c.min} /> – <Money value={c.max} /></span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <div className="calc-layout">
        <section className="card calc-form" aria-labelledby="calc-input-title">
          <h2 id="calc-input-title" className="h3">المبنى</h2>
          <div className="calc-row">
            <div className="field">
              <label className="label" htmlFor="calc-area">مساحة الدور (م²)</label>
              <input
                id="calc-area"
                className="input"
                inputMode="decimal"
                placeholder="مثلاً ٢٠٠"
                value={form.area}
                onChange={(e) => set({ area: e.target.value })}
                data-testid="calc-area"
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="calc-floors">عدد الأدوار</label>
              <input
                id="calc-floors"
                className="input"
                inputMode="numeric"
                value={form.floors}
                onChange={(e) => set({ floors: e.target.value })}
                data-testid="calc-floors"
              />
            </div>
          </div>

          <div className="field">
            <span className="label">نظام السقف</span>
            <div className="segmented calc-seg" role="radiogroup" aria-label="نظام السقف">
              {Object.entries(SYSTEMS).map(([key, s]) => (
                <button key={key} type="button" role="radio" aria-checked={form.system === key} className={form.system === key ? 'active' : ''} onClick={() => set({ system: key })}>
                  {s.label}
                </button>
              ))}
            </div>
            <span className="field-hint">فلات سلاب يعني سقف من غير كمرات ساقطة.</span>
          </div>

          <label className="calc-check">
            <input type="checkbox" checked={form.walls} onChange={(e) => set({ walls: e.target.checked })} />
            <span>احسب طوب المباني كمان</span>
          </label>

          {form.walls ? (
            <>
              <div className="field">
                <span className="label">سُمك الحيطة</span>
                <div className="segmented calc-seg" role="radiogroup" aria-label="سمك الحيطة">
                  {Object.entries(WALLS).map(([key, w]) => (
                    <button key={key} type="button" role="radio" aria-checked={form.wallThickness === key} className={form.wallThickness === key ? 'active' : ''} onClick={() => set({ wallThickness: key })}>
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label className="label" htmlFor="calc-walls">مساحة الحوائط (م²)</label>
                <input
                  id="calc-walls"
                  className="input"
                  inputMode="decimal"
                  value={wallArea}
                  onChange={(e) => {
                    setWallTouched(true);
                    set({ wallArea: e.target.value });
                  }}
                />
                <span className="field-hint">
                  {wallTouched ? (
                    <button type="button" className="link-btn" onClick={() => setWallTouched(false)}>
                      رجّعها للتقدير التلقائي
                    </button>
                  ) : (
                    'تقدير تلقائي من المساحة. لو معاك الرقم من الرسومات اكتبه.'
                  )}
                </span>
              </div>
            </>
          ) : null}
        </section>

        <section className="card calc-result" aria-live="polite" aria-labelledby="calc-result-title">
          <h2 id="calc-result-title" className="h3">
            {result ? `لإجمالي ${formatQty(result.totalArea)} م² هتحتاج تقريباً` : 'النتيجة'}
          </h2>
          {result ? (
            <>
              <div className="calc-tiles">
                {tiles.map((t) => (
                  <div key={t.key} className={`stat-tile${t.quiet ? ' calc-tile--quiet' : ''}`} data-testid={`calc-${t.key}`}>
                    <span className="stat-tile__label">{t.label}</span>
                    <span className="stat-tile__value">
                      {formatQty(t.value)} <small>{t.unit}</small>
                    </span>
                    {t.hint ? <span className="xsmall muted">{t.hint}</span> : null}
                  </div>
                ))}
              </div>

              {cost ? (
                <div className="calc-cost">
                  <span className="small muted">تكلفة {cost.what} بأسعار النهارده على وصلة</span>
                  <span className="calc-cost__range">
                    <Money value={cost.min} /> <span className="muted">إلى</span> <Money value={cost.max} />
                  </span>
                  <Link to="/prices" className="xsmall">شوف الأسعار</Link>
                </div>
              ) : null}

              <div className="btn-group">
                <button type="button" className="btn btn-cta" onClick={order} data-testid="calc-order">
                  <Icon name="cart" size={18} /> {user?.role === 'contractor' || user?.role === 'admin' ? 'قارن أسعار الكميات دي' : 'سجّل وقارن أسعار الكميات دي'}
                </button>
                <WhatsappOrderButton source="calculator" lines={toBoqLines(result).map((l) => ({ name: l.name, quantity: l.quantity, unit: l.unit }))} />
                <a className="btn btn-outline" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
                  <Icon name="send" size={18} /> ابعتها لحد
                </a>
                <button type="button" className="btn btn-outline" onClick={copy}>
                  <Icon name={copied ? 'check' : 'share'} size={18} /> {copied ? 'اتنسخ' : 'انسخ اللينك'}
                </button>
              </div>
            </>
          ) : (
            <p className="muted mb-0">اكتب مساحة الدور (من ١٠ لـ ٢٠٬٠٠٠ م²) وعدد الأدوار (من ١ لـ ٤٠).</p>
          )}
        </section>
      </div>

      <details className="card calc-assumptions">
        <summary>الحسبة دي ماشية على إيه؟</summary>
        <ul className="small">
          <li>الهيكل الخرساني بس للأدوار (أعمدة وكمرات وبلاطات)، من غير الأساسات لأنها بتفرق جداً حسب التربة.</li>
          <li>
            خرسانة لكل م² من الدور: {formatQty(SYSTEMS.beams.concretePerM2)} م³ للبلاطات والكمرات، و{formatQty(SYSTEMS.flat.concretePerM2)} م³ للفلات سلاب.
          </li>
          <li>
            حديد لكل م³ خرسانة: {formatQty(SYSTEMS.beams.steelPerM3)} كجم للبلاطات والكمرات، و{formatQty(SYSTEMS.flat.steelPerM3)} كجم للفلات سلاب.
          </li>
          <li>
            لكل م³ خرسانة: {formatQty(DEFAULT_ASSUMPTIONS.cementPerM3Concrete)} كجم أسمنت (٧ شكاير)، و{formatQty(DEFAULT_ASSUMPTIONS.sandPerM3Concrete)} م³ رمل، و
            {formatQty(DEFAULT_ASSUMPTIONS.gravelPerM3Concrete)} م³ زلط.
          </li>
          <li>
            الطوب مقاس ٢٥×١٢×٦: {formatQty(WALLS[12].bricksPerM2)} طوبة للمتر في الحيطة النص طوبة، و{formatQty(WALLS[25].bricksPerM2)} في الحيطة الطوبة. المونة{' '}
            {formatQty(DEFAULT_ASSUMPTIONS.cementPerM3Mortar)} كجم أسمنت لكل م³ رمل.
          </li>
          <li>زيادة {formatQty(DEFAULT_ASSUMPTIONS.waste)}٪ هالك على الحديد والأسمنت والطوب.</li>
        </ul>
        <p className="xsmall muted mb-0">ده تقدير للتخطيط والميزانية. الرسومات الإنشائية وحسبة المهندس هي المرجع، والحديد بيتقسم على الأقطار حسب الرسومات.</p>
      </details>
    </div>
  );
}
