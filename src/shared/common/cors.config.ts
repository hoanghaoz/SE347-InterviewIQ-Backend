// Allowed browser origins, shared by HTTP (main.ts) and WebSocket gateways.
// Set CORS_ORIGINS to a comma-separated list (e.g. the Vercel domain) in production.
// Unset, it falls back to the default React dev server ports.
const DEFAULT_CORS_ORIGINS = ['http://localhost:5173', 'http://localhost:3000'];

/**
 * Read lazily, never into a module-level constant: `@WebSocketGateway({ cors })`
 * is evaluated when its file is imported, before ConfigModule has loaded `.env`.
 */
export function getCorsOrigins(
  raw: string | undefined = process.env.CORS_ORIGINS,
): string[] {
  const configured = (raw ?? '')
    .split(',')
    // An origin never ends with "/", but people paste URLs that do.
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
  return configured.length > 0 ? configured : DEFAULT_CORS_ORIGINS;
}

/**
 * Callback form of the allow-list, accepted by `enableCors` and Socket.IO.
 * Requests without an Origin header (curl, server-to-server) are not browser
 * cross-origin requests, so CORS does not apply to them.
 */
export function corsOriginCallback(
  origin: string | undefined,
  callback: (error: Error | null, allow?: boolean) => void,
): void {
  callback(null, !origin || getCorsOrigins().includes(origin));
}
