// One-shot device deploy for the Roku game channel: build (device profile) ->
// zip the pkg -> sideload to a Roku over ECP/plugin_install.
//
// This exists so the "build with HS_BUILD_PROFILE=device, then install" dance is
// a single reproducible command. Building WITHOUT HS_BUILD_PROFILE=device bakes
// game.assetBaseUrl to the default dev host, so a device fetches bundles from a
// dead URL and serves stale cached assets — the exact failure this wraps away.
//
// Usage:
//   ROKU_IP=<ROKU_IP> ROKU_PASS=<DEVELOPER_PASSWORD> npm run roku:device:deploy
//
// Env:
//   ROKU_IP        target device (required)
//   ROKU_USER      dev-console user (default rokudev)
//   ROKU_PASS      dev-console password (required)
//   HS_BUILD_PROFILE  build profile (default device); pass through to the build
//   ROKU_DELETE=1  delete the existing channel first (flushes stale bundle cache)
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROKU_IP = process.env.ROKU_IP;
const ROKU_USER = process.env.ROKU_USER ?? 'rokudev';
const ROKU_PASS = process.env.ROKU_PASS;
const PROFILE = process.env.HS_BUILD_PROFILE ?? 'device';
const PKG_DIR = path.join(root, 'out', 'roku-game', 'pkg');

if (!ROKU_IP || !ROKU_PASS) {
  throw new Error('ROKU_IP and ROKU_PASS are required');
}

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', cwd: root, ...opts });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} exited with ${result.status ?? result.signal}`);
  }
  return result;
}

// curl with digest auth; returns stdout. Throws on non-zero exit.
function curlPluginInstall(fields) {
  const args = ['-sS', '--user', `${ROKU_USER}:${ROKU_PASS}`, '--digest'];
  for (const [k, v] of fields) {
    args.push('-F', `${k}=${v}`);
  }
  args.push(`http://${ROKU_IP}/plugin_install`);
  const result = spawnSync('curl', args, { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`curl plugin_install failed: ${result.stderr || result.status}`);
  }
  return result.stdout ?? '';
}

function reportStatus(html, label) {
  const matches = [...html.matchAll(/color="red">([^<]+)</g)].map((m) => m[1].trim());
  const line = matches.join(' | ') || '(no status line returned)';
  console.info(`[roku-device-deploy] ${label}: ${line}`);
  return line;
}

console.info(`[roku-device-deploy] building game (HS_BUILD_PROFILE=${PROFILE})`);
run('npm', ['run', 'roku:game:build:debug'], { env: { ...process.env, HS_BUILD_PROFILE: PROFILE } });

const zipPath = path.join(mkdtempSync(path.join(os.tmpdir(), 'rd-deploy-')), 'roku-game.zip');
console.info(`[roku-device-deploy] zipping ${PKG_DIR} -> ${zipPath}`);
run('zip', ['-rq', zipPath, '.', '-x', '.*'], { cwd: PKG_DIR });

if (process.env.ROKU_DELETE === '1') {
  console.info(`[roku-device-deploy] deleting existing channel on ${ROKU_IP} (flush cache)`);
  reportStatus(curlPluginInstall([['mysubmit', 'Delete']]), 'delete');
}

console.info(`[roku-device-deploy] installing to ${ROKU_IP}`);
const installStatus = reportStatus(
  curlPluginInstall([['mysubmit', 'Install'], ['archive', `@${zipPath}`], ['passwd', '']]),
  'install',
);

if (!/Install Success|Identical to previous/.test(installStatus)) {
  throw new Error(`[roku-device-deploy] install did not succeed: ${installStatus}`);
}
console.info(`[roku-device-deploy] done -> ${ROKU_IP}`);
