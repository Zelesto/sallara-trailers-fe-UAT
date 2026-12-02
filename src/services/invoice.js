// src/services/invoice.service.js
import api, { unwrapApiResponse, unwrapSingleApiResponse } from './api';

const invoiceService = {
  // Get all invoices with pagination and filters
  getAllInvoices: async (params = {}) => {
    try {
      const response = await api.get('/invoices', { params });
      console.log('📋 Invoice service response:', response);
      
      const payload = unwrapSingleApiResponse(response);
      if (!payload || !Array.isArray(payload.content)) {
        throw new Error('The invoice service returned an invalid response.');
      }
      return payload;
    } catch (error) {
      console.error('❌ Invoice service error:', error);
      throw error;
    }
  },

  // Get invoice by ID
  getInvoiceById: async (id) => {
    try {
      const response = await api.get(`/invoices/${id}`);
      return unwrapSingleApiResponse(response);
    } catch (error) {
      console.error(`Error fetching invoice ${id}:`, error);
      throw error;
    }
  },

  // Create new invoice
  createInvoice: async (invoiceData) => {
    try {
      const response = await api.post('/invoices', invoiceData);
      return unwrapSingleApiResponse(response);
    } catch (error) {
      console.error('Error creating invoice:', error);
      throw error;
    }
  },

  // Update invoice
  updateInvoice: async (id, invoiceData) => {
    try {
      const response = await api.put(`/invoices/${id}`, invoiceData);
      return unwrapSingleApiResponse(response);
    } catch (error) {
      console.error(`Error updating invoice ${id}:`, error);
      throw error;
    }
  },

  // Delete invoice
  deleteInvoice: async (id) => {
    try {
      await api.delete(`/invoices/${id}`);
    } catch (error) {
      console.error(`Error deleting invoice ${id}:`, error);
      throw error;
    }
  },

  // Mark invoice as paid
  markAsPaid: async (id) => {
    try {
      const response = await api.post(`/invoices/${id}/mark-as-paid`);
      return unwrapSingleApiResponse(response);
    } catch (error) {
      console.error(`Error marking invoice ${id} as paid:`, error);
      throw error;
    }
  },

  // Send invoice email
  sendInvoiceEmail: async (id) => {
    try {
      const response = await api.post(`/invoices/${id}/send-email`);
      return unwrapSingleApiResponse(response, {});
    } catch (error) {
      console.error(`Error sending invoice ${id} email:`, error);
      throw error;
    }
  },

  // Get invoice stats
  getInvoiceStats: async () => {
    try {
      const response = await api.get('/invoices/stats');
      const stats = unwrapSingleApiResponse(response);
      if (!stats || typeof stats !== 'object') {
        throw new Error('The invoice statistics service returned an invalid response.');
      }
      return stats;
    } catch (error) {
      console.error('Error fetching invoice stats:', error);
      throw error;
    }
  },

  // Get invoices by customer
  getInvoicesByCustomer: async (customerId) => {
    try {
      const response = await api.get(`/invoices/customer/${customerId}`);
      const invoices = unwrapApiResponse(response, null);
      if (!Array.isArray(invoices)) throw new Error('The invoice service returned an invalid response.');
      return invoices;
    } catch (error) {
      console.error(`Error fetching invoices for customer ${customerId}:`, error);
      throw error;
    }
  },

  // Get overdue invoices
  getOverdueInvoices: async () => {
    try {
      const response = await api.get('/invoices/overdue');
      const invoices = unwrapApiResponse(response, null);
      if (!Array.isArray(invoices)) throw new Error('The invoice service returned an invalid response.');
      return invoices;
    } catch (error) {
      console.error('Error fetching overdue invoices:', error);
      throw error;
    }
  },
};

export default invoiceService;
