import { createGameFont, registerGameFont, type GameFont } from '@hs-src/hosanna-game/core/GameFont';
import {
  getHosanaptorBundleStatus,
  resolveHosanaptorAssetUri,
  type HosanaptorGameContext,
} from './HosanaptorGameContext';

export const HOSANAPTOR_TITLE_FONT_FAMILY = 'Orbitron';
export const HOSANAPTOR_HEADING_FONT_FAMILY = 'Oxanium Bold';
export const HOSANAPTOR_BODY_FONT_FAMILY = 'Oxanium Regular';
export const HOSANAPTOR_BODY_BOLD_FONT_FAMILY = 'Oxanium SemiBold';

const FONT_URIS = [
  'pkg:/asset-bundles/hosanaptor/fonts/Orbitron-Bold.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Orbitron-Medium.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Oxanium-Regular.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Oxanium-Bold.ttf',
  'pkg:/asset-bundles/hosanaptor/fonts/Oxanium-SemiBold.ttf',
];

let registered = false;
let logged = false;

export function ensureHosanaptorFonts(context: HosanaptorGameContext): boolean {
  if (registered) {
    return true;
  }
  if (context.targetProfile === 'roku') {
    let count = 0;
    for (let i = 0; i < FONT_URIS.length; i++) {
      if (registerGameFont(FONT_URIS[i])) {
        count++;
      }
    }
    registered = count > 0;
    if (!logged) {
      console.info('[hosanaptor fonts] registered=' + String(count)
        + ' resolved=0'
        + ' requested=' + String(FONT_URIS.length)
        + ' first=' + FONT_URIS[0]);
      logged = true;
    }
    return registered;
  }
  if (getHosanaptorBundleStatus(context) !== 'ready') {
    return false;
  }
  let count = 0;
  let resolved = 0;
  let firstResolved = '';
  for (let i = 0; i < FONT_URIS.length; i++) {
    const resolvedUri = resolveHosanaptorAssetUri(context, FONT_URIS[i]);
    if (resolvedUri !== FONT_URIS[i]) {
      resolved++;
      if (firstResolved === '') {
        firstResolved = resolvedUri;
      }
      if (registerGameFont(resolvedUri)) {
        count++;
      }
    }
  }
  registered = count > 0;
  if (!logged) {
    console.info('[hosanaptor fonts] registered=' + String(count)
      + ' resolved=' + String(resolved)
      + ' requested=' + String(FONT_URIS.length)
      + ' first=' + firstResolved);
    logged = true;
  }
  return registered;
}

export function createHosanaptorTitleFont(size: number): GameFont {
  return createGameFont(size, true, false, HOSANAPTOR_TITLE_FONT_FAMILY);
}

export function createHosanaptorHeadingFont(size: number): GameFont {
  return createGameFont(size, false, false, HOSANAPTOR_HEADING_FONT_FAMILY);
}

export function createHosanaptorBodyFont(size: number, bold = false): GameFont {
  return createGameFont(size, false, false, bold ? HOSANAPTOR_BODY_BOLD_FONT_FAMILY : HOSANAPTOR_BODY_FONT_FAMILY);
}
