import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sourcePath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/VerticalShooterLevelScene.ts');
const gameSourcePath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/VerticalShooterGame.ts');
const levelSceneSourcePath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/VerticalShooterLevelScene.ts');
const registrySourcePath = join(process.cwd(), 'src/hosanna-game-examples/registry.ts');
const assetsPath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/NativeShootEmUpAssets.ts');
const logicPath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/VerticalShooterGameLogic.ts');
const defsPath = join(process.cwd(), 'src/hosanna-game-examples/native-shoot-em-up/VerticalShooterDefs.ts');
const bundlePath = join(process.cwd(), 'asset-bundles/native-shoot-em-up/asset-bundle.json');
const bundleImagePath = join(process.cwd(), 'asset-bundles/native-shoot-em-up/images');
const bundleLevelPath = join(process.cwd(), 'asset-bundles/native-shoot-em-up/levels/level-1.json');
const bundleAudioPath = join(process.cwd(), 'asset-bundles/native-shoot-em-up/audio');

function getPngSize(path: string): { width: number; height: number } {
  const buffer = readFileSync(path);
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

describe('VerticalShooterLevelScene H2D boundary', () => {
  it('is launched through a real VerticalShooterGame registry entry', () => {
    const gameSource = readFileSync(gameSourcePath, 'utf8');
    const levelSceneSource = readFileSync(sourcePath, 'utf8');
    const registrySource = readFileSync(registrySourcePath, 'utf8');

    expect(gameSource).toContain('export class VerticalShooterGame extends Hs2dGame');
    expect(gameSource).toContain('this.replaceScene(new VerticalShooterMenuScene(context))');
    expect(levelSceneSource).toContain('export class VerticalShooterLevelScene extends Hs2dLevelScene');
    expect(levelSceneSource).toContain('protected override buildWorld(): Hs2dWorld | undefined');
    expect(levelSceneSource).toContain('protected override onUpdate(deltaMs: number, _inputs: GameInput[]): void');
    expect(levelSceneSource).toContain('protected override onRender(screen: GameScreen, world: Hs2dWorld): void');
    expect(registrySource).toContain("import { VerticalShooterGame } from './native-shoot-em-up'");
    expect(registrySource).toContain('(context) => new VerticalShooterGame(context)');
  });

  it('declares H2D scene data without owning renderer fast paths', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).not.toContain('class NativeRigParallaxLayer');
    expect(source).not.toContain('new NativeRigParallaxLayer');
    expect(source).not.toContain('new ParallaxSpriteGroup');
    expect(source).not.toContain('CompositorSurfaceLayer');
    expect(source).not.toContain('GameSceneRenderer');
    expect(source).not.toContain('getCompositor()');
    expect(source).toContain('Hs2dWorldBuilder.fromLevel');
    expect(source).toContain('addSpritePool');
    expect(source).toContain('addParticleLayer');
  });

  it('uses the H2D scene camera as the live camera after bootstrap', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('bootstrapCamera');
    expect(source).toContain('activeCamera');
    expect(source).toContain('this.world?.camera ?? this.bootstrapCamera');
    expect(source).not.toContain('private readonly camera: Hs2dCamera');
    expect(source).not.toContain('updateCameraController');
    expect(source).not.toContain('hs2dScene.update({ x: this.cameraX, y: this.cameraY');
    expect(source).toContain('super.tickSceneCamera(deltaMs, this.mapZoom)');
  });

  it('uses cached static HUD text while drawing the changing score directly', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('Hs2dTextRenderer');
    expect(source).toContain("this.drawCachedText(screen, 'title'");
    expect(source).toContain("this.drawCachedText(screen, 'hp'");
    expect(source).toContain("this.drawCachedText(screen, 'status'");
    expect(source).toContain('private drawScoreHudText(screen: GameScreen): void');
    expect(source).toContain('screen.DrawText(scoreText, this.screenWidth - 270, 28, 0xfef08aff, this.titleFont)');
    expect(source).toContain('protected override drawLoadingStatus(screen: GameScreen): void');
    expect(source).toContain("this.hud.drawTextCentered(screen, 'VERTICAL SHOOTER'");
    expect(source).toContain("this.hud.drawTextCentered(screen, 'Loading...'");
    expect(source).not.toContain("this.drawCachedText(screen, 'score'");
    expect(source).not.toContain('private drawHudText(');
  });

  it('delegates floating score labels to the shared animated text pool in world space', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('private floatingScoreTextPool: Hs2dFloatingTextSystem | undefined');
    expect(source).toContain("id: 'vertical-shooter-floating-score'");
    expect(source).toContain('capacity: FLOATING_SCORE_TEXT_POOL_SIZE');
    expect(source).toContain("cacheKeyPrefix: 'score'");
    expect(source).toContain("coordinateSpace: 'world'");
    expect(source).toContain('cullBounds: { width: this.screenWidth, height: this.screenHeight, paddingX: 120, paddingY: 80 }');
    expect(source).toContain('emit.fadeAfterMs = lifetimeMs * 0.66');
    expect(source).toContain('emit.fadeColor = color & 0xffffff99');
    expect(source).toContain('this.floatingScoreTextPool?.update(deltaMs)');
    expect(source).toContain('this.floatingScoreTextPool?.draw(screen, this.activeCamera)');
    expect(source).toContain('this.floatingScoreTextPool?.clearAllText()');
    expect(source).not.toContain('acquireFloatingScoreTextLabel');
    expect(source).not.toContain('sprite: Hs2dTextSprite');
    expect(source).not.toContain('Hs2dCachedTextRenderer');
    expect(source).not.toContain("key: 'score-float-' + i");
  });

  it('enables gameplay score popups and prewarms their cache before hits', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('const ENABLE_GAMEPLAY_SCORE_TEXT = true');
    expect(source).toContain('const ENABLE_LIVE_SCORE_HUD = true');
    expect(source).toContain('private hasPrewarmedGameplayTextCache = false');
    expect(source).toContain('this.prewarmGameplayTextCache(screen)');
    expect(source).toContain("const texts = ['+20', '+100', '+200', '+500']");
    expect(source).toContain('cacheKey: this.getFloatingScoreCacheKey(texts[textIndex], color)');
    expect(source).toContain('cacheKey: this.getFloatingScoreCacheKey(texts[textIndex], fadedColor)');
    expect(source).toContain('if (ENABLE_GAMEPLAY_SCORE_TEXT) {\n          this.emitFloatingScoreText(event.points, event.x, event.y - 24)');
    expect(source).toContain('if (ENABLE_GAMEPLAY_SCORE_TEXT) {\n          this.emitFloatingScoreText(event.points, event.x, event.y - 48)');
  });

  it('keeps enemy-hit particle bursts enabled but bounded', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('const ENABLE_ENEMY_HIT_PARTICLES = true');
    // Bursts trimmed for device render budget (heavy-wave render fill); still
    // enabled and non-zero, just smaller. See scripts/roku-game-perf work.
    expect(source).toContain('const ENEMY_HIT_SPARK_PARTICLES = 4');
    expect(source).toContain('const ENEMY_DESTROY_EXPLOSION_PARTICLES = 8');
    expect(source).toContain('const ENEMY_DESTROY_FIRE_PARTICLES = 4');
    expect(source).toContain('const ENEMY_DESTROY_SPARKLE_PARTICLES = 5');
    expect(source).toContain("if (ENABLE_ENEMY_HIT_PARTICLES) {\n          this.emitBurst('sparkle', event.x, event.y, ENEMY_HIT_SPARK_PARTICLES)");
    expect(source).toContain("if (ENABLE_ENEMY_HIT_PARTICLES) {\n          this.emitBurst('explosion', event.x, event.y, ENEMY_DESTROY_EXPLOSION_PARTICLES)");
    expect(source).toContain("this.emitBurst('fire', event.x, event.y + 8, ENEMY_DESTROY_FIRE_PARTICLES)");
    expect(source).not.toContain("this.emitBurst('explosion', event.x, event.y, 34)");
    expect(source).not.toContain("this.emitBurst('fire', event.x, event.y + 8, 22)");
  });

  it('keeps projectile hit sound effects behind a measured feature flag', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('const ENABLE_ENEMY_HIT_SFX = true');
    // Non-lethal hits play the hit cue; destroys layer hit + explosion cues.
    expect(source).toContain("if (ENABLE_ENEMY_HIT_SFX) {\n          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.28, 1);\n        }");
    expect(source).toContain("if (ENABLE_ENEMY_HIT_SFX) {\n          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.28, 1);\n          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.55, 0);\n        }");
  });

  it('plays bundled bullet and explosion sound effects from gameplay events', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const assets = readFileSync(assetsPath, 'utf8');
    const bundle = readFileSync(bundlePath, 'utf8');
    const shootAudio = readFileSync(join(bundleAudioPath, 'shoot.wav'));
    const hitAudio = readFileSync(join(bundleAudioPath, 'hit.wav'));
    const explosionAudio = readFileSync(join(bundleAudioPath, 'explosion.wav'));

    expect(source).toContain('const ENABLE_PROJECTILE_FIRE_SFX = true');
    expect(source).toContain("this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.shootSoundKey, 0.32, event.index % 2)");
    expect(source).toContain("this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.45, 0)");
    expect(source).toContain("this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.34, 1)");
    expect(source).toContain("this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey, 0.55, 0)");
    expect(assets).toContain("shootSoundKey: 'native-shoot-em-up.audio.shoot'");
    expect(assets).toContain("explosionSoundKey: 'native-shoot-em-up.audio.explosion'");
    expect(bundle).toContain('"key": "native-shoot-em-up.audio.shoot"');
    expect(bundle).toContain('"key": "native-shoot-em-up.audio.explosion"');
    expect(hitAudio.equals(shootAudio)).toBe(false);
    expect(explosionAudio.byteLength).toBeGreaterThan(shootAudio.byteLength);
  });

  it('plays a repeated bundled hyperspace cue while mega boost is active', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const assets = readFileSync(assetsPath, 'utf8');
    const bundle = readFileSync(bundlePath, 'utf8');
    const hyperspaceAudio = readFileSync(join(bundleAudioPath, 'hyperspace.wav'));

    expect(source).toContain('const ENABLE_HYPERSPACE_SFX = true');
    expect(source).toContain('const HYPERSPACE_SFX_REPEAT_MS = 360');
    expect(source).toContain('private hyperspaceSfxHandle: number | undefined');
    expect(source).toContain('this.startHyperspaceMode()');
    expect(source).toContain('private startHyperspaceMode(): void');
    expect(source).toContain('this.stopHyperspaceSfx()');
    expect(source).toContain('this.hyperspaceSfxHandle = this.context.audioManager.playLoopedSfx(NATIVE_SHOOT_EM_UP_ASSETS.hyperspaceSoundKey, 0.48, 2, MEGA_BOOST_DURATION_MS, HYPERSPACE_SFX_REPEAT_MS)');
    expect(source).toContain('this.context.audioManager.stopLoopedSfx(this.hyperspaceSfxHandle)');
    expect(source).not.toContain('private hyperspaceSfxMs = 0');
    expect(source).not.toContain('this.updateHyperspaceSfx(deltaMs)');
    expect(source).not.toContain('private updateHyperspaceSfx(deltaMs: number): void');
    expect(source).not.toContain('private playHyperspaceSfx(): void');
    expect(assets).toContain("hyperspace: `${NATIVE_SHOOT_EM_UP_AUDIO_ROOT}hyperspace.wav`");
    expect(assets).toContain("hyperspaceSoundKey: 'native-shoot-em-up.audio.hyperspace'");
    expect(bundle).toContain('"key": "native-shoot-em-up.audio.hyperspace"');
    expect(bundle).toContain('"fileName": "audio/hyperspace.wav"');
    expect(hyperspaceAudio.byteLength).toBeGreaterThan(2048);
  });

  it('starts with music off and maps Play or Options to music play/pause for SFX checks', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('override shouldPlayDefaultMusic(): boolean {\n    return false;\n  }');
    expect(source).not.toContain('this.createEnemiesFromLevel();\n    this.context.audioManager.playMusic(NATIVE_SHOOT_EM_UP_ASSETS.musicSoundKey, 0.28);');
    expect(source).toContain("} else if (isHs2dInputButton(input, 'options') && !input.release) {\n        this.toggleMusic(NATIVE_SHOOT_EM_UP_ASSETS.musicSoundKey, 0.28);");
  });

  it('clears destroyed enemy logical and physical collision sprites immediately', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).not.toContain('const ENABLE_ENEMY_DESTROY_SPRITE_HIDE');
    expect(source).toContain('this.releaseEnemySprite(event.index)');
    expect(source).toContain('this.hideCollisionSprite(hit.otherSprite)');
    expect(source).toContain('private hideCollisionSprite(sprite: GameSpriteHandle): void');
    expect(source).toContain('sprite.SetDrawableFlag(false)');
    expect(source).toContain('sprite.SetMemberFlags(0)');
    expect(source).toContain('sprite.SetCollidableFlags(0)');
    expect(source).toContain('sprite.MoveTo(OFFSCREEN, OFFSCREEN)');
  });

  it('runs projectile-enemy collision damage while keeping hit effects guarded', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('const ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS = true');
    expect(source).toContain('const ENABLE_PROJECTILE_ENEMY_DAMAGE = true');
    expect(source).toContain('if (!ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS) continue;');
    expect(source).toContain('private syncProjectileCollisionSprites(): void');
    expect(source).toContain('this.syncProjectileCollisionSprites()');
    expect(source).toContain('sprite.setProjectedPosition(camera)');
    expect(source).toContain('sprite.hide(OFFSCREEN, OFFSCREEN)');
    expect(source).toContain('if (!ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS) {');
    expect(source).toContain('collidesWith: ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS ? CollisionLayer.player | CollisionLayer.projectile : CollisionLayer.player');
    expect(source).toContain('if (ENABLE_PROJECTILE_ENEMY_COLLISION_CHECKS) {\n        sprite.setCollision({\n          id: collisionId,\n          member: CollisionLayer.projectile');
    expect(source).toContain('if (!this.logic.applyProjectileEnemyDamage(i, hit.other.enemyIndex) && hit.otherSprite)');
    expect(source).toContain('} else {\n          this.logic.deactivateProjectile(i);\n          this.projectileEnemyDamageSkipsThisSecond++;\n        }');
  });

  it('keeps projectile tile-hit particles and sound effects behind measured feature flags', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('const ENABLE_PROJECTILE_TILE_HIT_PARTICLES = true');
    expect(source).toContain('const ENABLE_PROJECTILE_TILE_HIT_SFX = true');
    expect(source).toContain("if (ENABLE_PROJECTILE_TILE_HIT_PARTICLES) {\n          this.emitBurst('sparkle', event.x, event.y, 4)");
    expect(source).toContain("if (ENABLE_PROJECTILE_TILE_HIT_SFX) {\n          this.context.audioManager.playSfx(NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey, 0.22, 1)");
  });

  it('logs projectile collision counters once per stats interval', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const updateProjectilesIndex = source.indexOf('this.logicSnapshot = this.logic.tick(deltaMs, tickInput)');
    const checkProjectileHitsIndex = source.indexOf('this.checkProjectileHits()');
    const updateSceneSpritesIndex = source.indexOf('this.updateSceneSprites()');

    expect(source).toContain('const ENABLE_SHOOTER_PHASE_TIMING = true');
    expect(source).toContain("CreateObject<ISGROTimespan>('roTimespan')");
    expect(source).toContain('private projectileCollisionChecksThisSecond = 0');
    expect(source).toContain('private projectileEnemyHitsThisSecond = 0');
    expect(source).toContain('private projectileEnemyDamageSkipsThisSecond = 0');
    expect(source).toContain('private projectileTileHitsThisSecond = 0');
    expect(source).toContain('this.projectileCollisionChecksThisSecond++');
    expect(source).toContain('this.projectileEnemyHitsThisSecond++');
    expect(source).toContain('this.projectileEnemyDamageSkipsThisSecond++');
    expect(source).toContain('this.projectileTileHitsThisSecond++');
    expect(source).toContain("this.telemetry.accumulatePhase('projectileUpdate')");
    expect(source).toContain("this.telemetry.accumulatePhase('projectileHit')");
    expect(source).toContain("this.telemetry.accumulatePhase('render')");
    expect(source).toContain('projChecks: ${this.projectileCollisionChecksThisSecond}');
    expect(source).toContain('projEnemyHits: ${this.projectileEnemyHitsThisSecond}');
    expect(source).toContain('projDamageSkips: ${this.projectileEnemyDamageSkipsThisSecond}');
    expect(source).toContain('projTileHits: ${this.projectileTileHitsThisSecond}');
    expect(source).toContain("projUpdMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('projectileUpdate'))}");
    expect(source).toContain("projHitMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('projectileHit'))}");
    expect(source).toContain("spriteMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('sceneSprite'))}");
    expect(source).toContain("particleMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('particleUpdate'))}");
    expect(source).toContain("renderMs: ${this.formatPerfMs(this.telemetry.getAccumulatedMs('render'))}");
    expect(source).toContain('this.projectileCollisionChecksThisSecond = 0');
    expect(source).toContain('this.projectileEnemyHitsThisSecond = 0');
    expect(source).toContain('this.projectileEnemyDamageSkipsThisSecond = 0');
    expect(source).toContain('this.projectileTileHitsThisSecond = 0');
    expect(source).toContain('protected override onStatsWindow(): void');
    expect(source).not.toContain('MsThisSecond');
    expect(updateProjectilesIndex).toBeGreaterThan(-1);
    expect(checkProjectileHitsIndex).toBeGreaterThan(updateProjectilesIndex);
    expect(updateSceneSpritesIndex).toBeGreaterThan(checkProjectileHitsIndex);
  });

  it('uses single-hit projectile collision checks to avoid per-frame hit arrays', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const logicSource = readFileSync(logicPath, 'utf8');

    expect(logicSource).toContain('const PROJECTILE_MAX_LIFETIME_MS = 1600');
    expect(logicSource).toContain('VERTICAL_SHOOTER_PROJECTILE_CAPACITY = 12');
    expect(logicSource).toContain('projectile.ageMs > PROJECTILE_MAX_LIFETIME_MS');
    expect(source).toContain('const PROJECTILE_POOL_SIZE = VERTICAL_SHOOTER_PROJECTILE_CAPACITY');
    expect(source).toContain('const hit = this.collisionManager.checkFirst(this.projectileCollisionIds[i])');
    expect(source).toContain("if (hit && hit.other.kind === 'enemy' && typeof hit.other.enemyIndex === 'number')");
    expect(source).toContain('member: CollisionLayer.projectile');
    expect(source).toContain("sprite.setCollisionData({ kind: 'projectile'");
    expect(source).not.toContain('checkFirstSprite(projectile');
    expect(source).not.toContain('const hits = this.collisionManager.check(projectile.collisionId)');
    expect(source).not.toContain('for (let hitIndex = 0; hitIndex < hits.length; hitIndex++)');
  });


  it('draws cached status HUD from a throttled snapshot instead of live per-frame text', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain("this.drawCachedText(screen, 'status', this.hudStatusText");
    expect(source).toContain('private hudStatusText = ');
    expect(source).toContain('this.updateHudStatusText()');
    expect(source).toContain('if (nextText !== this.hudStatusText)');
    expect(source).not.toContain("this.drawCachedText(screen, 'status', this.getHudStatusText()");
  });

  it('shows AudioManager SFX playback counts in the throttled HUD status', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain("private hudStatusText = 'FPS 0  T 0  E 0  P 0  SFX 0/0'");
    expect(source).toContain('const playback = this.context.audioManager.getPlaybackSnapshot()');
    expect(source).toContain('SFX ${playback.activeSfx}/${playback.maxSfx}');
  });

  it('keeps periodic stats logging behind a feature flag', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('const ENABLE_SHOOTER_STATS_LOG = false');
    expect(source).not.toContain('updateScrollJumpTelemetry');
    expect(source).not.toContain('telemetryStatusSuffix');
  });

  it('loads projectile art from the native shoot-em-up asset bundle', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const assets = readFileSync(assetsPath, 'utf8');
    const bundle = readFileSync(bundlePath, 'utf8');

    expect(source).toContain('projectileUri');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.projectileBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.projectile');
    expect(source).toContain('const projectile = this.bitmapCache.getOrCreate(this.projectileUri)');
    expect(source).toContain("frames: [{ id: 'projectile', x: 0, y: 0, width: PROJECTILE_WIDTH, height: PROJECTILE_HEIGHT }]");
    expect(source).not.toContain('projectile.DrawRect');
    expect(source).not.toContain('this.createBitmapSurface(PROJECTILE_WIDTH, PROJECTILE_HEIGHT, true)');
    expect(assets).toContain("projectile: `${NATIVE_SHOOT_EM_UP_IMAGE_ROOT}projectile.png`");
    expect(assets).toContain("projectileBundleKey: 'native-shoot-em-up.images.projectile'");
    expect(bundle).toContain('"key": "native-shoot-em-up.images.projectile"');
    expect(bundle).toContain('"fileName": "images/projectile.png"');
  });

  it('uses pre-rendered static scenery from the native shoot-em-up asset bundle', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const assets = readFileSync(assetsPath, 'utf8');
    const bundle = readFileSync(bundlePath, 'utf8');

    expect(source).not.toContain('createNativeRigSkySource');
    expect(source).not.toContain('createNativeRigParallaxOptions');
    expect(source).not.toContain('createScaledSpaceDecorRegion');
    expect(source).not.toContain('createSideRockRegion');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceSkyBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceParallaxFarBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceParallaxNearBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceMoonBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceStationBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceSatelliteBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceSideRocksLeftBundleKey');
    expect(source).toContain('NATIVE_SHOOT_EM_UP_ASSETS.spaceSideRocksRightBundleKey');
    expect(assets).toContain("spaceSky: `${NATIVE_SHOOT_EM_UP_IMAGE_ROOT}space-sky.png`");
    expect(assets).toContain("spaceParallaxFar: `${NATIVE_SHOOT_EM_UP_IMAGE_ROOT}space-parallax-far.png`");
    expect(assets).toContain("spaceParallaxNear: `${NATIVE_SHOOT_EM_UP_IMAGE_ROOT}space-parallax-near.png`");
    expect(assets).toContain("spaceSideRocksLeft: `${NATIVE_SHOOT_EM_UP_IMAGE_ROOT}space-side-rocks-left.png`");
    expect(assets).toContain("spaceSideRocksRight: `${NATIVE_SHOOT_EM_UP_IMAGE_ROOT}space-side-rocks-right.png`");
    expect(bundle).toContain('"key": "native-shoot-em-up.images.space-sky"');
    expect(bundle).toContain('"fileName": "images/space-parallax-far.png"');
    expect(bundle).toContain('"fileName": "images/space-parallax-near.png"');
    expect(bundle).toContain('"fileName": "images/space-side-rocks-left.png"');
    expect(bundle).toContain('"fileName": "images/space-side-rocks-right.png"');
  });

  it('ships pre-rendered scenery large enough for the 1080p game surface', () => {
    expect(getPngSize(join(bundleImagePath, 'space-sky.png'))).toEqual({ width: 1920, height: 1080 });
    expect(getPngSize(join(bundleImagePath, 'space-side-rocks-left.png')).height).toBeGreaterThanOrEqual(1080);
    expect(getPngSize(join(bundleImagePath, 'space-side-rocks-right.png')).height).toBeGreaterThanOrEqual(1080);
  });

  it('loads terrain, enemies, and parallax decal specs through the generic Hs2D level manager', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const assets = readFileSync(assetsPath, 'utf8');
    const bundle = readFileSync(bundlePath, 'utf8');

    expect(source).toContain('new Hs2dLevelManager({');
    expect(source).toContain('this.levelManager.loadLevel(1)');
    expect(source).toContain('Hs2dWorldBuilder.fromLevel');
    expect(source).toContain('level: this.loadedLevel as Hs2dLevel');
    expect(source).toContain("'side-rocks-left': 'space-side-rocks-left'");
    expect(source).toContain("level.getObjectsByType('enemies', 'enemy')");
    expect(source).toContain("level.getNumberProperty(object, 'variant'");
    expect(source).not.toContain('ReadAsciiFile(');
    expect(source).not.toContain('parseTiledJsonLevel');
    expect(source).not.toContain('objectsByLayer');
    expect(source).not.toContain('function isSolidTile(');
    expect(source).not.toContain('function platformTileKind(');
    expect(source).not.toContain('private createTileKindMap()');
    expect(source).not.toContain('const WORLD_TILES_WIDE');
    expect(source).not.toContain('const WORLD_TILES_HIGH');
    expect(assets).toContain("level1: `${NATIVE_SHOOT_EM_UP_LEVEL_ROOT}level-1.json`");
    expect(assets).toContain("level1BundleKey: 'native-shoot-em-up.levels.level-1'");
    expect(bundle).toContain('"key": "native-shoot-em-up.levels.level-1"');
    expect(bundle).toContain('"fileName": "levels/level-1.json"');
  });

  it('ships a finite Tiled level with terrain, enemies, and background decals', () => {
    const level = JSON.parse(readFileSync(bundleLevelPath, 'utf8'));

    expect(level.orientation).toBe('orthogonal');
    expect(level.infinite).toBe(false);
    expect(level.tilewidth).toBe(128);
    expect(level.tileheight).toBe(128);
    expect(level.layers.some((layer: { name: string; type: string }) => layer.name === 'terrain' && layer.type === 'tilelayer')).toBe(true);
    expect(level.layers.some((layer: { name: string; type: string; objects?: unknown[] }) => layer.name === 'enemies' && layer.type === 'objectgroup' && (layer.objects?.length ?? 0) > 0)).toBe(true);
    expect(level.layers.some((layer: { name: string; type: string; objects?: unknown[] }) => layer.name === 'background-decals' && layer.type === 'objectgroup' && (layer.objects?.length ?? 0) > 0)).toBe(true);
  });

  it('uses parsed Tiled level dimensions for world size and camera bootstrap', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).toContain('this.worldPixelWidth = this.loadedLevel.worldWidth');
    expect(source).toContain('this.worldPixelHeight = this.loadedLevel.worldHeight');
    // world dimensions now come from the level inside Hs2dWorldBuilder.fromLevel
    expect(source).toContain('cameraX: this.cameraX');
    expect(source).toContain('parallaxOriginX: this.startCameraX');
  });

  it('uses game-facing H2D sprites instead of raw region batch updates for enemies', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).not.toContain('type NativeRegion');
    expect(source).not.toContain('enemyRegions');
    expect(source).not.toContain('enemyBatchFrames');
    expect(source).not.toContain('EnemySpriteEntry');
    expect(source).not.toContain('findEnemyEntry');
    expect(source).not.toContain('takeEnemyEntry');
    expect(source).not.toContain('enemySpritePool.setWorldBatch');
    expect(source).not.toContain('getSpriteHandle');
    expect(source).toContain('enemy.variant');
    expect(source).toContain("this.enemySpriteGroup = built.entityGroups['enemy']");
    expect(source).toContain('private spawnEnemySprite(');
    expect(source).toContain('enemyVariantFrameId(enemy.variant)');
    expect(source).toContain('sprite.setFrame(enemyVariantFrameId(enemy.variant))');
    expect(source).toContain('sprite.setVisible(!enemy.isDestroyed)');
    expect(source).not.toContain('this.foregroundSpriteLayer?.update(this.activeCamera)');
  });

  it('keeps enemy type state named variant with stats in the defs table', () => {
    const source = readFileSync(sourcePath, 'utf8');
    const logicSource = readFileSync(logicPath, 'utf8');
    const defsSource = readFileSync(defsPath, 'utf8');

    expect(source).not.toContain('frame: number;');
    expect(source).not.toContain('entry.frame');
    expect(source).not.toContain('enemy.frame');
    expect(logicSource).toContain('variant: number;');
    // Variant stats are data records, not scattered conditionals or closures.
    expect(defsSource).toContain('VERTICAL_SHOOTER_ENEMY_VARIANTS');
    expect(defsSource).toContain('{ id: 2, maxHealth: 25, pointValue: 500 }');
    expect(source).toContain('getVerticalShooterEnemyVariant(variant).maxHealth');
  });

  it('registers collisions through H2D sprites instead of controller-owned native calls', () => {
    const source = readFileSync(sourcePath, 'utf8');

    expect(source).not.toContain('SetCollisionRectangle');
    expect(source).not.toContain('collisionManager.defineRegion');
    expect(source).not.toContain('collisionManager.registerSprite');
    expect(source).not.toContain('collisionManager.updateSprite');
    expect(source).not.toContain('collisionManager.disableSprite');
    expect(source).toContain('sprite.setCollision({');
    expect(source).toContain('sprite.setCollisionData({');
  });
});
