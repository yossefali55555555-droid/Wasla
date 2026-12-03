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
  async updateProfile(payload) {
    const data = await api.put('/auth/profile', payload);
    return data.user;
  }
};
