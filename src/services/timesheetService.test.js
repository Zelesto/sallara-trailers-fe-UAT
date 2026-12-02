import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import { timesheetService } from './timesheetService';

vi.mock('./api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('timesheet service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('unwraps the persisted punch response', async () => {
    api.post.mockResolvedValue({ data: { punch_status: 'CLOCKED_IN' } });

    await expect(timesheetService.punch({ driverId: '42', punchType: 'CLOCK_IN' }))
      .resolves.toEqual({ punchStatus: 'CLOCKED_IN' });
  });

  it('returns no active punch for an empty response body', async () => {
    api.get.mockResolvedValue({ data: null });

    await expect(timesheetService.getActivePunch('42')).resolves.toBeNull();
  });

  it('does not replace timesheet API errors with mock entries', async () => {
    const failure = new Error('Backend unavailable');
    api.get.mockRejectedValue(failure);

    await expect(timesheetService.getEntries('42', '2026-11-01', '2026-12-01'))
      .rejects.toBe(failure);
  });
});
