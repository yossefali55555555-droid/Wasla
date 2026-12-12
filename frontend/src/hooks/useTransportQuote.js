import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

/**
 * Wasla's transport price for these lines to this site (one quote per
 * supplier), refreshed as quantities or the site change.
 * items: [{ offerId, quantity }]; location: { lat, lng } or null.
 */
export function useTransportQuote(items, location) {
  const [state, setState] = useState({ loading: false, quotes: null });
  const key = JSON.stringify([items.map((i) => [i.offerId, i.quantity]), location && [location.lat, location.lng]]);
  useEffect(() => {
    const usable = items.filter((i) => i.offerId && i.quantity > 0);
    if (!location || !usable.length) {
      setState({ loading: false, quotes: null });
      return undefined;
    }
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(() => {
      api
        .post('/transport/quote', { items: usable, location: { lat: location.lat, lng: location.lng } })
        .then((d) => alive && setState({ loading: false, quotes: d.quotes }))
        .catch(() => alive && setState({ loading: false, quotes: null }));
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}
