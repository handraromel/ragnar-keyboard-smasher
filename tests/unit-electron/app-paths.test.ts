import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { mimeFor, resolveAppPath } from '../../electron/app-paths';

const ROOT = '/opt/ragnar/dist';

describe('resolveAppPath', () => {
  it('maps paths inside the root', () => {
    expect(resolveAppPath(ROOT, '/index.html')).toBe(path.join(ROOT, 'index.html'));
    expect(resolveAppPath(ROOT, '/assets/index-abc.js')).toBe(
      path.join(ROOT, 'assets/index-abc.js'),
    );
    expect(resolveAppPath(ROOT, '/fonts/fredoka.woff2')).toBe(
      path.join(ROOT, 'fonts/fredoka.woff2'),
    );
  });

  it('serves index.html for the root', () => {
    expect(resolveAppPath(ROOT, '/')).toBe(path.join(ROOT, 'index.html'));
    expect(resolveAppPath(ROOT, '')).toBe(path.join(ROOT, 'index.html'));
  });

  it.each([
    '/../secret',
    '/../../etc/passwd',
    '/assets/../../secret',
    '/%2e%2e/secret',
    '/%2e%2e%2f%2e%2e%2fetc/passwd',
    '/..%2fsecret',
    '//etc/passwd/../../../x',
    '/foo\0bar',
    '/%00',
    '/%',
    '/%E0%A4%A',
    '/..',
  ])('refuses %j', (p) => {
    expect(resolveAppPath(ROOT, p)).toBeNull();
  });

  it('refuses a sibling directory that merely shares the root prefix', () => {
    expect(resolveAppPath(ROOT, '/../dist-evil/x')).toBeNull();
  });

  it('a leading double slash cannot reach an absolute path', () => {
    expect(resolveAppPath(ROOT, '//etc/passwd')).toBe(path.join(ROOT, 'etc/passwd'));
  });
});

describe('mimeFor', () => {
  it.each([
    ['a.html', 'text/html; charset=utf-8'],
    ['a.js', 'text/javascript; charset=utf-8'],
    ['a.css', 'text/css; charset=utf-8'],
    ['a.woff2', 'font/woff2'],
    ['a.svg', 'image/svg+xml'],
    ['a.ogg', 'audio/ogg'],
    ['A.PNG', 'image/png'],
    ['a.bin', 'application/octet-stream'],
    ['noext', 'application/octet-stream'],
  ])('%s → %s', (file, mime) => {
    expect(mimeFor(file)).toBe(mime);
  });
});
