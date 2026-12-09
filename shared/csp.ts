/**
 * Single source for the Content-Security-Policy (§8): one directive list, two renderings.
 * `frame-ancestors` is ignored (and warned about) in a meta tag, so only the header form has it;
 * the web deployment must send that header itself.
 */
const DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
] as const;

/** Response-header form (desktop `app://` handler, web server). */
export const CSP = [...DIRECTIVES, "frame-ancestors 'none'"].join('; ');

/** `<meta http-equiv>` form (static web hosting without header control). */
export const CSP_META = DIRECTIVES.join('; ');

/** Headers added to every `app://` response (§8, §7.5). */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
