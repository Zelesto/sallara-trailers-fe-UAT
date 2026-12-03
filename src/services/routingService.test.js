import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import { routingService } from './routingService';

vi.mock('./api', () => ({ default: { post: vi.fn() } }));

describe('backend routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routingService.clearCache();
  });

  it('routes mixed coordinates and addresses through the backend in kilometres and hours', async () => {
    api.post.mockResolvedValue({ data: { success: true, distanceKm: 125.5, durationMinutes: 150, provider: 'fallback' } });
    const result = await routingService.calculateDistance('-26.2,28.0', 'Durban');
    expect(api.post).toHaveBeenCalledWith('/routing/route', {
      origin: '-26.2,28.0', destination: 'Durban', vehicleType: 'CAR'
    });
    expect(result).toMatchObject({ distance: 125.5, duration: 2.5 });
  });

  it('reports the actual provider and computes trip fuel metrics', async () => {
    api.post.mockResolvedValue({ data: { success: true, distanceKm: 200, durationMinutes: 180, provider: 'fallback' } });
    await expect(routingService.calculateTripMetrics('A', 'B', 'TRUCK')).resolves.toMatchObject({
      totalDistance: 200, estimatedDuration: 3, fuelConsumption: 70, serviceUsed: 'fallback'
    });
  });

  it('propagates failed or invalid routing responses instead of returning zero distance', async () => {
    api.post.mockResolvedValue({ data: { success: false, errorMessage: 'No route' } });
    await expect(routingService.calculateDistance('A', 'B')).rejects.toThrow('No route');
    api.post.mockRejectedValue(new Error('Backend unavailable'));
    await expect(routingService.calculateDistance('A', 'B')).rejects.toThrow('Backend unavailable');
  });
});
