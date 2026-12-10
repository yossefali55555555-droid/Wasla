import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Spinner } from '../../components/common/Feedback.jsx';
import Icon from '../../components/common/Icon.jsx';
import { formatMoney, formatQty } from '../../utils/format.js';
import { inviteUrl, whatsappUrl } from '../../utils/invite.js';
import FounderBadge from '../../components/offers/FounderBadge.jsx';
import { downloadBlob } from '../../utils/pdf.js';
import { readXlsxRows, readCsvRows, rowsToLines, parsePasted } from '../../utils/xlsxRead.js';
import { loadCatalog, contractorTemplate, readTemplate, boqLinesFromTemplate } from '../../utils/catalogSheets.js';
import Money from '../../components/common/Money.jsx';
import { takeHandoff, linesFromCalc, inferKind } from '../../utils/quantityCalc.js';
import WhatsappOrderButton from '../../components/common/WhatsappOrderButton.jsx';

const DRAFT_KEY = (user) => `wasla-boq-${user.id}`;
const CONF = {
  exact: { label: 'من النموذج', cls: 'ok', icon: 'checkCircle' },
  calc: { label: 'من الحاسبة', cls: 'ok', icon: 'checkCircle' },
  high: { label: 'متطابق', cls: 'ok', icon: 'checkCircle' },
  medium: { label: 'اتأكد منه', cls: 'check', icon: 'alert' },
  none: { label: 'مش لاقيينه', cls: 'none', icon: 'ban' },
  manual: { label: 'اخترته', cls: 'ok', icon: 'check' }
};

/** Bill of quantities: upload/paste → match to the catalog → three priced plans → cart. */
export default function BoqPage() {
  useDocumentTitle('المقايسة');
  const { user } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const isContractor = user.role === 'contractor';

  const [step, setStep] = useState('input'); // input | review | plans
  const [pasted, setPasted] = useState('');
  const [lines, setLines] = useState([]); // matched lines
  const [busy, setBusy] = useState('');
  const [otherFile, setOtherFile] = useState('');
  const [siteId, setSiteId] = useState('');
  const [classType, setClassType] = useState('');
  const [result, setResult] = useState(null);
  const [openPlan, setOpenPlan] = useState('cheapest');

  // Restore the last BOQ on this device.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY(user)) || 'null');
      if (saved && Array.isArray(saved.lines) && saved.lines.length) {
        setLines(saved.lines);
        setStep('review');
      }
    } catch {
      /* ignore */
    }
  }, [user]);
  useEffect(() => {
    try {
      if (lines.length) localStorage.setItem(DRAFT_KEY(user), JSON.stringify({ lines, savedAt: Date.now() }));
    } catch {
      /* ignore */
    }
  }, [lines, user]);

  const sites = (isContractor && user.sites) || [];
  const site = sites.find((s) => s.id === siteId);

  const downloadTemplate = async () => {
    setBusy('template');
    try {
      const catalog = await loadCatalog();
      if (!catalog.length) throw new Error('الكتالوج فاضي دلوقتي.');
      downloadBlob(contractorTemplate(catalog), 'wasla-boq-template.xlsx');
      toast.success(`اتنزّل النموذج وفيه ${formatQty(catalog.length)} منتج. اكتب الكمية قدام اللي محتاجه وارفعه هنا.`);
    } catch (err) {
      toast.error(err.message || 'مقدرناش نعمل النموذج.');
    } finally {
      setBusy('');
    }
  };

  const runMatch = async (raw) => {
    if (!raw.length) {
      toast.error('مش لاقيين بنود. اتأكد إن فيه عمود للبند وعمود للكمية، أو استخدم النموذج.');
      return;
    }
    if (raw.length > 300) {
      toast.error('أقصى ٣٠٠ بند في المقايسة الواحدة. قسّمها على أكتر من مرة.');
      return;
    }
    setBusy('match');
    try {
      const { lines: matched } = await api.post('/boq/match', { lines: raw });
      setLines(matched.map((l) => ({ ...l, chosen: l.match ? l.match.id : '' })));
      setResult(null);
      setStep('review');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const onFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    // PDFs and photos can't be read here: the team reads them on WhatsApp.
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf' || file.type.startsWith('image/')) {
      setOtherFile(file.name);
      return;
    }
    setBusy('match');
    try {
      const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
      // Our template: products come from the hidden code column, no guessing.
      const sheet = isCsv ? null : await readTemplate(file);
      if (sheet) {
        const { lines: fromTemplate, problems } = boqLinesFromTemplate(sheet, await loadCatalog());
        problems.slice(0, 3).forEach((p) => toast.error(`سطر ${formatQty(p.row)}${p.name ? ` (${p.name})` : ''}: ${p.message}`));
        if (!fromTemplate.length) {
          if (!problems.length) toast.error('مفيش ولا كمية مكتوبة في الملف. اكتب الكمية قدام المنتجات اللي محتاجها.');
          setBusy('');
          return;
        }
        setLines(fromTemplate);
        setResult(null);
        setStep('review');
        setBusy('');
        toast.success(`اتقرا ${formatQty(fromTemplate.length)} بند من النموذج.`);
        return;
      }
      const rows = isCsv ? readCsvRows(await file.text()) : await readXlsxRows(file);
      await runMatch(rowsToLines(rows));
    } catch (err) {
      toast.error(err.message || 'مقدرناش نقرا الملف.');
      setBusy('');
    }
  };

  const onPaste = () => runMatch(parsePasted(pasted));

  // Quantities sent from the public calculator replace any saved draft.
  useEffect(() => {
    const fromCalc = takeHandoff();
    if (!fromCalc) return;
    // Older handoffs carry names only: work out the material from the name.
    const withKinds = fromCalc.map((l) => ({ ...l, kind: l.kind || inferKind(l.name) }));
    if (!withKinds.every((l) => l.kind)) {
      runMatch(fromCalc);
      return;
    }
    setBusy('match');
    loadCatalog()
      .then((catalog) => {
        const matched = linesFromCalc(withKinds, catalog);
        setLines(matched);
        setResult(null);
        setStep('review');
        const missing = matched.filter((l) => !l.chosen).map((l) => l.text);
        if (missing.length) toast.info(`جبنا الكميات من الحاسبة. ${missing.join(' و')} مش موجود في الكتالوج لسه.`);
        else toast.success('جبنا الكميات من الحاسبة بوحدة كل منتج. راجعها واختار الفئة.');
      })
      .catch((err) => toast.error(err.message || 'مقدرناش نجيب الكتالوج.'))
      .finally(() => setBusy(''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (index, patch) => setLines((list) => list.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const remove = (index) => setLines((list) => list.filter((_, i) => i !== index));

  const ready = lines.filter((l) => l.chosen && l.quantity > 0);

  // Plans that pick the very same offers are shown as one card.
  const planGroups = useMemo(() => {
    const groups = [];
    (result?.plans || []).forEach((p) => {
      const sig = p.lines
        .map((l) => `${l.masterItemId}:${l.offerId}`)
        .sort()
        .join('|');
      const same = groups.find((g) => g.sig === sig);
      if (same) {
        same.titles.push(p.title);
        same.ids.push(p.id);
      } else groups.push({ sig, plan: p, titles: [p.title], ids: [p.id] });
    });
    return groups;
  }, [result]);

  // Send the plan to the owner / engineer on WhatsApp, with the user's invite link.
  const shareOnWhatsApp = async (plan) => {
    // Open the window first (inside the click) so phones don't block it.
    const win = window.open('', '_blank');
    let link = `${window.location.origin}/prices`;
    try {
      const { code } = await api.get('/auth/invite');
      if (code) link = inviteUrl(code);
    } catch {
      /* the public prices link is fine */
    }
    const shown = plan.lines.slice(0, 25);
    const text = [
      `مقايسة متسعّرة على وصلة: خطة «${plan.title}»`,
      `الإجمالي: ${formatMoney(plan.total)} من ${formatQty(plan.supplierCount)} ${plan.supplierCount === 1 ? 'مورد' : 'موردين'}`,
      '',
      ...shown.map((l) => `• ${l.itemName}: ${formatQty(l.quantity)} ${l.unit} × ${formatMoney(l.unitPrice)} = ${formatMoney(l.total)} (${l.supplier.company || l.supplier.name})`),
      plan.lines.length > shown.length ? `و${formatQty(plan.lines.length - shown.length)} بند تاني.` : '',
      '',
      'الأسعار من عروض الموردين النهارده، ومن غير مصاريف النقل.',
      `سعّر مقايستك انت كمان: ${link}`
    ]
      .filter((x, i, arr) => x !== '' || arr[i - 1] !== '')
      .join('\n');
    const url = whatsappUrl(text);
    if (win) win.location.href = url;
    else window.location.href = url;
  };
  const counts = useMemo(
    () => ({
      high: lines.filter((l) => l.chosen && ['exact', 'calc', 'high', 'manual'].includes(l.confidence)).length,
      check: lines.filter((l) => l.chosen && l.confidence === 'medium').length,
      none: lines.filter((l) => !l.chosen).length
    }),
    [lines]
  );

  const price = async () => {
    if (!ready.length) {
      toast.error('اختار المنتج المطابق لبند واحد على الأقل.');
      return;
    }
    setBusy('price');
    try {
      const data = await api.post('/boq/price', {
        lines: ready.map((l) => ({ masterItemId: l.chosen, quantity: l.quantity, text: l.text })),
        ...(site ? { location: site.location } : {}),
        ...(classType ? { classType } : {})
      });
      setResult(data);
      setOpenPlan(data.plans[0]?.id || 'cheapest');
      setStep('plans');
      setTimeout(() => document.getElementById('boq-plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const toCart = (plan) => {
    let full = 0;
    plan.lines.forEach((l) => {
      const r = cart.add(
        {
          id: l.offerId,
          itemName: l.itemName,
          unit: l.unit,
          price: l.unitPrice,
          classType: l.classType,
          material: l.material,
          categoryName: '',
          supplier: { id: l.supplier.id, name: l.supplier.name, company: l.supplier.company }
        },
        l.quantity
      );
      if (r === 'full') full += 1;
    });
    if (full) toast.error(`${formatQty(full)} بند مدخلوش: السلة فيها ٣٠ منتج من نفس المورد.`);
    toast.success(`اتحط ${formatQty(plan.lines.length - full)} بند في السلة، مقسّمين على ${formatQty(plan.supplierCount)} مورد.`);
    navigate('/contractor/cart');
  };

  const startOver = () => {
    setLines([]);
    setResult(null);
    setPasted('');
    setStep('input');
    try {
      localStorage.removeItem(DRAFT_KEY(user));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="container boq-page">
      <div className="page-header">
        <div>
          <h1>المقايسة</h1>
          <p>ارفع قايمة البنود اللي محتاجها مرة واحدة، ووصلة تجيبلك أرخص طريقة تشتريها بيها من الموردين.</p>
        </div>
        {lines.length ? (
          <button type="button" className="btn btn-outline" onClick={startOver}>
            <Icon name="refresh" size={18} /> مقايسة جديدة
          </button>
        ) : null}
      </div>

      <ol className="boq-steps" aria-label="الخطوات">
        <li className={step === 'input' ? 'current' : 'done'}>
          <span>١</span> البنود
        </li>
        <li className={step === 'review' ? 'current' : step === 'plans' ? 'done' : ''}>
          <span>٢</span> راجع المطابقة
        </li>
        <li className={step === 'plans' ? 'current' : ''}>
          <span>٣</span> اختار طريقة الشراء
        </li>
      </ol>

      {!isContractor ? (
        <div className="alert alert-info mb-4">
          <Icon name="info" size={18} />
          <span>انت داخل كأدمن: تقدر تجرّب المقايسة وتشوف الأسعار، بس الإضافة للسلة والطلب للمقاولين بس.</span>
        </div>
      ) : null}

      {step === 'input' ? (
        <div className="grid two boq-input">
          <section className="card">
            <h2>
              <Icon name="download" size={20} /> ١. نزّل النموذج واملاه
            </h2>
            <p className="muted">ملف Excel فيه كل منتجات وصلة جاهزة بأسمائها ووحداتها. انت بس تكتب الكمية قدام اللي محتاجه، في الخانات الصفرا.</p>
            <button type="button" className="btn btn-outline btn-block" onClick={downloadTemplate} disabled={Boolean(busy)} data-testid="boq-template">
              {busy === 'template' ? <Spinner small /> : <Icon name="download" size={18} />} نزّل نموذج المقايسة (Excel)
            </button>
            <hr className="boq-or" />
            <h2>
              <Icon name="plusSquare" size={20} /> ٢. ارفع الملف
            </h2>
            <p className="muted">ارفع النموذج بعد ما تملاه. ولو عندك مقايسة جاهزة من مهندس بشكل تاني، ارفعها ووصلة هتطابق بنودها على الكتالوج وتسألك على اللي مش متأكدة منه.</p>
            <input ref={fileRef} type="file" accept=".xlsx,.csv,.pdf,image/*,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/pdf" className="sr-only" onChange={onFile} data-testid="boq-file" aria-label="ارفع ملف المقايسة" />
            <button type="button" className="btn btn-cta btn-lg btn-block" onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>
              {busy === 'match' ? <Spinner small /> : <Icon name="plusSquare" size={20} />} ارفع ملف المقايسة
            </button>
            <div className={`boq-other${otherFile ? ' boq-other--active' : ''}`} data-testid="boq-other">
              {otherFile ? (
                <p className="mb-0">
                  الملف <strong>«{otherFile}»</strong> PDF أو صورة، وده فريق وصلة بيقراه بنفسه. ابعته على واتساب، وهنرجعلك بأسعار البنود من الموردين.
                </p>
              ) : (
                <p className="mb-0 small">
                  المقايسة عندك <strong>PDF أو صورة</strong>؟ ابعتها لفريق وصلة على واتساب، وهنطابق البنود ونرجعلك بالأسعار.
                </p>
              )}
              <WhatsappOrderButton
                source="boq-file"
                alwaysCode
                label="ابعت المقايسة على واتساب"
                className={`btn btn-success ${otherFile ? '' : 'btn-sm'}`}
                intro={'السلام عليكم 👋\nعندي مقايسة وعايز أسعارها من *وصلة*'}
                tail={'📎 هبعتلكم ملف المقايسة (PDF أو صورة) في الرسالة الجاية.'}
              />
              {otherFile ? <span className="xsmall muted">بعد ما الشات يفتح، ابعت الرسالة، وبعدها دوس 📎 وابعت الملف.</span> : null}
            </div>
          </section>
          <section className="card">
            <h2>
              <Icon name="clipboard" size={20} /> أو الزق القايمة هنا
            </h2>
            <p className="muted">كل بند في سطر، والكمية والوحدة في آخره. ممكن تنسخها من واتساب أو من Excel.</p>
            <label htmlFor="boq-paste" className="sr-only">
              البنود
            </label>
            <textarea
              id="boq-paste"
              className="textarea"
              rows={9}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder={'حديد تسليح 12 مم 20 طن\nأسمنت بورتلاندي 300 شيكارة\nرمل 50 م3'}
              data-testid="boq-paste"
            />
            <button type="button" className="btn btn-primary btn-block mt-3" onClick={onPaste} disabled={Boolean(busy) || !pasted.trim()} data-testid="boq-paste-go">
              {busy === 'match' ? <Spinner small /> : <Icon name="search" size={18} />} افهم القايمة
            </button>
          </section>
        </div>
      ) : null}

      {step !== 'input' && lines.length ? (
        <section className="card" data-testid="boq-review">
          <div className="row-between">
            <h2 className="mb-0">راجع البنود ({formatQty(lines.length)})</h2>
            <div className="boq-counts small">
              <span className="conf ok">
                <Icon name="checkCircle" size={14} /> {formatQty(counts.high)} متطابق
              </span>
              {counts.check ? (
                <span className="conf check">
                  <Icon name="alert" size={14} /> {formatQty(counts.check)} اتأكد منه
                </span>
              ) : null}
              {counts.none ? (
                <span className="conf none">
                  <Icon name="ban" size={14} /> {formatQty(counts.none)} مش لاقيينه
                </span>
              ) : null}
            </div>
          </div>
          <p className="muted small">البنود اللي عليها «اتأكد منه» اختار لها المنتج الصح من القايمة. اللي «مش لاقيينه» مش في كتالوج وصلة دلوقتي.</p>
          <div className="table-wrap">
            <table className="table boq-table">
              <thead>
                <tr>
                  <th>البند زي ما كتبته</th>
                  <th>المنتج في وصلة</th>
                  <th>الكمية</th>
                  <th>
                    <span className="sr-only">شيل</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const options = [l.match, ...(l.alternatives || [])].filter(Boolean).filter((o, k, arr) => arr.findIndex((x) => x.id === o.id) === k);
                  const chosenItem = options.find((o) => o.id === l.chosen);
                  const conf = CONF[l.chosen ? l.confidence : 'none'] || CONF.none;
                  const unitDiffers = chosenItem && l.unit && !sameUnit(l.unit, chosenItem.unit);
                  return (
                    <tr key={`${l.index}-${i}`} className={`conf-row ${conf.cls}`}>
                      <td>
                        <strong>{l.text}</strong>
                        {l.note ? <div className="xsmall muted">{l.note}</div> : null}
                        <div className={`conf ${conf.cls} xsmall`}>
                          <Icon name={conf.icon} size={13} /> {conf.label}
                        </div>
                      </td>
                      <td>
                        {l.confidence === 'exact' ? (
                          <span>
                            {l.match.name} <span className="muted small">({l.match.unit})</span>
                          </span>
                        ) : options.length ? (
                          <select
                            className="select"
                            value={l.chosen}
                            onChange={(e) => update(i, { chosen: e.target.value, confidence: e.target.value ? 'manual' : l.confidence })}
                            aria-label={`المنتج المطابق لـ ${l.text}`}
                          >
                            <option value="">— مش ده / شيله من الحساب —</option>
                            {options.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name} ({o.unit})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="muted small">مفيش منتج قريب في الكتالوج</span>
                        )}
                        {unitDiffers ? (
                          <div className="xsmall text-danger mt-1">
                            انت كاتب «{l.unit}» والمنتج بيتباع بالـ«{chosenItem.unit}». اتأكد من الكمية.
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <div className="boq-qty">
                          <input
                            className="input ltr"
                            inputMode="decimal"
                            value={l.quantity}
                            onChange={(e) => update(i, { quantity: Number(String(e.target.value).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))) || 0 })}
                            aria-label={`كمية ${l.text}`}
                          />
                          <span className="small muted">{chosenItem ? chosenItem.unit : l.unit}</span>
                        </div>
                      </td>
                      <td>
                        <button type="button" className="btn btn-outline btn-sm icon-only" onClick={() => remove(i)} aria-label={`شيل ${l.text}`}>
                          <Icon name="trash" size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="boq-options">
            {sites.length ? (
              <div className="field mb-0">
                <label htmlFor="boq-site">موقع المشروع (عشان «الأقرب»)</label>
                <select id="boq-site" className="select" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                  <option value="">من غير موقع</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="field mb-0">
              <label htmlFor="boq-class">الفئة</label>
              <select id="boq-class" className="select" value={classType} onChange={(e) => setClassType(e.target.value)}>
                <option value="">أي فئة</option>
                <option value="A">فئة A بس</option>
                <option value="B">فئة B بس</option>
                <option value="C">فئة C بس</option>
              </select>
            </div>
            <button type="button" className="btn btn-cta btn-lg" onClick={price} disabled={Boolean(busy) || !ready.length} data-testid="boq-price">
              {busy === 'price' ? <Spinner small /> : <Icon name="banknote" size={20} />} احسب الأسعار ({formatQty(ready.length)} بند)
            </button>
          </div>
        </section>
      ) : null}

      {step === 'plans' && result ? (
        <section id="boq-plans" className="section" data-testid="boq-plans">
          <h2>اختار طريقة الشراء</h2>
          {result.plans.length === 0 ? (
            <div className="alert alert-warning">
              <Icon name="alert" size={18} /> مفيش موردين عندهم البنود دي دلوقتي{classType ? ` في فئة ${classType}` : ''}.
            </div>
          ) : (
            <div className={`boq-plan-grid ${planGroups.length === 1 ? 'is-single' : ''}`}>
              {planGroups.map((g) => {
                const p = g.plan;
                const merged = g.titles.length > 1;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`card boq-plan ${g.ids.includes(openPlan) ? 'selected' : ''}`}
                    onClick={() => setOpenPlan(p.id)}
                    aria-pressed={g.ids.includes(openPlan)}
                    data-testid={`plan-${p.id}`}
                  >
                    <span className="boq-plan__title">{g.titles.join(' و')}</span>
                    <span className="boq-plan__total"><Money value={p.total} words /></span>
                    <span className="small">
                      {formatQty(p.supplierCount)} {p.supplierCount === 1 ? 'مورد' : 'موردين'}
                      {p.maxDistanceKm !== null ? `، أبعد مورد ${formatQty(Math.round(p.maxDistanceKm))} كم` : ''}
                    </span>
                    <span className="xsmall muted">
                      {planGroups.length === 1 && merged
                        ? p.supplierCount === 1
                          ? 'مورد واحد بس عنده البنود دي، فكل الطرق طلعت نفس النتيجة.'
                          : 'كل الطرق طلعت نفس النتيجة: نفس الموردين ونفس السعر.'
                        : merged
                          ? 'الطريقتين طلعوا نفس النتيجة بالظبط.'
                          : p.description}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {result.missing.length ? (
            <div className="alert alert-warning mt-3">
              <Icon name="alert" size={18} />
              <span>مفيش مورد عنده دلوقتي: {result.missing.map((m) => m.text).join('، ')}. اتشالوا من الحساب.</span>
            </div>
          ) : null}

          {result.plans
            .filter((p) => p.id === openPlan)
            .map((p) => (
              <div className="card mt-3" key={p.id}>
                <div className="row-between">
                  <h3 className="mb-0">تفاصيل «{(planGroups.find((g) => g.ids.includes(p.id))?.titles || [p.title]).join(' و')}»</h3>
                  <div className="btn-group">
                    <button type="button" className="btn btn-outline" onClick={() => shareOnWhatsApp(p)} data-testid="boq-share">
                      <Icon name="send" size={18} /> ابعتها على واتساب
                    </button>
                    {isContractor ? (
                      <WhatsappOrderButton
                        source="boq"
                        className="btn btn-success"
                        lines={p.lines.map((l) => ({ name: `${l.itemName} (${l.supplier.company || l.supplier.name})`, quantity: l.quantity, unit: l.unit, offerId: l.offerId }))}
                        location={site?.location || null}
                      />
                    ) : null}
                    {isContractor ? (
                      <button type="button" className="btn btn-cta" onClick={() => toCart(p)} data-testid="boq-to-cart">
                        <Icon name="cart" size={18} /> حطها في السلة
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="table-wrap mt-3">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>البند</th>
                        <th>المورد</th>
                        <th className="num">السعر</th>
                        <th className="num">الكمية</th>
                        <th className="num">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.lines.map((l) => (
                        <tr key={l.masterItemId}>
                          <td>
                            <strong>{l.itemName}</strong>
                            <div className="xsmall muted">
                              فئة {l.classType}
                              {l.material ? `، ${l.material}` : ''}
                            </div>
                          </td>
                          <td>
                            {l.supplier.company || l.supplier.name}
                            <FounderBadge show={l.supplier.founder} compact />
                            {l.distanceKm !== null ? <div className="xsmall muted">{formatQty(l.distanceKm)} كم</div> : null}
                          </td>
                          <td className="num">
                            <Money value={l.unitPrice} /> / {l.unit}
                          </td>
                          <td className="num">
                            {formatQty(l.quantity)} {l.unit}
                          </td>
                          <td className="num"><Money value={l.total} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="xsmall muted mt-3 mb-0">الأسعار دي أسعار عروض الموردين دلوقتي، وبتتثبت على الطلب لما تبعته. مصاريف النقل مش محسوبة.</p>
              </div>
            ))}
          {isContractor ? (
            <p className="small mt-3">
              بعد ما تحطها في السلة، كل مورد بيتبعتله طلب لوحده من <Link to="/contractor/cart">السلة</Link>.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function sameUnit(a, b) {
  const n = (u) =>
    String(u || '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/³|3/g, '3')
      .replace(/²|2/g, '2')
      .replace(/\s+/g, '')
      .replace(/^ال/, '');
  return n(a) === n(b) || n(a).startsWith(n(b)) || n(b).startsWith(n(a));
}
