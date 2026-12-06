import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * A filter kept in the page address (?status=pending), so dashboard links can
 * open a list already filtered, and Back/Refresh keep the same view.
 */
export function useUrlParam(key, fallback = '', allowed = null) {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);
  const value = raw !== null && (!allowed || allowed.includes(raw)) ? raw : fallback;
  const setValue = useCallback(
    (next) => {
      setParams(
        (prev) => {
          const copy = new URLSearchParams(prev);
          if (next === '' || next === null || next === undefined || next === fallback) copy.delete(key);
          else copy.set(key, next);
          return copy;
        },
        { replace: true }
      );
    },
    [key, fallback, setParams]
  );
  return [value, setValue];
}
