import { api, setCsrfToken, fetchCsrfToken } from './api.js';

export const authService = {
  async me() {
    const data = await api.get('/auth/me');
    return data.user;
  },
  async login(email, password) {
    const data = await api.post('/auth/login', { email, password });
    setCsrfToken(data.csrfToken);
    return data.user;
  },
  async register(payload) {
    const data = await api.post('/auth/register', payload);
    setCsrfToken(data.csrfToken);
    return data.user;
  },
  async logout() {
    try {
      await api.post('/auth/logout');
    } finally {
      setCsrfToken(null);
      // Prime a fresh anonymous token for the next login.
      fetchCsrfToken().catch(() => {});
    }
  },
  addSite: (site) => api.post('/auth/sites', site).then((d) => d.user),
  updateSite: (id, site) => api.put(`/auth/sites/${id}`, site).then((d) => d.user),
  deleteSite: (id) => api.delete(`/auth/sites/${id}`).then((d) => d.user),
  addWarehouse: (w) => api.post('/auth/warehouses', w).then((d) => d.user),
  updateWarehouse: (id, w) => api.put(`/auth/warehouses/${id}`, w).then((d) => d.user),
  deleteWarehouse: (id) => api.delete(`/auth/warehouses/${id}`).then((d) => d.user),
  async updateProfile(payload) {
    const data = await api.put('/auth/profile', payload);
    return data.user;
  }
};
