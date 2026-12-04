import { api } from './api.js';

export const assistantService = {
  welcome: () => api.get('/assistant/welcome').then((d) => d.reply),
  send: (message) => api.post('/assistant/message', { message }).then((d) => d.reply)
};
