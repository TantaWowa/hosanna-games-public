import type { GameExampleContext } from './types';

interface LegacyAssetBundleManifestAsset {
  key: string;
  url?: string;
  fileName?: string;
}

interface GameAssetBundleManifestAsset {
  url?: string;
  path?: string;
  state?: string;
  fileName?: string;
}

interface GameAssetBundleManifest {
  assets?: LegacyAssetBundleManifestAsset[] | Record<string, GameAssetBundleManifestAsset>;
}

export function resolveGameAssetBundleUri(
  context: GameExampleContext,
  bundleId: string,
  key: string,
  fallback = '',
): string {
  for (const state of context.assetBundles) {
    if (state.bundleId !== bundleId || state.state !== 'ready' || !state.manifest) {
      continue;
    }
    const assets = (state.manifest as GameAssetBundleManifest).assets;
    if (!assets) {
      continue;
    }
    if (Array.isArray(assets)) {
      for (const asset of assets) {
        if (asset.key === key && asset.url) {
          return asset.url;
        }
      }
      continue;
    }
    const asset = assets[key];
    if (asset && asset.state === 'ready' && asset.path) {
      return asset.path;
    }
  }
  return fallback;
}

export function resolveGameAssetUri(
  context: GameExampleContext,
  uri: string,
): string {
  const bundlePath = parseAssetBundleUri(uri);
  if (!bundlePath) {
    return uri;
  }
  for (const state of context.assetBundles) {
    if (state.bundleId !== bundlePath.bundleId || state.state !== 'ready' || !state.manifest) {
      continue;
    }
    const assets = (state.manifest as GameAssetBundleManifest).assets;
    if (!assets) {
      continue;
    }
    if (Array.isArray(assets)) {
      for (const asset of assets) {
        if (isMatchingAsset(asset.url, asset.fileName, uri, bundlePath.relativePath)) {
          return asset.url || uri;
        }
      }
      continue;
    }
    for (const key of Object.keys(assets)) {
      const asset = assets[key];
      if (asset && isMatchingAsset(asset.url, asset.fileName, uri, bundlePath.relativePath)) {
        if (asset.state === undefined || asset.state === 'ready') {
          return asset.path || asset.url || uri;
        }
      }
    }
  }
  return uri;
}

export function resolveGameAssetUris(context: GameExampleContext, uris: string[]): string[] {
  const resolved: string[] = [];
  for (const uri of uris) {
    resolved.push(resolveGameAssetUri(context, uri));
  }
  return resolved;
}

function parseAssetBundleUri(uri: string): { bundleId: string; relativePath: string } | undefined {
  const prefix = 'asset-bundles/';
  const index = uri.indexOf(prefix);
  if (index < 0) {
    return undefined;
  }
  const remainder = uri.substring(index + prefix.length);
  const slashIndex = remainder.indexOf('/');
  if (slashIndex <= 0) {
    return undefined;
  }
  return {
    bundleId: remainder.substring(0, slashIndex),
    relativePath: remainder.substring(slashIndex + 1),
  };
}

function isMatchingAsset(assetUrl: string | undefined, fileName: string | undefined, originalUri: string, relativePath: string): boolean {
  if (assetUrl) {
    if (assetUrl === originalUri || assetUrl.indexOf('/' + relativePath) >= 0) {
      return true;
    }
  }
  if (fileName) {
    if (fileName === relativePath || relativePath.substring(relativePath.length - fileName.length) === fileName) {
      return true;
    }
  }
  return false;
}
