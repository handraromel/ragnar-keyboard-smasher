import fs from 'node:fs/promises';
import { protocol } from 'electron';
import { SECURITY_HEADERS } from '../shared/csp';
import { mimeFor, resolveAppPath } from './app-paths';
import type { Logger } from './logger';

export const APP_SCHEME = 'app';
export const APP_HOST = 'bundle';
export const APP_ENTRY_URL = `${APP_SCHEME}://${APP_HOST}/index.html`;

/**
 * Must run before `app.ready`. Without `standard` + `secure`, localStorage and IndexedDB (settings,
 * profile picture) do not persist on a custom scheme (§7.5).
 */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

/** Serves only files inside `root` (= `dist/`), with the CSP and the other security headers. */
export function serveApp(root: string, logger: Logger): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const headers = { ...SECURITY_HEADERS };
    const url = new URL(request.url);
    if (url.host !== APP_HOST || (request.method !== 'GET' && request.method !== 'HEAD')) {
      return new Response('Forbidden', { status: 403, headers });
    }
    const file = resolveAppPath(root, url.pathname);
    if (file === null) {
      logger.warn(`Blocked app:// path: ${url.pathname}`);
      return new Response('Forbidden', { status: 403, headers });
    }
    try {
      const body = await fs.readFile(file);
      return new Response(request.method === 'HEAD' ? null : body, {
        status: 200,
        headers: { ...headers, 'Content-Type': mimeFor(file) },
      });
    } catch (err) {
      const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
      if (!missing) logger.error(`app:// read failed for ${url.pathname}: ${String(err)}`);
      return new Response(missing ? 'Not found' : 'Server error', {
        status: missing ? 404 : 500,
        headers,
      });
    }
  });
}
