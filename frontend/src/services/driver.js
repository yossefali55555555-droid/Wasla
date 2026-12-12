import { api } from './api.js';

export const driverService = {
  list: (view, here) => api.get('/driver/orders', { view, ...(here ? { lat: here.lat, lng: here.lng } : {}) }),
  get: (id, here) => api.get(`/driver/orders/${id}`, here ? { lat: here.lat, lng: here.lng } : {}).then((d) => d.order),
  accept: (id) => api.post(`/driver/orders/${id}/accept`, {}).then((d) => d.order),
  decline: (id, reason = '') => api.post(`/driver/orders/${id}/decline`, { reason }),
  pickup: (id) => api.post(`/driver/orders/${id}/pickup`, {}).then((d) => d.order),
  withdraw: (id, reason = '') => api.post(`/driver/orders/${id}/withdraw`, { reason }),
  setAvailable: (available) => api.patch('/driver/availability', { available }),
  shareLocation: (id, here) => api.post(`/driver/orders/${id}/location`, { lat: here.lat, lng: here.lng }),
  uploadLicense: (license, vehicle) => {
    const form = new FormData();
    if (license) form.append('license', license);
    if (vehicle) form.append('vehicle', vehicle);
    return api.upload('/driver/license', form).then((d) => d.license);
  },
  reviewLicense: (driverId, decision, note = '') => api.patch(`/admin/drivers/${driverId}/license`, { decision, note }).then((d) => d.license),
  // Supplier / admin
  driversFor: (orderId) => api.get(`/orders/${orderId}/drivers`).then((d) => d.drivers),
  dispatch: (orderId, driverId) => api.post(`/orders/${orderId}/dispatch`, { driverId: driverId || null }),
  rate: (orderId, score, comment) => api.post(`/orders/${orderId}/driver-rating`, { score, comment }),
  createDriver: (payload) => api.post('/admin/drivers', payload)
};

const cairoDay = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
export function dayKey(date) {
  if (!date) return 'none';
  const today = cairoDay(Date.now());
  const tomorrow = cairoDay(Date.now() + 86400000);
  const k = cairoDay(date);
  if (k < today) return 'late';
  if (k === today) return 'today';
  if (k === tomorrow) return 'tomorrow';
  return 'later';
}
export const DAY_LABELS = { late: 'متأخر', today: 'النهارده', tomorrow: 'بكرة', later: 'بعد كده', none: 'من غير ميعاد' };

export const mapsDirections = (p) => (p ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : null);
