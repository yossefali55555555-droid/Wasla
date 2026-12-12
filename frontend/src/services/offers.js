import { api } from './api.js';

export const catalogService = {
  categories: () => api.get('/catalog/categories').then((d) => d.categories),
  items: (categoryId) => api.get('/catalog/items', { category: categoryId }).then((d) => d.items)
};

export const offerService = {
  browse: (filters) => api.get('/offers', filters),
  mine: () => api.get('/offers/mine').then((d) => d.offers),
  warehousesAnalysis: () => api.get('/supplier/warehouses/analysis'),
  setStock: (id, body) => api.patch(`/offers/${id}/stock`, body).then((d) => d.offer),
  stockMoves: (warehouse) => api.get('/supplier/stock-moves', warehouse ? { warehouse } : {}).then((d) => d.moves),
  create: (payload) => api.post('/offers', payload).then((d) => d.offer),
  remove: (id) => api.delete(`/offers/${id}`),
  setActive: (id, active) => api.patch(`/offers/${id}/active`, { active }),
  changePrice: (id, price, note) => api.patch(`/offers/${id}/price`, { price, note }).then((d) => d.offer),
  cancelPrice: (id) => api.delete(`/offers/${id}/price`),
  setBrand: (id, brand) => api.patch(`/offers/${id}/brand`, { brand }).then((d) => d.brand),
  setWarehouse: (id, warehouseId) => api.patch(`/offers/${id}/warehouse`, { warehouseId }).then((d) => d.warehouse),
  supplierSummary: () => api.get('/supplier/summary')
};
