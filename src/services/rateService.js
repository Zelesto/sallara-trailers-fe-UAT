import api from './api';

const data = (response) => response?.data ?? response;

export const rateService = {
  getRates: async (includeInactive = false) => data(await api.get('/rates', { params: { includeInactive } })),
  getReferences: async () => data(await api.get('/rates/references')),
  createRate: async (rate) => data(await api.post('/rates', rate)),
  updateRate: async (id, rate) => data(await api.put(`/rates/${id}`, rate)),
  setRateActive: async (id, active) => data(await api.patch(`/rates/${id}/active`, { active })),
};

export default rateService;
