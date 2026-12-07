import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import { formatQty, timeAgo } from '../../utils/format.js';
import { peekHandoff, clearHandoff } from '../../utils/quantityCalc.js';

const SHORT = { steel: 'حديد', cement: 'أسمنت', sand: 'رمل', gravel: 'زلط', bricks: 'طوب' };
const UNIT = { طن: 'طن', 'متر مكعب': 'م³', قطعة: 'طوبة' };

/** Quantities waiting from the public calculator, shown on the contractor's home. */
export default function CalcHandoffCard() {
  const [handoff, setHandoff] = useState(peekHandoff);
  if (!handoff) return null;
  const lines = handoff.lines.slice(0, 5);

  return (
    <section className="calc-handoff" aria-labelledby="calc-handoff-title">
      <span className="calc-handoff__icon" aria-hidden="true">
        <Icon name="clipboard" size={22} />
      </span>
      <div className="calc-handoff__body">
        <h2 id="calc-handoff-title" className="calc-handoff__title">
          كميات من الحاسبة مستنياك
        </h2>
        <p className="calc-handoff__meta">اتحسبت {timeAgo(handoff.at)}. قارن أسعارها عند الموردين في خطوة واحدة.</p>
        <ul className="calc-handoff__chips">
          {lines.map((l) => (
            <li key={l.kind || l.name}>
              <span>{SHORT[l.kind] || l.name}</span> <bdi>{formatQty(l.quantity)}</bdi> {UNIT[l.unit] || l.unit}
            </li>
          ))}
        </ul>
      </div>
      <div className="calc-handoff__actions">
        <Link to="/contractor/boq" className="btn btn-cta">
          قارن أسعارها <Icon name="chevronLeft" size={18} />
        </Link>
        <button
          type="button"
          className="icon-btn calc-handoff__close"
          aria-label="شيل الكميات دي"
          title="شيل الكميات دي"
          onClick={() => {
            clearHandoff();
            setHandoff(null);
          }}
        >
          <Icon name="x" size={18} />
        </button>
      </div>
    </section>
  );
}
