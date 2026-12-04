const MAX_LOGS = 100;
const MAX_REQUEST_IDS = 50;
const clientLogs = [];
const requestIds = [];
const secretPattern = /(["']?(?:authorization|password|token|secret|api[_-]?key)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;
const bearerPattern = /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const phonePattern = /(?<!\d)(?:\+?\d[\d ()-]{7,}\d)(?!\d)/g;

export function redactDiagnosticText(value) {
  return String(value ?? '')
    .replace(secretPattern, '$1"[REDACTED]"')
    .replace(bearerPattern, 'Bearer [REDACTED]')
    .replace(emailPattern, '[REDACTED EMAIL]')
    .replace(phonePattern, '[REDACTED PHONE]')
    .slice(0, 1800);
}

export function recordRequestId(requestId) {
  if (!requestId || requestIds.includes(requestId)) return;
  requestIds.push(requestId);
  while (requestIds.length > MAX_REQUEST_IDS) requestIds.shift();
}

export function getRecentRequestIds() {
  return [...requestIds];
}

export function getRecentClientLogs() {
  return [...clientLogs];
}

export function clearIssueDiagnostics() {
  clientLogs.length = 0;
  requestIds.length = 0;
}

export function startIssueConsoleCapture() {
  const methods = ['log', 'info', 'warn', 'error'];
  const originals = new Map();
  methods.forEach((method) => {
    const original = console[method];
    originals.set(method, original);
    console[method] = (...args) => {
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
        clientLogs.push(`${new Date().toISOString()} ${method.toUpperCase()} ${redactDiagnosticText(message)}`);
        while (clientLogs.length > MAX_LOGS) clientLogs.shift();
      } catch {
        // Diagnostic capture must not interfere with the application's console.
      }
      original.apply(console, args);
    };
  });
  return () => originals.forEach((original, method) => {
    console[method] = original;
  });
}
