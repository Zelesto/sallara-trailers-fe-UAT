// src/api/axiosConfig.js
import axios from 'axios';
import { recordRequestId } from './issueDiagnostics';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8081/api';

console.log('API Base URL from env:', import.meta.env.VITE_API_BASE_URL);
console.log('Final API Base URL:', API_BASE_URL);

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    // NOTE: no instance-level `Accept` — it fights per-request overrides
    // in Axios 1.x and silently resets blob endpoints to `application/json`,
    // which the backend's `produces = application/pdf` handlers reject with
    // HttpMediaTypeNotAcceptableException.
  },
});

export const unwrapApiResponse = (payload, fallback = []) => {
  if (Array.isArray(payload)) return payload;

  if (payload && payload.data !== undefined) {
    const data = payload.data;
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.content)) return data.content;
    if (Array.isArray(data.items)) return data.items;
  }

  if (payload && Array.isArray(payload.content)) return payload.content;
  if (payload && Array.isArray(payload.items)) return payload.items;
  return fallback;
};

export const unwrapSingleApiResponse = (payload, fallback = null) => {
  if (payload && Object.prototype.hasOwnProperty.call(payload, 'data')) {
    return payload.data ?? fallback;
  }
  return payload ?? fallback;
};

let isRedirecting = false;

// ---------------------------
// Request Interceptor
// ---------------------------
api.interceptors.request.use(
  (config) => {
    const fullUrl = `${config.baseURL}${config.url}`;
    if (!config.url?.includes('/issue-reports')) {
      const requestId = globalThis.crypto?.randomUUID?.()
        || `req-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      config.headers['X-Request-ID'] = requestId;
      recordRequestId(requestId);
    }
    console.log(`🌐 ${config.method?.toUpperCase()} ${fullUrl}`);

    const token = localStorage.getItem('token');
    if (token && token !== 'undefined' && token.trim() !== '') {
      config.headers.Authorization = `Bearer ${token}`;
    } else {
      delete config.headers.Authorization;
    }

    const isAuthRequest = config.url?.includes('/auth/');
    const isDownloadRequest =
      config.url?.includes('/download') || config.responseType === 'blob';

    // Default Accept per request type, but NEVER overwrite an explicit value.
    if (!config.headers.Accept) {
      config.headers.Accept = isDownloadRequest
        ? 'application/pdf'
        : 'application/json';
    }

    if (config.method?.toLowerCase() === 'get' && !isAuthRequest && !isDownloadRequest) {
      config.params = { ...config.params, _t: Date.now() };
    }

    if (isDownloadRequest) {
      config.__isDownload = true;
    }

    return config;
  },
  (error) => {
    console.error('❌ Request Error:', error);
    return Promise.reject(error);
  }
);

// ---------------------------
// Response Interceptor
// ---------------------------
api.interceptors.response.use(
  (response) => {
    if (response.config.responseType === 'blob') {
      console.log(`✅ Download ${response.config.url}`);
      return response;
    }
    console.log(`✅ ${response.config.method?.toUpperCase()} ${response.config.url}`);
    return response;
  },
  (error) => {
    console.group('❌ API Error');
    console.error('Message:', error.message);
    console.error('URL:', error.config?.url);
    console.error('Method:', error.config?.method);
    console.error('Status:', error.response?.status);
    console.error('Response:', error.response?.data);
    console.groupEnd();

    const status = error.response?.status ?? 0;
    const url = error.config?.url || '';
    const isDownloadRequest = error.config?.__isDownload || false;

    if (isDownloadRequest) {
      let errorMessage = 'Failed to download document. Please try again.';
      const data = error.response?.data;

      // With responseType:'blob', the error body is a Blob, not an object.
      // Try to decode it if it's a Blob, otherwise parse object/string.
      if (data instanceof Blob) {
        data.text()
          .then((text) => {
            try {
              const parsed = JSON.parse(text);
              errorMessage =
                parsed.detail || parsed.message || parsed.error || parsed.title || errorMessage;
            } catch {
              // not JSON
            }
          })
          .catch(() => {});
      } else if (typeof data === 'string') {
        try {
          const parsed = JSON.parse(data);
          errorMessage = parsed.detail || parsed.message || parsed.error || errorMessage;
        } catch {
          // ignore
        }
      } else if (data && typeof data === 'object') {
        errorMessage = data.detail || data.message || data.error || data.title || errorMessage;
      }

      return Promise.reject({
        status,
        message: errorMessage,
        isDownloadError: true,
        originalError: error,
      });
    }

    let message =
      error.response?.data?.message ||
      error.response?.data?.error ||
      error.message ||
      'Unexpected error';

    if (status === 401) {
      const isAuthRequest =
        url.includes('/auth/login') ||
        url.includes('/auth/refresh') ||
        url.includes('/auth/verify') ||
        url.includes('/auth/verify-token');
      const isAuthPage = window.location.pathname.includes('/login');

      if (!isAuthRequest && !isAuthPage && !isRedirecting) {
        isRedirecting = true;
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.dispatchEvent(
          new CustomEvent('sessionExpired', {
            detail: { message: 'Your session has expired. Please log in again.' },
          })
        );
        setTimeout(() => {
          isRedirecting = false;
        }, 1000);
        return Promise.reject({
          status: 401,
          message: 'Session expired',
          isSessionExpired: true,
          data: error.response?.data,
          originalError: error,
        });
      }

      if (isAuthRequest) {
        return Promise.reject({
          status: 401,
          message,
          data: error.response?.data,
          originalError: error,
        });
      }
    }

    if (status === 403) {
      return Promise.reject({
        status: 403,
        message: 'You do not have permission to perform this action',
        data: error.response?.data,
        originalError: error,
      });
    }

    if (status === 404) {
      return Promise.reject({
        status: 404,
        message: 'Resource not found',
        data: error.response?.data,
        originalError: error,
      });
    }

    if (status === 422) {
      return Promise.reject({
        status: 422,
        message: 'Validation failed',
        errors: error.response?.data?.errors || {},
        data: error.response?.data,
        originalError: error,
      });
    }

    if (status === 500) {
      return Promise.reject({
        status: 500,
        message: 'An internal server error occurred. Please try again later.',
        data: error.response?.data,
        originalError: error,
      });
    }

    if (error.message === 'Network Error' || status === 0) {
      const isTimeout = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
      return Promise.reject({
        status: 0,
        message: isTimeout
          ? 'The server took too long to respond. Please try again.'
          : 'Network error. Please check your connection.',
        originalError: error,
      });
    }

    return Promise.reject({
      status,
      message,
      data: error.response?.data,
      originalError: error,
    });
  }
);

api.setToken = (token) => {
  if (!token || token === 'undefined' || token.trim() === '') {
    console.warn('Attempted to set invalid token');
    return;
  }
  localStorage.setItem('token', token);
  api.defaults.headers.common.Authorization = `Bearer ${token}`;
};

api.clearToken = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  localStorage.removeItem('refreshToken');
  delete api.defaults.headers.common.Authorization;
  isRedirecting = false;
};

api.isAuthenticated = () => {
  const token = localStorage.getItem('token');
  return !!(token && token !== 'undefined' && token.trim() !== '');
};

api.getToken = () => localStorage.getItem('token');

api.getUser = () => {
  const userStr = localStorage.getItem('user');
  if (!userStr) return null;
  try { return JSON.parse(userStr); } catch { return null; }
};

api.setUser = (user) => {
  if (user) localStorage.setItem('user', JSON.stringify(user));
  else localStorage.removeItem('user');
};

api.checkSession = async () => {
  if (!api.isAuthenticated()) return { valid: false, message: 'No token found' };
  try {
    await api.get('/auth/verify-token');
    return { valid: true };
  } catch (error) {
    if (error.isSessionExpired) return { valid: false, message: 'Session expired' };
    return { valid: false, message: error.message };
  }
};

api.testConnection = async () => {
  try { return await api.get('/health'); }
  catch (error) { console.error('Backend connection failed:', error); throw error; }
};

export default api;
