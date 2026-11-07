// Phase 2 PR 10 (file 06 §5): Sentry, errors only — env-gated so the SDK
// is inert until SENTRY_DSN exists (Owner decision of record: YES, free
// tier, no tracing, no replay). The requestId tag ties a Sentry issue back
// to the same correlation id the logs carry.
export async function register() {
  if (!process.env.SENTRY_DSN) return;
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const Sentry = await import('@sentry/nextjs');
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      tracesSampleRate: 0,
    });
  }
}

export async function onRequestError(error: unknown, request: {
  headers: Headers;
}) {
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import('@sentry/nextjs');
  Sentry.withScope((scope) => {
    const requestId = request.headers.get('x-request-id');
    if (requestId) scope.setTag('requestId', requestId);
    Sentry.captureException(error);
  });
}
