import { api } from './api.js';

let numberCache = null; // { number, at }

export const whatsappService = {
  /** Wasla's WhatsApp Business number (digits, e.g. 2010…), '' when not set. */
  async number() {
    if (numberCache && Date.now() - numberCache.at < 5 * 60 * 1000) return numberCache.number;
    const { number } = await api.get('/public/whatsapp');
    numberCache = { number: number || '', at: Date.now() };
    return numberCache.number;
  },
  setNumber: (number) =>
    api.put('/admin/settings/whatsapp', { number }).then((d) => {
      numberCache = { number: d.number || '', at: Date.now() };
      return d.number;
    }),
  createDraft: (payload) => api.post('/public/wa-drafts', payload).then((d) => d.code),

  // Wasla team (admin / staff)
  draft: (code) => api.get(`/assist/drafts/${encodeURIComponent(code)}`).then((d) => d.draft),
  searchContractors: (q) => api.get('/assist/contractors', { q }).then((d) => d.contractors),
  createContractor: (payload) => api.post('/assist/contractors', payload),
  placeOrders: (payload) => api.post('/assist/orders', payload).then((d) => d.orders),
  recentOrders: () => api.get('/assist/orders').then((d) => d.orders),
  offersFor: (masterItem, location) =>
    api.get('/offers', { masterItem, sort: 'price_asc', ...(location ? { lat: location.lat, lng: location.lng } : {}) }).then((d) => d.offers),
  staff: () => api.get('/admin/staff').then((d) => d.staff),
  createStaff: (payload) => api.post('/admin/staff', payload)
};

/** wa.me link to a number (digits) or, without one, the share sheet. */
export function waLink(number, text) {
  const digits = String(number || '').replace(/\D/g, '');
  let to = digits;
  if (/^01\d{9}$/.test(to)) to = `2${to}`;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

export const mapsLink = (loc) => (loc ? `https://maps.google.com/?q=${loc.lat},${loc.lng}` : '');
