import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import documentService from './documentService';

vi.mock('./api', () => ({ default: { get: vi.fn() } }));

describe('driver documents', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the documents from the API response', async () => {
    const documents = [{ id: 'doc-1' }];
    api.get.mockResolvedValue({ data: documents });
    await expect(documentService.getDriverDocuments(9)).resolves.toEqual(documents);
    expect(api.get).toHaveBeenCalledWith('/documents/driver/9');
  });

  it('rejects invalid responses instead of returning a non-array', async () => {
    api.get.mockResolvedValue({ data: { error: 'invalid' } });
    await expect(documentService.getDriverDocuments(9)).rejects.toThrow('Invalid driver documents response');
  });

  it('propagates request errors', async () => {
    const error = new Error('Network error');
    api.get.mockRejectedValue(error);
    await expect(documentService.getDriverDocuments(9)).rejects.toBe(error);
  });
});
