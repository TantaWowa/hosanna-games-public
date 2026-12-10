import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceAssets = path.join(root, 'assets');
const targetAssets = path.join(root, 'dist', 'assets');

await mkdir(targetAssets, { recursive: true });
await cp(sourceAssets, targetAssets, {
  recursive: true,
  force: true,
  filter: (source) => !path.basename(source).startsWith('.'),
});

console.info(`[copy-web-runtime-assets] Copied ${sourceAssets} -> ${targetAssets}`);
