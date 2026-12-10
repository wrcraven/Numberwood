import { defineConfig, type Plugin } from 'vitest/config';

/**
 * Production builds get a strict CSP: the game itself makes no third-party requests.
 * `--mode preview` (private hosted preview inside a sandboxed frame) relies on the host's CSP instead,
 * because 'self' does not match a sandboxed frame's opaque origin.
 */
const csp = (): Plugin => ({
  name: 'numberwood-csp',
  apply: (_config, env) => env.command === 'build' && env.mode !== 'preview',
  transformIndexHtml: (html) =>
    html.replace(
      '<meta name="referrer"',
      `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'" />\n    <meta name="referrer"`,
    ),
});

/** Hosted preview only: a short description for the host's search. */
const previewMeta = (): Plugin => ({
  name: 'numberwood-preview-meta',
  apply: (_config, env) => env.command === 'build' && env.mode === 'preview',
  transformIndexHtml: (html) =>
    html.replace(
      '</title>',
      `</title>\n    <meta name="claude:search" content="Early prototype of a 3D woodland adventure for children where number puzzles are how magic works. Walk a small animal around a low-poly forest, talk to a beaver inventor, plan a bridge repair with a maths question and place 12 deck planks over a stream. Works with touch controls or keyboard." />`,
    ),
});

export default defineConfig({
  base: './',
  plugins: [csp(), previewMeta()],
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 800 },
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
});
