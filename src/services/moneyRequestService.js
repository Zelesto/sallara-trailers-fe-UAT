import api from './api';

const unwrap = (response) => response?.data ?? response;

export const moneyRequestService = {
  async getPendingApprovals() {
    const requests = unwrap(await api.get('/driver/money-requests/pending'));
    if (!Array.isArray(requests)) {
      throw new Error('The money request service returned an invalid response.');
    }
    return requests;
  },

  async approve(id, notes = '') {
    return unwrap(await api.put(`/driver/money-requests/${id}/approve`, { notes }));
  },

  async reject(id, notes) {
    return unwrap(await api.put(`/driver/money-requests/${id}/reject`, { notes }));
  },
};

export default moneyRequestService;
