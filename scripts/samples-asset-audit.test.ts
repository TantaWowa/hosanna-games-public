import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SCAN_ROOTS = ['src', 'assets', 'asset-bundles', 'public', 'platforms', 'scripts'];
const TEXT_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.brs', '.xml', '.md', '.yml', '.yaml']);
const PKG_ASSET_REFERENCE = /pkg:\/(?:assets|asset-bundles)\/[^\s"'`)<>]+/g;

const INTENTIONAL_MISSING_REFERENCES = new Set([
  'pkg:/asset-bundles/mini-golf/images/missing.png',
  'pkg:/assets/app.png',
  'pkg:/assets/images/icons/does-not-exist@res.png',
  'pkg:/assets/meta/build-config.nonexistent.json',
]);

function trackedOrUnignoredFiles(...paths: string[]): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...paths], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
    .filter((file) => existsSync(join(ROOT, file)))
    .filter((file) => TEXT_EXTENSIONS.has(extname(file)));
}

function trackedOrUnignoredPaths(...paths: string[]): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', ...paths], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
    .filter((file) => existsSync(join(ROOT, file)));
}

function remoteBundleAssetReferences(files: string[]): Set<string> {
  const references = new Set<string>();
  for (const file of files) {
    if (!file.endsWith('/asset-bundle.json')) continue;
    const descriptor = JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as {
      assets?: { key?: unknown; url?: unknown }[];
    };
    const assets = descriptor.assets;
    if (!Array.isArray(assets)) continue;
    for (const asset of assets) {
      if (
        typeof asset.key === 'string' &&
        typeof asset.url === 'string' &&
        (asset.url.startsWith('https://') || asset.url.startsWith('http://'))
      ) {
        references.add(asset.key);
      }
    }
  }
  return references;
}

function isRemoteBundleReference(reference: string, remoteReferences: Set<string>): boolean {
  if (remoteReferences.has(reference)) return true;
  if (!reference.endsWith('/')) return false;
  for (const remoteReference of remoteReferences) {
    if (remoteReference.startsWith(reference)) return true;
  }
  return false;
}

function referencesIn(file: string): string[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  return Array.from(text.matchAll(PKG_ASSET_REFERENCE), ([match]) => match.replace(/[),.;:]+$/g, ''));
}

function candidateAssetPaths(reference: string): string[] {
  let assetPath = reference.replace(/^pkg:\//, '').split('?')[0].split('#')[0];
  const commaIndex = assetPath.indexOf(',');
  if (commaIndex !== -1) {
    assetPath = assetPath.slice(0, commaIndex);
  }
  if (assetPath.includes('@res')) {
    return [assetPath.replace('@res', '-fhd'), assetPath.replace('@res', '-hd')];
  }
  return [assetPath];
}

function isManagedGeneratedReference(reference: string): boolean {
  return (
    reference.startsWith('pkg:/assets/meta/build-config') ||
    reference.startsWith('pkg:/assets/meta/build-info') ||
    reference.includes('/debug-flags')
  );
}

function isDynamicReference(reference: string): boolean {
  return reference.includes('${') || reference.includes('{') || reference.includes('}');
}

describe('sample asset references', () => {
  it('resolves tracked pkg asset references to sample-owned assets', () => {
    const missing: string[] = [];
    const availableAssetPathList = trackedOrUnignoredPaths('assets', 'asset-bundles');
    const availableAssetPaths = new Set(availableAssetPathList);
    const remoteReferences = remoteBundleAssetReferences(
      availableAssetPathList.filter((file) => file.endsWith('/asset-bundle.json'))
    );

    for (const file of trackedOrUnignoredFiles(...SCAN_ROOTS)) {
      for (const reference of referencesIn(file)) {
        if (
          isDynamicReference(reference) ||
          isManagedGeneratedReference(reference) ||
          isRemoteBundleReference(reference, remoteReferences) ||
          INTENTIONAL_MISSING_REFERENCES.has(reference)
        ) {
          continue;
        }

        const candidates = candidateAssetPaths(reference);
        if (
          !candidates.some((assetPath) =>
            assetPath.endsWith('/')
              ? availableAssetPathList.some((availablePath) => availablePath.startsWith(assetPath))
              : availableAssetPaths.has(assetPath)
          )
        ) {
          missing.push(`${file}: ${reference} -> ${candidates.join(' or ')}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
