import { defineConfig, type Plugin } from 'vitest/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CSP_META } from './shared/csp.ts';
import { tokensCss } from './src/game/palette.ts';

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Generates `src/styles/tokens.css` from `palette.ts` (§3.6) when Vite starts (dev and build), so
 * CSS and canvas share one colour table. The file is git-ignored; never edit it by hand.
 */
function paletteTokens(): Plugin {
  const file = path.join(root, 'src/styles/tokens.css');
  const write = (): void => {
    const css = tokensCss();
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== css) {
      fs.writeFileSync(file, css);
    }
  };
  return {
    name: 'ragnar-palette-tokens',
    configResolved: write,
    handleHotUpdate({ file: changed, server }) {
      if (changed.endsWith(path.join('src', 'game', 'palette.ts'))) {
        write();
        server.ws.send({ type: 'full-reload' });
      }
    },
  };
}

/** Adds the CSP meta tag to the production HTML only (the dev server needs inline HMR code). */
function cspMeta(): Plugin {
  return {
    name: 'ragnar-csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_META },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  base: './',
  plugins: [paletteTokens(), cspMeta()],
  build: {
    outDir: 'dist',
    target: 'es2023',
    modulePreload: { polyfill: false },
  },
  server: { port: 5173, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/unit-electron/**/*.test.ts'],
    environment: 'node',
  },
});
