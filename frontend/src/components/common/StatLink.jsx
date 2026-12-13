import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useCountUp } from '../../hooks/useCountUp.js';

function CountUp({ value }) {
  return useCountUp(value);
}

/**
 * A dashboard figure that opens the list behind it. The whole card is the
 * link, with a clear "open" cue, so it's obvious it can be tapped.
 */
export default function StatLink({ to, icon, label, value, valueText, accent = 'blue', hint, testId, valueTestId }) {
  return (
    <Link to={to} className={`card stat-card stat-link accent-${accent}`} data-testid={testId} aria-label={`${label}: ${valueText ?? value}. افتح التفاصيل`}>
      <span className="stat-card__icon" aria-hidden="true">
        <Icon name={icon} />
      </span>
      <span className="stat-card__label">{label}</span>
      <span className="stat-card__value" data-testid={valueTestId}>
        {typeof value === 'number' ? <CountUp value={value} /> : value}
      </span>
      <span className="stat-link__more" aria-hidden="true">
        {hint || 'افتح'} <Icon name="chevronLeft" size={16} />
      </span>
    </Link>
  );
}
