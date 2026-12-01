import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import { reportService } from './reportService';

vi.mock('./api', () => ({
  default: {
    get: vi.fn(),
  },
}));

describe('month-end report service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches a month-end report with the selected filters', async () => {
    const params = {
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      section: 'inventory',
      locationId: 12,
    };
    const report = { sections: [{ name: 'inventory', rows: [] }] };
    api.get.mockResolvedValue({ data: report });

    await expect(reportService.getMonthEndReport(params)).resolves.toEqual(report);
    expect(api.get).toHaveBeenCalledWith('/reports/month-end', { params });
  });

  it('requests the printable preview as HTML and returns its body', async () => {
    const params = { startDate: '2026-10-01', endDate: '2026-10-31', section: 'all' };
    const html = '<html><body>Month-end report</body></html>';
    api.get.mockResolvedValue({ data: html });

    await expect(reportService.generateMonthEndPreview(params)).resolves.toBe(html);
    expect(api.get).toHaveBeenCalledWith('/reports/month-end/preview', {
      params,
      headers: { Accept: 'text/html' },
      responseType: 'text',
    });
  });
});
