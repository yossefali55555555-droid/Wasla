import { api } from './api.js';

export const packageService = {
  list: () => api.get('/packages').then((d) => d.packages),
  quote: (slug, size, location) => api.post(`/packages/${slug}/quote`, { size, location: location || null }),
  adminList: () => api.get('/admin/packages').then((d) => d.packages),
  create: (body) => api.post('/admin/packages', body).then((d) => d.package),
  update: (id, body) => api.put(`/admin/packages/${id}`, body).then((d) => d.package),
  remove: (id) => api.delete(`/admin/packages/${id}`)
};
