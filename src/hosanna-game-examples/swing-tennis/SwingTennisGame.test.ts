import { describe, expect, it } from 'vitest';
import { SwingTennisGame, SwingTennisInputState } from './SwingTennisGame';
import { TennisSwingControl } from './TennisSwingControl';

const idle: SwingTennisInputState = {
  left: false,
  right: false,
  swing: false,
  lob: false,
  slice: false,
  shotHoldMs: 0,
  swingHeld: false,
  lobHeld: false,
  sliceHeld: false,
  heldShotMs: 0,
  restart: false,
};

function tick(game: SwingTennisGame, ms: number, input: Partial<SwingTennisInputState> = {}): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 16) {
    game.tick(16, { ...idle, ...input });
  }
}

describe('SwingTennisGame', () => {
  it('starts in a ready-to-serve singles match by default', () => {
    const game = new SwingTennisGame();
    const snapshot = game.getSnapshot();

    expect(snapshot.mode).toBe('singles');
    expect(snapshot.partner.onCourt).toBe(false);
    expect(snapshot.opponentB.onCourt).toBe(false);
    expect(snapshot.server).toBe('player');
    expect(snapshot.playerPoint).toBe('0');
    expect(snapshot.opponentPoint).toBe('0');
    expect(snapshot.ball.isActive).toBe(true);
    expect(snapshot.message).toContain('OK');
  });

  it('serves and builds a rally when the player swings', () => {
    const game = new SwingTennisGame();
    const served = game.tick(16, { ...idle, swing: true });

    expect(served.ball.isActive).toBe(true);
    expect(served.ball.vy).toBeLessThan(0);
    expect(served.player.swingMs).toBeGreaterThan(0);

    tick(game, 1150);
    const rally = game.getSnapshot();
    expect(rally.rally).toBeGreaterThan(0);
  });

  it('uses left and right as shot direction intent instead of manual movement', () => {
    const game = new SwingTennisGame();
    const startX = game.getSnapshot().player.x;

    tick(game, 480, { left: true });
    const leftIntent = game.getSnapshot();
    // A reversal flips to the other side on the very first press.
    tick(game, 16, { right: true });
    const reversed = game.getSnapshot();
    tick(game, 480, { right: true });
    const rightIntent = game.getSnapshot();

    expect(Math.abs(leftIntent.player.x - rightIntent.player.x)).toBeLessThan(1);
    expect(Math.abs(leftIntent.player.x - startX)).toBeLessThan(32);
    expect(leftIntent.player.shotDirection).toBe('left3');
    expect(reversed.player.shotDirection).toBe('right1');
    expect(rightIntent.player.shotDirection).toBe('right3');
  });

  it('builds three aim levels while left or right is held', () => {
    const game = new SwingTennisGame();

    tick(game, 16, { left: true });
    expect(game.getSnapshot().player.shotDirection).toBe('left1');
    tick(game, 160, { left: true });
    expect(game.getSnapshot().player.shotDirection).toBe('left2');
    tick(game, 160, { left: true });
    expect(game.getSnapshot().player.shotDirection).toBe('left3');
  });

  it('auto-positions the controlled player for incoming returns', () => {
    const game = new SwingTennisGame();
    game.tick(16, { ...idle, swing: true });
    tick(game, 1350);
    const incoming = game.getSnapshot();

    expect(incoming.ball.vy).toBeGreaterThan(0);
    expect(Math.abs(incoming.player.x + incoming.player.width / 2 - incoming.ball.x)).toBeLessThan(90);
  });

  it('uses release events for shot timing', () => {
    const game = new SwingTennisGame();
    tick(game, 320, idle);

    expect(game.getSnapshot().server).toBe('player');

    const served = game.tick(16, { ...idle, swing: true, shotHoldMs: 320 });
    expect(served.ball.vy).toBeLessThan(0);
  });

  it('keeps OK as flat, up as lob, and down as drop, slice, or lob by hold length', () => {
    const flat = new SwingTennisGame().tick(16, { ...idle, swing: true, shotHoldMs: 500 });
    const upLob = new SwingTennisGame().tick(16, { ...idle, lob: true, shotHoldMs: 500 });
    const downDrop = new SwingTennisGame().tick(16, { ...idle, slice: true, shotHoldMs: 80 });
    const downSlice = new SwingTennisGame().tick(16, { ...idle, slice: true, shotHoldMs: 320 });
    const downLob = new SwingTennisGame().tick(16, { ...idle, slice: true, shotHoldMs: 760 });

    expect(flat.lastShot).toBe('flat');
    expect(upLob.lastShot).toBe('lob');
    expect(downDrop.lastShot).toBe('drop');
    expect(downSlice.lastShot).toBe('slice');
    expect(downLob.lastShot).toBe('lob');
  });

  it('awards a point when the return passes the player', () => {
    const game = new SwingTennisGame();

    game.tick(16, { ...idle, swing: true });
    tick(game, 3600);

    const snapshot = game.getSnapshot();
    expect(snapshot.opponentPoint).not.toBe('0');
    expect(snapshot.rally).toBe(0);
    expect(snapshot.server).toBe('opponent');
  });

  it('never swings while the button is held — only the release fires', () => {
    const game = new SwingTennisGame();
    game.tick(16, { ...idle, swing: true, shotHoldMs: 400 });
    // Keep OK held forever: the return must sail past and cost the point.
    let returned = false;
    let scored = false;
    for (let t = 0; t < 8000 && !scored; t += 16) {
      const snap = game.tick(16, { ...idle, swingHeld: true, heldShotMs: 600 });
      if (snap.ball.vy < 0 && snap.rally > 1) {
        returned = true;
      }
      if (snap.opponentPoint !== '0') {
        scored = true;
      }
    }
    expect(returned).toBe(false);
    expect(scored).toBe(true);
  });

  it('exposes the live power charge while holding', () => {
    const game = new SwingTennisGame();
    expect(game.getSnapshot().swingCharge).toBe(0);
    game.tick(16, { ...idle, swingHeld: true, heldShotMs: 450 });
    expect(game.getSnapshot().swingCharge).toBeCloseTo(0.5, 1);
    game.tick(16, { ...idle, swingHeld: true, heldShotMs: 2000 });
    expect(game.getSnapshot().swingCharge).toBe(1);
    game.tick(16, idle);
    expect(game.getSnapshot().swingCharge).toBe(0);
  });

  it('judges a well-timed release as perfect and returns the ball', () => {
    const game = new SwingTennisGame();
    expect(game.getSnapshot().judgment).toBe('none');
    game.tick(16, { ...idle, swing: true, shotHoldMs: 400 });
    // Charge while the return comes in, release only once the ball has come
    // all the way to the racket — perfect contact is at the body, not up-court.
    let verdict = 'none';
    let returned = false;
    for (let t = 0; t < 6000; t += 16) {
      const snap = game.tick(16, { ...idle, swingHeld: true, heldShotMs: 400 + t });
      if (snap.ball.vy > 0 && snap.ball.y > 540 && verdict === 'none') {
        const hit = game.tick(16, { ...idle, swing: true, shotHoldMs: 400 + t });
        verdict = hit.judgment;
        returned = hit.ball.vy < 0;
        break;
      }
      if (snap.opponentPoint !== '0') break;
    }
    expect(verdict).toBe('perfect');
    expect(returned).toBe(true);
  });

  it('keeps the opponent on the far baseline and strikes at racket distance', () => {
    const game = new SwingTennisGame();
    const start = game.getSnapshot();
    // Feet planted on the baseline, not camped mid-court.
    expect(start.opponentA.y + start.opponentA.height).toBeLessThanOrEqual(start.court.farBaselineY + 12);

    // Serve, then catch the exact frame of the CPU's return: the ball must be
    // at the athlete's body (racket distance), not out on a court line.
    game.tick(16, { ...idle, swing: true, shotHoldMs: 400 });
    let contactOffset = Number.NaN;
    let wasIncoming = false;
    for (let t = 0; t < 4000 && Number.isNaN(contactOffset); t += 16) {
      const snap = game.tick(16, idle);
      if (snap.ball.vy < 0) {
        wasIncoming = true;
      } else if (wasIncoming && snap.ball.vy > 0) {
        contactOffset = snap.ball.y - (snap.opponentA.y + snap.opponentA.height / 2);
      }
    }
    expect(contactOffset).toBeGreaterThan(-45);
    expect(contactOffset).toBeLessThan(80);
  });

  it('aims the serve with the left/right ratchet', () => {
    const centerGame = new SwingTennisGame();
    const centerServe = centerGame.tick(16, { ...idle, swing: true });

    const aimedGame = new SwingTennisGame();
    tick(aimedGame, 400, { left: true });
    const aimedServe = aimedGame.tick(16, { ...idle, left: true, swing: true });

    expect(aimedServe.ball.targetX).toBeLessThan(centerServe.ball.targetX - 120);
  });

  it('sends rally shots to absolute aimed lanes, not hitter-relative offsets', () => {
    const game = new SwingTennisGame();
    const court = game.getSnapshot().court;
    const center = court.x + court.width / 2;
    game.tick(16, { ...idle, swing: true, shotHoldMs: 400 });

    // Hold left the whole rally (aim ratchets to left3), release on the circle.
    let targetX = center;
    for (let t = 0; t < 6000; t += 16) {
      const snap = game.tick(16, { ...idle, left: true, swingHeld: true, heldShotMs: 400 + t });
      if (snap.ball.vy > 0 && snap.ball.y > 540) {
        const hit = game.tick(16, { ...idle, left: true, swing: true, shotHoldMs: 400 + t });
        if (hit.ball.vy < 0) {
          targetX = hit.ball.targetX;
        }
        break;
      }
      if (snap.opponentPoint !== '0') break;
    }

    expect(targetX).toBeLessThan(center - 250);
  });

  it('is beatable: wrong-footing the corners with aimed shots wins a point', () => {
    const game = new SwingTennisGame();
    let aimLeft = true;
    let released = false;
    let playerScored = false;

    for (let t = 0; t < 90000 && !playerScored; t += 16) {
      const aim = aimLeft ? { left: true } : { right: true };
      const snap = game.tick(16, { ...idle, ...aim, swingHeld: true, heldShotMs: 900 });
      if (snap.playerPoint !== '0' || snap.playerGames > 0) {
        playerScored = true;
        break;
      }
      if (snap.ball.vx === 0 && snap.ball.vy === 0) {
        // Between points: serve full-charge when it is our serve.
        released = false;
        if (snap.server === 'player') {
          game.tick(16, { ...idle, ...aim, swing: true, shotHoldMs: 900 });
        }
        continue;
      }
      if (snap.ball.vy < 0) {
        released = false;
      } else if (snap.ball.y > 540 && !released) {
        // Ball at the racket: swing at full charge, then aim for the other corner.
        const hit = game.tick(16, { ...idle, ...aim, swing: true, shotHoldMs: 900 });
        released = true;
        if (hit.ball.vy < 0) {
          aimLeft = !aimLeft;
        }
      }
    }

    expect(playerScored).toBe(true);
  });

  it('grades release contact by distance from the circle', () => {
    const control = new TennisSwingControl();
    const reach = 154;
    // Clean contact right at the athlete.
    expect(control.gradeContact(600, 560, 600, 560, reach)).toBe(1);
    // Ball slipped ~250 world px past (behind): reduced-quality stretch, not a whiff.
    const late = control.gradeContact(600, 810, 600, 560, reach);
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(1);
    // Way, way past: a true whiff.
    expect(control.gradeContact(600, 1140, 600, 560, reach)).toBe(-1);
    // Wide of the circle sideways beyond the forgiving ring: whiff.
    expect(control.gradeContact(600 + reach * 3, 560, 600, 560, reach)).toBe(-1);
    // The zone is SHALLOW in front: a ball 130px up-court whiffs (no early
    // swats), while the same distance BEHIND still connects for a dig-out.
    expect(control.gradeContact(600, 430, 600, 560, reach)).toBe(-1);
    expect(control.gradeContact(600, 690, 600, 560, reach)).toBeGreaterThan(0);
  });

  it('supports singles mode with benched partner and net opponent', () => {
    const game = new SwingTennisGame();
    game.setMatchMode('singles');
    const snapshot = game.getSnapshot();

    expect(snapshot.mode).toBe('singles');
    expect(snapshot.partner.onCourt).toBe(false);
    expect(snapshot.opponentB.onCourt).toBe(false);
    expect(snapshot.player.onCourt).toBe(true);
    expect(snapshot.opponentA.onCourt).toBe(true);

    // A singles rally still works: serve, and the lone opponent returns it.
    game.tick(16, { ...idle, swing: true, shotHoldMs: 400 });
    tick(game, 1300);
    expect(game.getSnapshot().rally).toBeGreaterThan(0);

    game.setMatchMode('doubles');
    expect(game.getSnapshot().partner.onCourt).toBe(true);
  });

  it('resets the match with restart input', () => {
    const game = new SwingTennisGame();

    game.tick(16, { ...idle, swing: true });
    tick(game, 3600);
    const scored = game.getSnapshot();
    expect(scored.opponentPoint).not.toBe('0');

    const reset = game.tick(16, { ...idle, restart: true });
    expect(reset.playerPoint).toBe('0');
    expect(reset.opponentPoint).toBe('0');
    expect(reset.playerGames).toBe(0);
    expect(reset.opponentGames).toBe(0);
    expect(reset.server).toBe('player');
  });
});
