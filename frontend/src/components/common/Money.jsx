// One way to show money everywhere:
//   ٣٢ ٧٦٩ ١٧٣  ٫٥٨  ج.م
//   pounds        piasters (small, raised)   currency (small)
// Digits always read left-to-right inside, thousands are separated by a
// space (the Arabic thousands mark looks like the decimal mark), and the
// amount never breaks across lines.

const intFmt = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 });
const centsFmt = new Intl.NumberFormat('ar-EG', { minimumIntegerDigits: 2, maximumFractionDigits: 0, useGrouping: false });
const shortFmt = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 1 });

// Digit groups ("٣٢", "٧٦٩", "١٧٣"). Each is rendered in its own <bdi>:
// a plain space between Arabic digits would make the browser lay the groups
// out right-to-left (١٧٣ ٧٦٩ ٣٢).
function intGroups(n) {
  return intFmt
    .formatToParts(n)
    .filter((p) => p.type === 'integer')
    .map((p) => p.value);
}

/** "حوالي ٣٢٫٨ مليون" for big amounts (from 100 000), else null. */
export function moneyInWords(value) {
  const n = Math.abs(Number(value));
  if (!Number.isFinite(n) || n < 100000) return null;
  if (n >= 1e9) return `حوالي ${shortFmt.format(n / 1e9)} مليار جنيه`;
  if (n >= 1e6) return `حوالي ${shortFmt.format(n / 1e6)} مليون جنيه`;
  return `حوالي ${intFmt.format(Math.round(n / 1000))} ألف جنيه`;
}

export default function Money({ value, unit, words = false, className = '', testId }) {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return <span className={`money ${className}`}>—</span>;
  const rounded = Math.round(n * 100) / 100;
  const abs = Math.abs(rounded);
  const pounds = Math.floor(abs + 1e-9);
  const cents = Math.round((abs - pounds) * 100);
  const hint = words ? moneyInWords(rounded) : null;
  return (
    <span className={`money ${className}`} data-testid={testId}>
      <span className="money__line">
        <bdi className="money__num" dir="ltr">
          {rounded < 0 ? '−' : ''}
          {intGroups(pounds).map((g, i) => (
            <bdi key={i} className="money__group">
              {g}
            </bdi>
          ))}
          {cents ? <span className="money__cents">٫{centsFmt.format(cents)}</span> : null}
        </bdi>
        <span className="money__cur">ج.م</span>
        {unit ? <span className="money__unit">/ {unit}</span> : null}
      </span>
      {hint ? <span className="money__words">{hint}</span> : null}
    </span>
  );
}
