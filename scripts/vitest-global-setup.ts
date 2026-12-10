import { existsSync } from 'fs';
import { resolve } from 'path';
import { spawnSync } from 'child_process';

export default function setup() {
  const generatedMap = resolve(__dirname, '../src-generated/async/AsyncManager-generated-map.ts');
  if (existsSync(generatedMap)) {
    return;
  }

  const result = spawnSync('npx', ['hst', 'generate', '--rootFolder', './src'], {
    cwd: resolve(__dirname, '..'),
    stdio: 'inherit',
    shell: false,
  });

  if (result.status !== 0) {
    throw new Error(`Failed to generate Hosanna async test files; hst exited with ${result.status ?? 'unknown status'}`);
  }
}
