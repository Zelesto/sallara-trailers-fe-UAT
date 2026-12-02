import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import enumService from './enumService';

vi.mock('./api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    patch: vi.fn(),
  },
}));

describe('enum service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads configured enums from the backend, including inactive values when requested', async () => {
    const enums = [{ id: 1, code: 'PLANNED', displayName: 'Planned' }];
    api.get.mockResolvedValue({ data: { success: true, data: enums } });

    await expect(enumService.getEnums('trip', 'status', true)).resolves.toEqual(enums);
    expect(api.get).toHaveBeenCalledWith('/enums/trip/status', {
      params: { includeInactive: true },
    });
  });

  it('surfaces malformed enum responses instead of returning an empty list', async () => {
    api.get.mockResolvedValue({ data: { success: true, data: { content: [] } } });

    await expect(enumService.getModules()).rejects.toThrow(
      'The enum module service returned an invalid response.'
    );
  });

  it('writes enum changes to the backend', async () => {
    const enumData = { moduleName: 'trip', category: 'status', code: 'CUSTOM' };
    api.post.mockResolvedValue({ data: { success: true } });
    api.put.mockResolvedValue({ data: { success: true } });
    api.delete.mockResolvedValue({ data: { success: true } });
    api.patch.mockResolvedValue({ data: { success: true } });

    await enumService.createEnum(enumData);
    await enumService.updateEnum(12, enumData);
    await enumService.deleteEnum(12);
    await enumService.toggleEnumStatus(12);

    expect(api.post).toHaveBeenCalledWith('/enums', enumData);
    expect(api.put).toHaveBeenCalledWith('/enums/12', enumData);
    expect(api.delete).toHaveBeenCalledWith('/enums/12');
    expect(api.patch).toHaveBeenCalledWith('/enums/12/toggle');
  });
});
