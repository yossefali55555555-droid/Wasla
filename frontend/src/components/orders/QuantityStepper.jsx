import { useEffect, useState } from 'react';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round3 = (value) => Math.round(value * 1000) / 1000;

/**
 * Numeric stepper with − / + buttons. Allows decimals (e.g. 1.5 طن) when typed,
 * steps by 1 with the buttons, and never goes below `min` or above `max`.
 */
export default function QuantityStepper({ value, onChange, min = 0, max = Infinity, step = 1, id, label, unit, invalid }) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (raw) => {
    const normalized = String(raw).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.').replace(',', '.');
    const number = Number(normalized);
    if (normalized.trim() === '' || !Number.isFinite(number)) {
      setText(String(value));
      return;
    }
    const next = round3(clamp(number, min, max));
    setText(String(next));
    onChange(next);
  };

  const bump = (delta) => {
    const next = round3(clamp(Number(value) + delta, min, max));
    setText(String(next));
    onChange(next);
  };

  return (
    <div className="field">
      {label ? (
        <label htmlFor={id}>
          {label}
          {unit ? <span className="muted"> ({unit})</span> : null}
        </label>
      ) : null}
      <div className={`stepper ${invalid ? 'invalid' : ''}`}>
        <button type="button" onClick={() => bump(step)} disabled={value >= max} aria-label="زوّد الكمية" data-testid="stepper-plus">
          +
        </button>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step="any"
          min={min}
          max={Number.isFinite(max) ? max : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            const number = Number(event.target.value);
            if (event.target.value !== '' && Number.isFinite(number) && number >= min && number <= max) {
              onChange(round3(number));
            }
          }}
          onBlur={(event) => commit(event.target.value)}
          data-testid="stepper-input"
        />
        <button type="button" onClick={() => bump(-step)} disabled={value <= min} aria-label="قلّل الكمية" data-testid="stepper-minus">
          −
        </button>
      </div>
    </div>
  );
}
