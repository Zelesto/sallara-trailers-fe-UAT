import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearIssueDiagnostics,
  getIssueClientLogs,
  getIssueRequestIds,
  recordIssueRequestId,
  redactIssueDiagnostic,
  startIssueConsoleCapture,
} from './issueDiagnostics';

afterEach(() => {
  clearIssueDiagnostics();
  vi.restoreAllMocks();
});

describe('mobile issue diagnostics', () => {
  it('redacts JSON secrets and personal contact details', () => {
    const result = redactIssueDiagnostic(
      '{"token":"private-value","authorization":"Bearer private-token","email":"driver@example.com","phone":"+27123456789"}',
    );

    expect(result).not.toContain('private-value');
    expect(result).not.toContain('private-token');
    expect(result).not.toContain('driver@example.com');
    expect(result).not.toContain('+27123456789');
  });

  it('captures sanitized console errors and remembers correlated request IDs', () => {
    const originalError = console.error;
    const stopCapture = startIssueConsoleCapture();

    try {
      recordIssueRequestId('request-12345678');
      console.error('{"password":"do-not-send"}');

      expect(getIssueRequestIds()).toEqual(['request-12345678']);
      expect(getIssueClientLogs().join('\n')).not.toContain('do-not-send');
    } finally {
      stopCapture();
      expect(console.error).toBe(originalError);
    }
  });
});
