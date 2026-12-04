import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn().mockResolvedValue('driver-token'),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

type ApiModule = typeof import('./api');
let apiCall: ApiModule['api'];
let ApiErrorType: ApiModule['ApiError'];

beforeAll(async () => {
  vi.stubEnv('EXPO_PUBLIC_API_BASE_URL', 'https://trailers-backend.onrender.com/api');
  ({ api: apiCall, ApiError: ApiErrorType } = await import('./api'));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('driver API client', () => {
  it('sends punches to the shared timesheet endpoint with an idempotency key', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ accepted: true }), { status: 200 }),
    );

    await apiCall('/timesheet/punch', {
      method: 'POST',
      body: JSON.stringify({ punchType: 'CLOCK_IN' }),
      actionId: '4c39fbc1-6331-4c36-a84f-b60d204b19e8',
    });

    const [url, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);
    expect(url).toBe('https://trailers-backend.onrender.com/api/timesheet/punch');
    expect(headers.get('Authorization')).toBe('Bearer driver-token');
    expect(headers.get('X-Request-ID')).toMatch(/^[a-f0-9-]{36}$/i);
    expect(headers.get('X-Client-Action-Id')).toBe('4c39fbc1-6331-4c36-a84f-b60d204b19e8');
  });

  it('sends leave requests to the shared leave endpoint with an idempotency key', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ accepted: true }), { status: 200 }),
    );

    await apiCall('/leave/request', {
      method: 'POST',
      body: JSON.stringify({ driver_id: 7, leave_type_id: 3 }),
      actionId: '4c39fbc1-6331-4c36-a84f-b60d204b19e8',
    });

    const [url, options] = fetchMock.mock.calls[0];
    const headers = new Headers(options?.headers);
    expect(url).toBe('https://trailers-backend.onrender.com/api/leave/request');
    expect(headers.get('X-Client-Action-Id')).toBe('4c39fbc1-6331-4c36-a84f-b60d204b19e8');
  });

  it('surfaces the backend error and status for failed requests', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Trip is not assigned to this driver' }), {
        status: 403,
        statusText: 'Forbidden',
      }),
    );

    await expect(apiCall('/driver/mobile/trips/12/start', {
      method: 'POST',
      body: JSON.stringify({ odometer: 1200 }),
      actionId: '4c39fbc1-6331-4c36-a84f-b60d204b19e8',
    })).rejects.toMatchObject({
      name: ApiErrorType.name,
      message: 'Trip is not assigned to this driver',
      status: 403,
    });
  });

  it('surfaces problem-detail messages for server errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'POD storage is unavailable' }), { status: 503 }),
    );
    await expect(apiCall('/pods/scan', { method: 'POST' })).rejects.toMatchObject({
      message: 'POD storage is unavailable',
      status: 503,
    });
  });
});
