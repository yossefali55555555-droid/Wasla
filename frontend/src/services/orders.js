import { api } from './api.js';

export const orderService = {
  list: (status) => api.get('/orders', { status }).then((d) => d.orders),
  get: (id) => api.get(`/orders/${id}`).then((d) => d.order),
  create: (payload) => api.post('/orders', payload).then((d) => d.order),
  confirm: (id, expectedDelivery, transportFee) => api.post(`/orders/${id}/confirm`, { expectedDelivery, transportFee }).then((d) => d.order),
  reject: (id, reason) => api.post(`/orders/${id}/reject`, { reason }).then((d) => d.order),
  /** formData: driverName, deliveredQuantity, deliveryNote, signature (PNG blob), photo (optional) */
  deliver: (id, formData) => api.upload(`/orders/${id}/deliver`, formData).then((d) => d.order),
  cancel: (id, reason) => api.post(`/orders/${id}/cancel`, { reason }).then((d) => d.order),
  reorder: (id) => api.get(`/orders/${id}/reorder`),
  messages: (id) => api.get(`/orders/${id}/messages`).then((d) => d.messages),
  sendMessage: (id, formData) => api.upload(`/orders/${id}/messages`, formData).then((d) => d.message),
  regeneratePin: (id) => api.post(`/orders/${id}/pin`, {}).then((d) => d.order),
  reschedule: (id, expectedDelivery, reason) => api.patch(`/orders/${id}/schedule`, { expectedDelivery, reason }).then((d) => d.order),
  requestReschedule: (id) => api.post(`/orders/${id}/schedule-request`, {}),
  verifySeal: (id) => api.get(`/admin/orders/${id}/seal`),
  contractorSummary: () => api.get('/contractor/summary')
};
