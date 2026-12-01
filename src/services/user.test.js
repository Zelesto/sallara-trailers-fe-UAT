import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import userService from './user';

vi.mock('./api', () => ({
  default: {
    get: vi.fn(),
  },
}));

describe('user service roles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads the configured role IDs from the backend', async () => {
    const roles = [{ id: 8, name: 'DRIVER' }, { id: 14, name: 'SUPER_ADMIN' }];
    api.get.mockResolvedValue({ data: roles });

    await expect(userService.getAllRoles()).resolves.toEqual(roles);
    expect(api.get).toHaveBeenCalledWith('/roles');
  });

  it('surfaces an invalid roles response instead of silently showing no roles', async () => {
    api.get.mockResolvedValue({ data: { content: [] } });

    await expect(userService.getAllRoles()).rejects.toThrow('Roles API returned an invalid response');
  });
});
