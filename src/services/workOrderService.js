import api from './api';

const data = (response) => response?.data ?? response;

export const workOrderService = {
  getWorkOrders: async (status) => data(await api.get('/work-orders', { params: status ? { status } : {} })),
  createWorkOrder: async (workOrder) => data(await api.post('/work-orders', workOrder)),
  updateWorkOrder: async (id, workOrder) => data(await api.put(`/work-orders/${id}`, workOrder)),
  updateStatus: async (id, status) => data(await api.patch(`/work-orders/${id}/status`, { status })),
  deleteWorkOrder: async (id) => data(await api.delete(`/work-orders/${id}`)),
  uploadProof: async (id, proofType, file) => {
    const formData = new FormData();
    formData.append('proofType', proofType);
    formData.append('file', file);
    return data(await api.post(`/work-orders/${id}/proof`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }));
  },
  deleteProof: async (id, proofId) => data(await api.delete(`/work-orders/${id}/proof/${proofId}`)),
  getTemplates: async (includeInactive = false) =>
    data(await api.get('/work-orders/templates', { params: { includeInactive } })),
  createTemplate: async (template) => data(await api.post('/work-orders/templates', template)),
  updateTemplate: async (id, template) => data(await api.put(`/work-orders/templates/${id}`, template)),
  setTemplateActive: async (id, active) =>
    data(await api.patch(`/work-orders/templates/${id}/active`, { active })),
};

export default workOrderService;
