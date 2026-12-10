#!/usr/bin/env node

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const GENERATED_ROOT = join(process.cwd(), 'src-generated');
const LEGACY_APP_UTILS_IMPORT = '@hs-src/hosanna-bridge-lib/AppUtils';
const CORE_APP_UTILS_IMPORT = '@hs-src/hosanna-bridge-core/AppUtils';

async function rewriteGeneratedImports(dir) {
  const entries = await readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await rewriteGeneratedImports(path);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.ts')) {
      continue;
    }

    const content = await readFile(path, 'utf8');
    if (!content.includes(LEGACY_APP_UTILS_IMPORT)) {
      continue;
    }

    await writeFile(path, content.replaceAll(LEGACY_APP_UTILS_IMPORT, CORE_APP_UTILS_IMPORT));
  }
}

await rewriteGeneratedImports(GENERATED_ROOT);
