import { useEffect, useRef, useState } from 'react';

const still = () =>
  typeof window === 'undefined' ||
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
  navigator.webdriver; // automated checks read the final number straight away

/**
 * A number that counts up to `value` the first time it shows (≈0.9 s, eased),
 * then follows changes smoothly. Reduced motion: the value as is.
 */
export function useCountUp(value, duration = 900) {
  const target = Number(value);
  const valid = Number.isFinite(target);
  const [shown, setShown] = useState(() => (valid && !still() ? 0 : value));
  const from = useRef(valid && !still() ? 0 : target);

  useEffect(() => {
    if (!valid || still()) {
      setShown(value);
      from.current = target;
      return undefined;
    }
    const start = performance.now();
    const begin = from.current;
    let raf = 0;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const v = begin + (target - begin) * eased;
      setShown(Number.isInteger(target) ? Math.round(v) : Math.round(v * 100) / 100);
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, valid, duration]); // eslint-disable-line react-hooks/exhaustive-deps

  return shown;
}
