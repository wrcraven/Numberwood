/**
 * Hosted preview only: inline the built JS and CSS into index.html so the
 * page runs from one document inside a sandboxed frame (no cross-origin
 * module loads). Usage: node scripts/inline-preview.ts <outDir>
 *
 * Recorded voice lines stay beside the page in 16 JSON pack files (voices/pack-<x>.json, each an array of base64 clips,
 * clips grouped by the first letter of their name), each fetched once when a
 * line in it is first needed (see loadBytes in src/audio/music.ts). The page
 * stays small, the voices no longer count against the single-document cap,
 * and an unchanged pack need not be uploaded again. Publish index.html together
 * with the files listed in <outDir>/voice-files.txt.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('usage: inline-preview.ts <outDir>');
const packs = new Map<string, string[]>();
let html = readFileSync(join(dir, 'index.html'), 'utf8');
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/, (_m, file: string) => {
  const js = readFileSync(join(dir, file), 'utf8')
    .replace(/\/\/# sourceMappingURL=.*$/m, '')
    // recorded voice lines stay files beside the page, fetched by relative path
    .replace(/new URL\(`([0-9a-f]{12}-[^`]+\.m4a)`,\s*import\.meta\.url\)\.href/g, (_u, name: string) => {
      const file = `voices/pack-${name[0]}.json`;
      const pack = packs.get(file) ?? [];
      pack.push(readFileSync(join(dir, 'assets', name)).toString('base64'));
      packs.set(file, pack);
      return JSON.stringify(`voicepack:${file}:${pack.length - 1}`);
    })
    // other audio (the music) becomes a data: URL; the game decodes it itself
    .replace(/new URL\(`([^`]+\.(m4a|mp3))`,\s*import\.meta\.url\)\.href/g, (_u, name: string, ext: string) => {
      const mime = ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
      return `\`data:${mime};base64,${readFileSync(join(dir, 'assets', name)).toString('base64')}\``;
    })
    .replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/, (_m, file: string) => `<style>\n${readFileSync(join(dir, file), 'utf8')}\n</style>`);
if (/src="\.\/assets|href="\.\/assets/.test(html)) throw new Error('an asset was not inlined');
html = html.replace(/^<!doctype html>/i, '<!DOCTYPE html>');
writeFileSync(join(dir, 'index.html'), html);
mkdirSync(join(dir, 'voices'), { recursive: true });
for (const [file, clips] of packs) writeFileSync(join(dir, file), JSON.stringify(clips));
writeFileSync(join(dir, 'voice-files.txt'), [...packs.keys()].sort().join('\n') + '\n');
console.log(`inlined: ${(html.length / 1024).toFixed(0)} kB; ${[...packs.keys()].length} voice packs beside it`);
