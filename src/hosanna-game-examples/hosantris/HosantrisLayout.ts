import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';

export interface HosantrisLayout {
  rootWidth: number;
  rootHeight: number;
  viewerX: number;
  viewerY: number;
  viewerScale: number;
  uiScale: number;
  logoX: number;
  logoY: number;
  logoWidth: number;
  logoHeight: number;
  uiX: number;
  uiY: number;
  scorePanelX: number;
  scorePanelY: number;
  scorePanelWidth: number;
  scorePanelHeight: number;
  nextPanelX: number;
  nextPanelY: number;
  nextPanelWidth: number;
  nextPanelHeight: number;
  nextBlocksX: number;
  nextBlocksY: number;
  nextCellSize: number;
  gameOverX: number;
  gameOverY: number;
}

const TV_WIDTH = 1920;
const TV_HEIGHT = 1080;

function scaleValue(value: number, scale: number): number {
  return Math.round(value * scale);
}

export function getHosantrisLayout(
  device: IHosannaDevice
): HosantrisLayout {
  const rootWidth = device?.resolutionInfo?.width ?? TV_WIDTH;
  const rootHeight = device?.resolutionInfo?.height ?? TV_HEIGHT;
  const scale = Math.min(rootWidth / TV_WIDTH, rootHeight / TV_HEIGHT);
  return {
    rootWidth,
    rootHeight,
    viewerX: scaleValue(720, scale),
    viewerY: scaleValue(142, scale),
    viewerScale: scale,
    uiScale: scale,
    logoX: scaleValue(90, scale),
    logoY: scaleValue(190, scale),
    logoWidth: scaleValue(560, scale),
    logoHeight: scaleValue(192, scale),
    uiX: scaleValue(1210, scale),
    uiY: scaleValue(170, scale),
    scorePanelX: 0,
    scorePanelY: 0,
    scorePanelWidth: 360,
    scorePanelHeight: 530,
    nextPanelX: 0,
    nextPanelY: 575,
    nextPanelWidth: 360,
    nextPanelHeight: 250,
    nextBlocksX: 86,
    nextBlocksY: 666,
    nextCellSize: 46,
    gameOverX: 0,
    gameOverY: 842,
  };
}
