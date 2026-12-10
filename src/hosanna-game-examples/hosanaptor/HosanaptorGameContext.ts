import type { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import type { GameAssetBundleState } from '@hs-src/hosanna-game/assets/GameAssetBundleTypes';
import type { GameAssetBundleManager } from '@hs-src/hosanna-game/assets/GameAssetBundleManager';

const HOSANAPTOR_BUNDLE_ID = 'hosanaptor';
const HOSANAPTOR_BUNDLE_ROOT = 'pkg:/asset-bundles/hosanaptor/';

interface HosanaptorManifestAsset {
  path?: string;
  state?: string;
}

interface HosanaptorBundleManifest {
  assets?: Record<string, HosanaptorManifestAsset>;
}

export interface HosanaptorGameContext {
  screenWidth: number;
  screenHeight: number;
  audioManager: AudioManager;
  assetBundles: GameAssetBundleState[];
  assetBundleManager?: GameAssetBundleManager;
  targetProfile?: string;
  navigateToMenu(): void;
}

export function getHosanaptorBundleState(context: HosanaptorGameContext): GameAssetBundleState | undefined {
  const bundles = context.assetBundles;
  for (let i = 0; i < bundles.length; i++) {
    const bundle = bundles[i];
    if (bundle.bundleId === HOSANAPTOR_BUNDLE_ID) {
      return bundle;
    }
  }
  return undefined;
}

export function getHosanaptorBundleStatus(context: HosanaptorGameContext): string {
  const bundle = getHosanaptorBundleState(context);
  return bundle ? bundle.state : 'not-loaded';
}

export function resolveHosanaptorAssetUri(context: HosanaptorGameContext, uri: string): string {
  if (uri.indexOf(HOSANAPTOR_BUNDLE_ROOT) !== 0) {
    return uri;
  }
  const bundle = getHosanaptorBundleState(context);
  if (!bundle || bundle.state !== 'ready') {
    return uri;
  }
  const manifest = bundle.manifest as HosanaptorBundleManifest | undefined;
  const asset = manifest?.assets?.[uri];
  if (!asset || asset.state === 'failed' || !asset.path) {
    return uri;
  }
  return asset.path;
}
