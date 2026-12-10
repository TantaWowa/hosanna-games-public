import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(process.cwd(), 'src/hosanna-game-examples/hosanaptor');
const gameSourcePath = join(dir, 'HosanaptorExampleGame.ts');
const menuSourcePath = join(dir, 'HosanaptorMenuScene.ts');
const levelSourcePath = join(dir, 'HosanaptorLevelScene.ts');
const pauseSourcePath = join(dir, 'HosanaptorPauseScene.ts');
const sessionSourcePath = join(dir, 'HosanaptorSession.ts');
const contextSourcePath = join(dir, 'HosanaptorGameContext.ts');
const backdropSourcePath = join(dir, 'HosanaptorBackdropLayer.ts');
const loadingSourcePath = join(dir, 'HosanaptorLoadingIndicator.ts');
const playerVariantSourcePath = join(dir, 'HosanaptorPlayerVariant.ts');
const assetsSourcePath = join(process.cwd(), 'src/hosanna-game-examples/hosanaptor/game/HosanaptorAssets.ts');
const deletedTypesImport = '../' + 'types';
const deletedAssetBundlesImport = '../' + 'assetBundles';
const removedLayerWorldBatchApi = 'setLayer' + 'WorldBatch';
const removedLayerScanLimitApi = 'setLayer' + 'ScanLimit';

// Architecture gate (Definition of Done #1): these assertions catch a regression
// to an immediate-mode controller that every behavior/perf check would pass.
describe('Hosanaptor scene architecture', () => {
  it('is a thin Hs2dGame shell that pushes the menu scene', () => {
    const source = readFileSync(gameSourcePath, 'utf8');
    expect(source).toContain('export class HosanaptorExampleGame extends Hs2dGame');
    expect(source).toContain('createHosanaptorSession(context)');
    expect(source).toContain('this.replaceScene(new HosanaptorMenuScene(context, createHosanaptorSession(context)))');
    expect(source).toContain('HosanaptorGameContext');
    expect(source).not.toContain(deletedTypesImport);
  });

  it('owns local context and asset resolution for the split game entrypoint', () => {
    const source = readFileSync(contextSourcePath, 'utf8');
    const menuSource = readFileSync(menuSourcePath, 'utf8');
    const levelSource = readFileSync(levelSourcePath, 'utf8');
    expect(source).toContain('export interface HosanaptorGameContext');
    expect(source).toContain('resolveHosanaptorAssetUri');
    expect(source).toContain("bundle.bundleId === HOSANAPTOR_BUNDLE_ID");
    expect(menuSource).not.toContain(deletedAssetBundlesImport);
    expect(menuSource).not.toContain(deletedTypesImport);
    expect(levelSource).not.toContain(deletedAssetBundlesImport);
    expect(levelSource).not.toContain(deletedTypesImport);
  });

  it('owns one shared Hosanaptor session for sim, audio and persistence', () => {
    const source = readFileSync(sessionSourcePath, 'utf8');
    expect(source).toContain('export class HosanaptorSession');
    expect(source).toContain('readonly sim: HosanaptorGame');
    expect(source).toContain('readonly audio: HosanaptorGameAudio');
    expect(source).toContain('readonly persistence: HosanaptorPersistence');
    expect(source).toContain('this.persistence.load(this.sim)');
    expect(source).toContain('persistAfterTick');
    expect(source).toContain("context.targetProfile === 'roku'");
    expect(source).toContain('this.sim.setPerformanceBudget');
  });

  it('renders the sim menu model + secret dev screen as chrome and routes to the level scene', () => {
    const source = readFileSync(menuSourcePath, 'utf8');
    // The menu is a plain scene (no world); it renders the SIM's menu snapshot and
    // routes remote input to the sim menu API — matching the reference drawMenu look.
    expect(source).toContain('export class HosanaptorMenuScene extends Hs2dScene');
    expect(source).toContain('this.sim.getSnapshot().menu');
    expect(source).toContain('this.sim.moveMenuCursor');
    expect(source).toContain('this.sim.confirmMenuSelection');
    expect(source).toContain('this.sim.backMenuPage');
    expect(source).toContain('private readonly session: HosanaptorSession');
    expect(source).toContain('this.sim = this.session.sim');
    expect(source).toContain('this.audio = this.session.audio');
    // Secret DEV LOADOUT screen (drawDev parity), reached via the Konami sequence,
    // wired to the sim dev API through a dev level start.
    expect(source).toContain('DEV LOADOUT');
    expect(source).toContain('DEV_SEQUENCE');
    expect(source).toContain("mode: 'dev'");
    // Starts a run by swapping to the level scene (fresh / resume / dev).
    expect(source).toContain('new HosanaptorLevelScene(this.context, this.session');
    expect(source).toContain('this.context.navigateToMenu()');
    expect(source).toContain('this.session.persist()');
    // Menu/dev are CHROME (no world): the level-scene entity-draw budget is unaffected.
    // It legitimately uses screen.DrawRect for panels and blits the REAL player-ship
    // bitmap in the secret DEV LOADOUT raptor preview (reference drawDevRaptorPreview parity
    // — the cyan rect is only the loading fallback). The level scene's own tests below
    // enforce the entity-draw budget (no screen.Draw* of entities in gameplay).
    expect(source).toContain('drawDevShip');
    expect(source).toContain('screen.DrawScaledObject');
    // The ship art is loaded through a gate gated on the bundle being 'ready' (same
    // device-loadable-path timing as the backdrop), not resolved at construct time.
    expect(source).toContain('ensureShipGate');
    // Menu input and chrome are held behind the real decoded backdrop, so the game does
    // not start over a black background while Vercel/cachefs assets are still loading.
    expect(source).toContain('private backdropStatusText');
    expect(source).toContain('const backdrop = this.ensureBackdrop()');
    expect(source).toContain('if (!backdrop)');
    expect(source).toContain('this.renderLoading(screen)');
  });

  it('builds gameplay as an Hs2dLevelScene with a world + sprite pool, not immediate-mode draws', () => {
    const source = readFileSync(levelSourcePath, 'utf8');
    expect(source).toContain('export class HosanaptorLevelScene extends Hs2dLevelScene');
    // Builds a world through the engine and renders through it (base onRender).
    expect(source).toContain('protected override buildWorld(): Hs2dWorld | undefined');
    expect(source).toContain('Hs2dWorld.create');
    expect(source).toContain('protected override onUpdate(deltaMs: number, _inputs: GameInput[]): void');
    expect(source).toContain('protected override updateSceneSprites(): void');
    // Gameplay sprites are fixed Hs2d pools submitted by visible-only world batches.
    expect(source).toContain('new Hs2dSpritePool<unknown>');
    expect(source).toContain('flushNativeBatch');
    expect(source).not.toContain('.setWorldBatch(');
    expect(source).toContain('addHs2dSpriteLayer');
    expect(source).toContain('HosanaptorBackdropLayer');
    expect(source).toContain('syncBackdrop');
    expect(source).toContain('buildStarPool');
    expect(source).toContain('syncStars');
    expect(source).toContain('createStarSparkBitmap');
    expect(source).toContain('this.buildStarPool(layer)');
    expect(source).not.toContain('if (!this.isRokuPerformanceMode()) {\n      this.buildStarPool(layer)');
    expect(source).toContain('pool.setCurrentBatch(indices, xs, ys, this.starCount)');
    expect(source).toContain('stable moving starfield');
    expect(source).not.toContain('pool.setWorldBatch(indices, regions, xs, ys, STAR_SPRITE_COUNT, this.gameplayCamera)');
    expect(source).not.toContain('FIELD_STAR_COUNT');
    expect(source).not.toContain('DrawRect(x, oy + y');
    expect(source).toContain('submitGroup');
    expect(source).not.toContain(removedLayerWorldBatchApi);
    expect(source).not.toContain(removedLayerScanLimitApi);
    expect(source).toContain('isRectVisible');
    expect(source).toContain('HOSANAPTOR_ROKU_COMPOSITOR_WIDTH');
    expect(source).toContain('spriteProjectionScaleRatio');
    expect(source).toContain('projectionScaleRatio: this.spriteProjectionScaleRatio');
    expect(source).toContain('scale: this.logicalToCompositorScale');
    expect(source).toContain('layer.setRenderScale(this.compositorToScreenScale)');
    expect(source).toContain('right edge while holding Right');
    expect(source).not.toContain('this.worldUpdateOptions.scale = this.compositorToScreenScale');
    expect(source).not.toContain('scale: this.compositorToScreenScale');
    expect(source).toContain('HOSANAPTOR_BASE_RENDER_WIDTH');
    // Shake must update the Hs2d camera used by sprite projection, not just move the
    // renderer frame; the backdrop stays fixed-screen while entities kick.
    expect(source).toContain('this.cameraX = cameraX');
    expect(source).toContain('this.cameraY = cameraY');
    expect(source).toContain('const SHAKE_MAX_PX = 22');
    expect(source).toContain('PLAYER_HIT_VISUAL_SHAKE_MS');
    expect(source).toContain('updatePlayerHitShakeTracking');
    expect(source).toContain('player.hp < this.lastPlayerHp || player.shield < this.lastPlayerShield');
    expect(source).toContain('const shakeMs = Math.max(snap.shakeMs, this.playerHitVisualShakeMs)');
    expect(source).toContain('const phase = Math.floor(this.inputClockMs / 34)');
    expect(source).toContain('this.worldUpdateOptions.x = 0');
    expect(source).toContain('this.worldUpdateOptions.y = 0');
    expect(source).toContain('private readonly gameplayCamera');
    expect(source).toContain('this.gameplayCamera.x = this.cameraX');
    expect(source).toContain('this.gameplayCamera.y = this.cameraY');
    expect(source).toContain('this.foregroundLayer?.markDirty()');
    expect(source).not.toContain('world.setCamera(cameraX, cameraY)');
    expect(source).toContain('buildEnemyHealthBars');
    expect(source).toContain('syncEnemyHealthBars');
    expect(source).toContain('hosanaptor:enemy-health-track');
    expect(source).toContain('hosanaptor:enemy-health-fill');
    // Drives the salvaged pure sim; does not re-implement game rules here.
    expect(source).toContain('this.sim.tick(deltaMs, this.input');
    expect(source).toContain('this.session.persist()');
    // No steady-state immediate-mode ENTITY drawing. The only screen.Draw*/Clear
    // calls allowed are the loading-screen fallback (Clear) — entities/background
    // go through world layers.
    expect(source).not.toContain('screen.DrawObject');
    expect(source).not.toContain('screen.DrawScaledObject');
    expect(source).not.toContain('screen.DrawRotatedObject');
    expect(source).not.toContain('screen.DrawRect');
    // HUD uses the cached text renderer, never per-frame DrawText.
    expect(source).toContain("this.drawCachedTextLogical(screen, 'score'");
    expect(source).toContain("this.drawCachedTextLogical(screen, 'nukes', 'NUKES x' + snap.player.nukes");
    // Scene-transition input is neutralized after readiness so an orphaned Roku Right
    // press cannot latch and fly the ship to the margin at game start.
    expect(source).toContain('STARTUP_DIRECTION_GUARD_MS');
    expect(source).toContain('this.clearDirectionalInput()');
    expect(source).not.toContain('screen.DrawText(');
    // Mandatory teardown.
    expect(source).toContain('override dispose(): void');

    const backdropSource = readFileSync(backdropSourcePath, 'utf8');
    expect(backdropSource).toContain('this.regions.push(scene.createRegion(this.source, 0, y, this.sourceWidth, this.sourceHeight))');
    expect(backdropSource).toContain('extends BaseSceneLayer');
    expect(backdropSource).toContain('screen.DrawObject(0, 0, region)');
    expect(backdropSource).toContain('screen.DrawScaledObject(0, 0, this.screenWidth / this.sourceWidth');
    expect(backdropSource).not.toContain('NewSprite');
    expect(backdropSource).not.toContain('SetRegion');
  });

  it('drives the full run loop through the sim and rebuilds art per level (HR3)', () => {
    const source = readFileSync(levelSourcePath, 'utf8');
    // The sim owns the lifecycle; the scene routes input per snapshot.state and does
    // NOT force a fixed state (HR2 hack removed).
    expect(source).not.toContain(".state = 'playing'");
    expect(source).toContain('routeShopInput');
    expect(source).toContain('this.sim.moveShopCursor');
    expect(source).toContain('this.sim.confirmShopSelection');
    expect(source).toContain('this.sim.useContinue');
    expect(source).toContain('this.sim.skipToResults');
    expect(source).toContain('this.sim.returnToMenu');
    expect(source).toContain("if (state === 'playing')");
    expect(source).toContain('this.pushPauseScene()');
    expect(source).toContain('new HosanaptorMenuScene(this.context, this.session)');
    // Per-level art rebuild at the boundary FLUSHES decoded textures (Roku memory):
    // world.dispose + bitmapCache.dispose + a fresh gate for the new level.
    expect(source).toContain('maybeRebuildForLevel');
    expect(source).toContain('this.world?.dispose()');
    expect(source).toContain('this.bitmapCache.dispose()');
    expect(source).toContain('buildGateForLevel');
    // Overlays render through the pooled overlay (no per-frame entity/screen draws):
    // rects placed in the update phase (syncRects), text drawn in the render phase.
    expect(source).toContain('this.overlay.syncRects(this.snapshot)');
    expect(source).toContain('this.overlay.drawTextLayer');
    expect(source).not.toContain('screen.DrawObject');
    expect(source).not.toContain('screen.DrawRect');
    // HR6: the particle system MUST be driven every frame (update) so emitted
    // explosion/spark particles age and expire. Without this they freeze drawable at
    // the emit point as a static atlas grid (the cyan-cross + orange-square bug).
    expect(source).toContain('this.particleLayer.update(deltaMs');
    // Roku keeps the heavy particle layer disabled, but still renders real hit feedback
    // through fixed sprite pools populated from the asset gate.
    expect(source).toContain('buildDirectFxPools');
    expect(source).toContain("id: 'hosanaptor:explosion-fx'");
    expect(source).toContain("id: 'hosanaptor:impact-sparks'");
    expect(source).toContain('syncDirectFx');
    // Bug fix: only HIT sparks ('impact') burst the particle layer. Muzzle/trail sparks
    // spawn on every shot at the gun mouth above the ship; bursting on them produced the
    // "muzzle glints above the ship" cluster the player reported.
    expect(source).toContain("if (spark.kind !== 'impact') continue;");
    expect(source).toContain("this.context.targetProfile === 'roku' ? 4 : 8");
    // Bug fix: a quick DOUBLE-TAP of OK drops a nuke via the sim's public triggerNuke().
    expect(source).toContain('this.sim.triggerNuke()');
    expect(source).toContain('DOUBLE_TAP_NUKE_MS');
  });

  it('uses the versioned four-frame raptor exhaust sequence without hot-path allocation', () => {
    const source = readFileSync(levelSourcePath, 'utf8');
    const assetsSource = readFileSync(assetsSourcePath, 'utf8');
    expect(assetsSource).toContain('fx-flame-v2-1.png');
    expect(assetsSource).toContain('fx-flame-v2-4.png');
    expect(source).toContain('const FLAME_FRAME_MS = 50');
    expect(source).toContain('const FLAME_HEIGHT_VARIANTS = 16');
    expect(source).toContain('for (let f = 0; f < HOSANAPTOR_ASSETS.fx.flames.length; f++)');
    expect(source).toContain('const rightFrame = (frame + 1) % frameCount');
    expect(source).toContain('const frameCount = Math.floor(this.flameRegions.length / variants)');
    expect(source).toContain("id: 'hosanaptor:flames'");
    expect(source).toContain('size: 2');
  });

  it('renders run-state overlays through a pooled solid-color layer, not screen draws', () => {
    const overlaySource = readFileSync(join(dir, 'HosanaptorOverlay.ts'), 'utf8');
    const levelSource = readFileSync(levelSourcePath, 'utf8');
    expect(overlaySource).toContain('export class HosanaptorOverlay');
    expect(overlaySource).toContain('addSpriteGroup');
    expect(overlaySource).not.toContain(removedLayerScanLimitApi);
    // Boss HP bar + shop/results/levelClear/dead overlays.
    expect(overlaySource).toContain('bossBar');
    // Vertical level-progress track + climbing raptor marker (reference drawHud parity).
    expect(overlaySource).toContain('progressBar');
    // The laser is a layered animated plasma beam, not a pair of flat rectangles.
    expect(overlaySource).toContain("key: 'beamAura'");
    expect(overlaySource).toContain("key: 'beamHot'");
    expect(overlaySource).toContain("key: 'beamPulse'");
    expect(overlaySource).toContain("key: 'beamEmitter'");
    expect(overlaySource).toContain('Math.floor(snapshot.elapsedMs / 2) % pulseCycle');
    // Rect pass (update phase) + text pass (render phase) for the run-state overlays.
    expect(overlaySource).toContain('syncShopRects');
    expect(overlaySource).toContain('drawShopText');
    expect(overlaySource).toContain('drawResultsText');
    expect(overlaySource).toContain('drawLevelClearText');
    expect(overlaySource).toContain('drawDeadText');
    // Upgrade bay art: every visible row, including the LAUNCH row, is gated and then
    // registered as a pooled overlay sprite. The raptor preview uses pre-scaled player
    // variant regions and the same loadout->variant helper as gameplay.
    expect(levelSource).toContain("'revive', 'launch'");
    expect(levelSource).toContain("gate.add('shop-' + id");
    expect(levelSource).toContain('const previewRegions: GameRegionSource[] = []');
    expect(levelSource).toContain('HOSANAPTOR_SHOP_PREVIEW_W');
    expect(levelSource).toContain('previewRegions');
    expect(overlaySource).toContain("this.rect('shop-launch'");
    expect(overlaySource).toContain('RAPTOR PREVIEW');
    expect(overlaySource).toContain('previewRegionIndexes');
    expect(overlaySource).toContain('hosanaptorPlayerVariantIndex(loadout)');
    // No immediate-mode screen draws in the overlay either.
    expect(overlaySource).not.toContain('screen.DrawObject');
    expect(overlaySource).not.toContain('screen.DrawRect');
    expect(overlaySource).not.toContain('screen.DrawScaledObject');
  });

  it('uses one shared player variant selector for gameplay and upgrade bay preview', () => {
    const levelSource = readFileSync(levelSourcePath, 'utf8');
    const overlaySource = readFileSync(join(dir, 'HosanaptorOverlay.ts'), 'utf8');
    const variantSource = readFileSync(playerVariantSourcePath, 'utf8');
    expect(variantSource).toContain('export function hosanaptorPlayerVariantIndex');
    expect(variantSource).toContain('if (defensive && weapon && power) return 7');
    expect(levelSource).toContain('return hosanaptorPlayerVariantIndex(loadout)');
    expect(overlaySource).toContain("import { hosanaptorPlayerVariantIndex } from './HosanaptorPlayerVariant'");
  });

  it('renders animated loading screens while menu and level gates wait for assets', () => {
    const menuSource = readFileSync(menuSourcePath, 'utf8');
    const levelSource = readFileSync(levelSourcePath, 'utf8');
    const loadingSource = readFileSync(loadingSourcePath, 'utf8');
    expect(loadingSource).toContain('export class HosanaptorLoadingIndicator');
    expect(loadingSource).toContain('this.elapsedMs = (this.elapsedMs + Math.max(0, deltaMs)) % 2400');
    expect(loadingSource).toContain('screen.DrawRect(barX, barY, barW, barH');
    expect(loadingSource).toContain('Preparing art');
    expect(menuSource).toContain('private readonly loadingIndicator = new HosanaptorLoadingIndicator()');
    expect(menuSource).toContain('this.loadingIndicator.update(deltaMs)');
    expect(menuSource).toContain('this.loadingIndicator.draw(');
    expect(levelSource).toContain('protected override onLoadingUpdate(deltaMs: number, inputs: GameInput[]): void');
    expect(levelSource).toContain('this.loadingIndicator.update(deltaMs)');
    expect(levelSource).toContain('this.loadingIndicator.draw(');
  });

  it('builds the pause overlay as an Hs2dOverlayScene that pauses below', () => {
    const source = readFileSync(pauseSourcePath, 'utf8');
    expect(source).toContain('export class HosanaptorPauseScene extends Hs2dOverlayScene');
    expect(source).toContain('super({ pauseBelow: true })');
    expect(source).toContain('this.game?.popScene()');
  });
});
