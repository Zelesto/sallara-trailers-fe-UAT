import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearIssueDiagnostics,
  getRecentClientLogs,
  getRecentRequestIds,
  recordRequestId,
  redactDiagnosticText,
  startIssueConsoleCapture,
} from './issueDiagnostics';

afterEach(() => {
  clearIssueDiagnostics();
  vi.restoreAllMocks();
});

describe('issue diagnostics', () => {
  it('redacts quoted JSON secrets, bearer tokens, email, and phone numbers', () => {
    const result = redactDiagnosticText(
      '{"token":"private-value","authorization":"Bearer private-token","email":"driver@example.com","phone":"+27123456789"}',
    );

    expect(result).not.toContain('private-value');
    expect(result).not.toContain('private-token');
    expect(result).not.toContain('driver@example.com');
    expect(result).not.toContain('+27123456789');
  });

  it('records request IDs and sanitized client logs for the issue preview', () => {
    const originalWarn = console.warn;
    const stopCapture = startIssueConsoleCapture();

    try {
      recordRequestId('request-12345678');
      console.warn('{"password":"do-not-send"}');

      expect(getRecentRequestIds()).toEqual(['request-12345678']);
      expect(getRecentClientLogs().join('\n')).not.toContain('do-not-send');
    } finally {
      stopCapture();
      expect(console.warn).toBe(originalWarn);
    }
  });
});
