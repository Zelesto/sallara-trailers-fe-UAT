import * as SecureStore from 'expo-secure-store';

const tokenKey = 'trailers-driver-token';
const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/+$/, '');

export type User = {
  id: number;
  email: string;
};

export type Driver = {
  id: number;
  app_user_id?: number;
  appUserId?: number;
  first_name?: string;
  last_name?: string;
};

export type Trip = {
  id: number;
  tripNumber?: string;
  status?: string;
  customerName?: string;
};

type ApiOptions = RequestInit & { authenticated?: boolean };

export async function getStoredToken() {
  return SecureStore.getItemAsync(tokenKey);
}

export async function saveToken(token: string) {
  await SecureStore.setItemAsync(tokenKey, token);
}

export async function clearToken() {
  await SecureStore.deleteItemAsync(tokenKey);
}

export async function api<T = unknown>(
  path: string,
  { authenticated = true, ...options }: ApiOptions = {},
): Promise<T> {
  if (!baseUrl) {
    throw new Error('Set EXPO_PUBLIC_API_BASE_URL to the confirmed Trailer dev API URL.');
  }

  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('Accept', 'application/json');

  if (authenticated) {
    const token = await getStoredToken();
    if (!token) throw new Error('Your session has expired. Sign in again.');
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const text = await response.text();
  let payload: unknown;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    const body = payload && typeof payload === 'object'
      ? payload as Record<string, unknown>
      : undefined;
    const detail = typeof payload === 'string'
      ? payload
      : String(body?.message ?? body?.error ?? response.statusText);
    if (response.status === 401) await clearToken();
    throw new Error(detail || `Request failed (${response.status}).`);
  }

  return payload as T;
}
