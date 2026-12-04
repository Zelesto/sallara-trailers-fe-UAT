import * as SecureStore from 'expo-secure-store';
import { recordIssueRequestId } from './issueDiagnostics';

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
  firstName?: string;
  lastName?: string;
  first_name?: string;
  last_name?: string;
  assignedVehicleId?: number;
  assigned_vehicle_id?: number;
};

export type Trip = {
  id: number;
  tripNumber?: string;
  status?: string;
  customerName?: string;
  originLocation?: string;
  originCity?: string;
  destinationLocation?: string;
  destinationCity?: string;
  loadNumber?: string;
  plannedStartDate?: string;
  actualStartDate?: string;
  createdAt?: string;
};

export type TimesheetEntry = {
  id: number;
  entry_date?: string;
  clock_in_time?: string;
  clock_out_time?: string;
  break_start_time?: string;
  break_end_time?: string;
  punch_status?: string;
  total_hours?: number;
  status?: string;
};

export type LeaveType = {
  id: number;
  name: string;
  code: string;
};

export type LeaveRequest = {
  id: number;
  leaveType: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  status: string;
  reason?: string;
};

export type LeaveBalance = {
  leaveTypeId: number;
  leaveType: string;
  year: number;
  remainingDays?: number;
  pendingDays?: number;
  usedDays?: number;
};

export type FuelSlip = {
  id: number;
  slipNumber?: string;
  transactionDate?: string;
  quantity?: number;
  totalAmount?: number;
  stationName?: string;
  verificationDate?: string;
};

export type TripUpdate = {
  id: number;
  tripId: number;
  eventType: string;
  location?: string;
  notes?: string;
  occurredAt: string;
};

export type MoneyRequest = {
  id: number;
  tripId?: number;
  requestType: string;
  amount: number;
  currency: string;
  reason: string;
  status: string;
  requestedAt: string;
  decisionNotes?: string;
};

export type Incident = {
  id: number;
  tripId?: number;
  driverId?: number;
  vehicleId?: number;
  vehicleRegistration?: string;
  incidentType: string;
  severity: string;
  description: string;
  location?: string;
  requiresAssistance?: boolean;
  reportedAt?: string;
};

type ApiOptions = RequestInit & { authenticated?: boolean; actionId?: string };

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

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
  { authenticated = true, actionId, ...options }: ApiOptions = {},
): Promise<T> {
  if (!baseUrl) {
    throw new Error('Set EXPO_PUBLIC_API_BASE_URL to the confirmed Trailer dev API URL.');
  }

  const headers = new Headers(options.headers);
  const method = options.method?.toUpperCase() ?? 'GET';
  if (!path.startsWith('/issue-reports')) {
    const requestId = createActionId();
    headers.set('X-Request-ID', requestId);
    recordIssueRequestId(requestId);
  }
  const hasIdempotentDriverAction =
    path.startsWith('/driver/mobile/')
    || path === '/timesheet/punch'
    || path === '/leave/request'
    || path === '/pods/scan';
  if (hasIdempotentDriverAction && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers.set('X-Client-Action-Id', actionId ?? createActionId());
  }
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
      : String(body?.message ?? body?.error ?? body?.detail ?? response.statusText);
    if (response.status === 401) await clearToken();
    throw new ApiError(detail || `Request failed (${response.status}).`, response.status);
  }

  return payload as T;
}

export function createActionId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
