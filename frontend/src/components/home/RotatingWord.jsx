import { useEffect, useState } from 'react';
import { useReducedMotion } from './useReducedMotion.js';

/** A word in the headline that changes every couple of seconds. */
export default function RotatingWord({ words, interval = 2200 }) {
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduced || words.length < 2) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % words.length), interval);
    return () => clearInterval(t);
  }, [reduced, words.length, interval]);
  return (
    <span className="rot-word" aria-hidden="true">
      <span key={i} className="rot-word__in">
        {words[i]}
      </span>
    </span>
  );
}
