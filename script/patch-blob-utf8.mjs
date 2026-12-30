// @vercel/blob 3.0.1 treats UTF-8 JSON bytes as Latin-1 when global atob exists.
// Fix only the JSON text decoder. Per-file scope checks and signing are unchanged.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve('@vercel/blob'));
const pkg = JSON.parse(await readFile(join(dist, '../package.json'), 'utf8'));
if (pkg.version !== '3.0.1') throw new Error('Review the Blob UTF-8 compatibility patch before changing SDK versions.');
let found = 0;
for (const file of await readdir(dist)) {
  if (!/^chunk-.*\.(?:c?js)$/.test(file)) continue;
  const filename = join(dist, file);
  const original = await readFile(filename, 'utf8');
  const source = original.replace(/\r\n/g, '\n');
  const start = source.indexOf('function base64UrlDecodeToString(segment) {');
  if (start < 0) continue;
  found++;
  const end = source.indexOf('\n}', start) + 2;
  const decoder = source.slice(start, end);
  if (decoder.includes('fiscus UTF-8 JSON')) continue;
  const before = 'return atob(base64);';
  if (!decoder.includes(before)) throw new Error('Unexpected Blob JSON decoder; compatibility patch was not applied.');
  const after = 'return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(base64), char => char.charCodeAt(0))); /* fiscus UTF-8 JSON */';
  await writeFile(filename, source.slice(0, start) + decoder.replace(before, after) + source.slice(end));
}
if (found !== 2) throw new Error('Expected both ESM and CommonJS Blob JSON decoders.');
console.log('Blob UTF-8 filename compatibility verified (file scope and signing unchanged).');
