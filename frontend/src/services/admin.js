import { api } from './api.js';

export const adminService = {
  stats: () => api.get('/admin/stats').then((d) => d.stats),
  users: (filters = {}) => api.get('/admin/users', filters).then((d) => d.users),
  userCategories: () => api.get('/admin/users/categories').then((d) => d.categories),
  userOverview: (id) => api.get(`/admin/users/${id}`),
  offerDetails: (id) => api.get(`/admin/offers/${id}`),
  resetLink: (id) => api.post(`/admin/users/${id}/reset-link`, {}),
  setUserStatus: (id, status) => api.patch(`/admin/users/${id}/status`, { status }).then((d) => d.user),
  offers: (filters = {}) => api.get('/admin/offers', filters).then((d) => d.offers),
  priceChanges: () => api.get('/admin/price-changes').then((d) => d.offers),
  decidePrice: (id, decision, reason) => api.patch(`/admin/offers/${id}/price-change`, { decision, reason }),
  setOfferStatus: (id, status) => api.patch(`/admin/offers/${id}/status`, { status }).then((d) => d.offer),
  orders: (filters = {}) => api.get('/admin/orders', filters).then((d) => d.orders),
  categories: () => api.get('/admin/categories').then((d) => d.categories),
  createCategory: (payload) => api.post('/admin/categories', payload).then((d) => d.category),
  deleteCategory: (id) => api.delete(`/admin/categories/${id}`),
  masterItems: (category) => api.get('/admin/master-items', { category }).then((d) => d.items),
  createMasterItem: (payload) => api.post('/admin/master-items', payload).then((d) => d.item),
  updateMasterItem: (id, payload) => api.patch(`/admin/master-items/${id}`, payload),
  masterItemImpact: (id) => api.get(`/admin/master-items/${id}/impact`).then((d) => d.impact),
  deleteMasterItem: (id) => api.delete(`/admin/master-items/${id}`),
  setItemImage: (id, file) => {
    const form = new FormData();
    form.append('image', file);
    return api.upload(`/admin/master-items/${id}/image`, form).then((d) => d.imageId);
  },
  removeItemImage: (id) => api.delete(`/admin/master-items/${id}/image`).then(() => null),
  setItemImageUrl: (id, url) => api.put(`/admin/master-items/${id}/image-url`, { url }).then((d) => d.imageId)
};
