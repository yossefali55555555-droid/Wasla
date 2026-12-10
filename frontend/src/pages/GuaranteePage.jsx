import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import Icon from '../components/common/Icon.jsx';

/**
 * "ضمان وصلة": the promises the delivery flow already enforces, written once
 * in plain words. Nothing here is new policy: every line matches how orders
 * work today (invoice on the counted quantity, signed receipt, rating).
 */
const STEPS = [
  {
    icon: 'clipboard',
    title: 'بتشوف السعر والنقل قبل ما تطلب',
    body: 'كل مورد بسعره وماركته وميعاد تسليمه وتقدير للنقل. سعر البضاعة بيتثبت على طلبك لحظة ما تبعته. والنقل المورد بيحدده وهو بيأكد، ولو طلع أعلى من التقدير اللي شفته تقدر تلغي قبل الاستلام.'
  },
  {
    icon: 'truck',
    title: 'بتعدّ البضاعة وهي بتنزل',
    body: 'يوم التسليم بتعدّ الكمية في الموقع وتكتب اللي استلمته فعلًا. السواق بيوقّع، ولو فيه عجز بتصوّر البون أو الحمولة عشان يتثبت، وبيتسجل المكان والوقت.'
  },
  {
    icon: 'banknote',
    title: 'بتدفع على اللي استلمته بس',
    body: 'الفاتورة النهائية بتتحسب على الكمية اللي اتعدّت ووقّعت عليها، مش اللي كانت في الطلب. لو جالك ٩ طن بدل ١٠، بتدفع ٩.'
  },
  {
    icon: 'shield',
    title: 'سجل الاستلام محفوظ ومختوم',
    body: 'محضر الاستلام بالتوقيع والصورة بيتقفل بختم رقمي، فمحدش يقدر يعدّله بعد كده. لو حصل خلاف، ده المرجع.'
  },
  {
    icon: 'star',
    title: 'تقييم المورد من التسليمات الحقيقية',
    body: 'تقييم كل مورد بيتحسب من طلباته اللي اتسلمت على وصلة: سلّم كامل ولا ناقص، وفي الميعاد ولا متأخر. محدش يقدر يكتب تقييم بإيده.'
  }
];

export default function GuaranteePage() {
  useDocumentTitle('ضمان وصلة: بتدفع على اللي استلمته');
  return (
    <div className="container stack guarantee-page" data-testid="guarantee-page">
      <header className="guarantee-hero">
        <h1>بتدفع على اللي استلمته. مش على اللي اتكتب في الفاتورة.</h1>
        <p className="muted">
          أكبر مشكلة في شراء مواد البناء إن البضاعة بتوصل ناقصة، والفلوس بتتدفع كاملة. على وصلة، الاستلام بيتعدّ ويتوقّع، والفاتورة بتمشي ورا العدّ.
        </p>
      </header>

      <ol className="guarantee-steps">
        {STEPS.map((s) => (
          <li key={s.title} className="guarantee-step">
            <span className="guarantee-step__icon" aria-hidden="true">
              <Icon name={s.icon} size={22} />
            </span>
            <div>
              <h2>{s.title}</h2>
              <p className="mb-0">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <section className="card stack-sm" aria-labelledby="g-limits">
        <h2 id="g-limits" className="h3 mb-0">اللي لازم تعرفه</h2>
        <ul className="guarantee-notes">
          <li>النقل بيتدفع للمورد لوحده، برا فاتورة البضاعة. المورد بيحدد سعره مع تأكيد الطلب، ولو أعلى من التقدير تقدر تلغي قبل الاستلام.</li>
          <li>العجز لازم يتسجل وقت الاستلام. بعد ما توقّع، الكمية اللي كتبتها هي اللي بتتحاسب عليها.</li>
          <li>الجودة والمواصفات: كل عرض مكتوب عليه الفئة والخامة والماركة. لو البضاعة مش مطابقة، اكتب ده في ملاحظة الاستلام وصوّرها، وكلّمنا.</li>
        </ul>
      </section>

      <div className="btn-group">
        <Link to="/products" className="btn btn-cta btn-lg">
          اتفرج على المنتجات والأسعار
        </Link>
        <Link to="/register?role=contractor" className="btn btn-outline btn-lg">
          سجّل كمقاول
        </Link>
      </div>
    </div>
  );
}
