/**
 * Hosted preview only: inline the built JS and CSS into index.html so the
 * page runs from one document inside a sandboxed frame (no cross-origin
 * module loads). Usage: node scripts/inline-preview.ts <outDir>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: inline-preview.ts <outDir>');
let html = readFileSync(join(dir, 'index.html'), 'utf8');
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/, (_m, file: string) => {
  const js = readFileSync(join(dir, file), 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/, (_m, file: string) => `<style>\n${readFileSync(join(dir, file), 'utf8')}\n</style>`);
if (/src="\.\/assets|href="\.\/assets/.test(html)) throw new Error('an asset was not inlined');
html = html.replace(/^<!doctype html>/i, '<!DOCTYPE html>');
writeFileSync(join(dir, 'index.html'), html);
console.log(`inlined: ${(html.length / 1024).toFixed(0)} kB`);
