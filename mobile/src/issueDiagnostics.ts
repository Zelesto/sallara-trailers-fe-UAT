const MAX_LOGS = 100;
const MAX_REQUEST_IDS = 50;
const clientLogs: string[] = [];
const requestIds: string[] = [];
let captureStarted = false;

const secretPattern = /(["']?(?:authorization|password|token|secret|api[_-]?key)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;
const bearerPattern = /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const phonePattern = /(?<!\d)(?:\+?\d[\d ()-]{7,}\d)(?!\d)/g;

export function redactIssueDiagnostic(value: unknown) {
  return String(value ?? '')
    .replace(secretPattern, '$1"[REDACTED]"')
    .replace(bearerPattern, 'Bearer [REDACTED]')
    .replace(emailPattern, '[REDACTED EMAIL]')
    .replace(phonePattern, '[REDACTED PHONE]')
    .slice(0, 1800);
}

export function recordIssueRequestId(requestId: string) {
  if (!requestId || requestIds.includes(requestId)) return;
  requestIds.push(requestId);
  while (requestIds.length > MAX_REQUEST_IDS) requestIds.shift();
}

export function getIssueRequestIds() {
  return [...requestIds];
}

export function getIssueClientLogs() {
  return [...clientLogs];
}

export function clearIssueDiagnostics() {
  clientLogs.length = 0;
  requestIds.length = 0;
}

export function startIssueConsoleCapture() {
  if (captureStarted) return () => {};
  captureStarted = true;
  const originalLog = console.log;
  const originalInfo = console.info;
  const originalWarn = console.warn;
  const originalError = console.error;
  const capture = (method: string, args: unknown[]) => {
    try {
      const message = args.map((arg) => {
        if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
        if (typeof arg === 'string') return arg;
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      }).join(' ');
      clientLogs.push(`${new Date().toISOString()} ${method} ${redactIssueDiagnostic(message)}`);
      while (clientLogs.length > MAX_LOGS) clientLogs.shift();
    } catch {
      // Keep diagnostic capture from changing the application's console behavior.
    }
  };
  console.log = (...args) => { capture('LOG', args); originalLog.apply(console, args); };
  console.info = (...args) => { capture('INFO', args); originalInfo.apply(console, args); };
  console.warn = (...args) => { capture('WARN', args); originalWarn.apply(console, args); };
  console.error = (...args) => { capture('ERROR', args); originalError.apply(console, args); };

  return () => {
    console.log = originalLog;
    console.info = originalInfo;
    console.warn = originalWarn;
    console.error = originalError;
    captureStarted = false;
  };
}
