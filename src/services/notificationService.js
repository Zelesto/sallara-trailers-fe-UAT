import api from './api';

const unwrap = (response) => response?.data ?? response;

export const notificationService = {
  async list() {
    const notifications = unwrap(await api.get('/notifications'));
    if (!Array.isArray(notifications)) {
      throw new Error('The notification service returned an invalid response.');
    }
    return notifications;
  },

  async getUnreadCount() {
    const response = unwrap(await api.get('/notifications/unread-count'));
    if (!Number.isInteger(response?.count)) {
      throw new Error('The notification service returned an invalid unread count.');
    }
    return response.count;
  },

  async markRead(id) {
    return unwrap(await api.patch(`/notifications/${id}/read`));
  },
};

export default notificationService;
