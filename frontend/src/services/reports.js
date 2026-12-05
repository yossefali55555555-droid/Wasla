import { api } from './api.js';

const clean = (range) => Object.fromEntries(Object.entries(range || {}).filter(([, v]) => v));

export const reportService = {
  contractor: (range) => api.get('/reports/contractor', clean(range)),
  supplier: (range) => api.get('/reports/supplier', clean(range)),
  admin: (range) => api.get('/reports/admin', clean(range))
};
