import { api } from './api.js';

export const notificationService = {
  list: (limit = 8) => api.get('/notifications', { limit }),
  unreadCount: () => api.get('/notifications/unread-count').then((d) => d.unreadCount),
  markAllRead: () => api.post('/notifications/read-all'),
  markRead: (id) => api.post(`/notifications/${id}/read`)
};
