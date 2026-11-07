// Single-line JSON logging (file 06 §1): Vercel parses console JSON
// natively, so one console call per event is the whole pipeline. One line
// reads: { t, level, module, event, requestId, ...context }.
//
// Dependency-free by design — the backup script imports this outside any
// request scope, so no Next imports may live here.

export type LogLevel = "debug" | "info" | "warn" | "error";

// Denylist keys + the URL sweep generalize the dump-error redaction
// (c974fe6) to every log line: credentials, tokens, hashes and connection
// strings can never survive into the log stream.
const SENSITIVE_KEY =
  /pass|token|secret|hash|authorization|cookie|databaseurl|connstring/i;
const DB_URL_PATTERN = /postgres(ql)?:\/\/\S+/g;

function redactValue(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(DB_URL_PATTERN, "<database-url>");
  }
  if (Array.isArray(value)) return value.map(redactValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, val]) => [
        key,
        SENSITIVE_KEY.test(key) ? "[redacted]" : redactValue(val),
      ])
    );
  }
  return value;
}

export type Logger = {
  debug(event: string, context?: Record<string, unknown>): void;
  info(event: string, context?: Record<string, unknown>): void;
  warn(event: string, context?: Record<string, unknown>): void;
  error(event: string, context?: Record<string, unknown>): void;
};

// One bound logger per request (or per backup run): the requestId rides in
// every line this request emits.
export function bindLogger(module: string, requestId: string | null): Logger {
  const emit =
    (level: LogLevel) =>
    (event: string, context?: Record<string, unknown>): void => {
      const safeContext = (redactValue(context ?? {}) ??
        {}) as Record<string, unknown>;
      const line = {
        t: new Date().toISOString(),
        level,
        module,
        event,
        requestId,
        ...safeContext,
      };
      const text = JSON.stringify(line);
      if (level === "error") console.error(text);
      else if (level === "warn") console.warn(text);
      else console.log(text);
    };
  return {
    debug: emit("debug"),
    info: emit("info"),
    warn: emit("warn"),
    error: emit("error"),
  };
}
