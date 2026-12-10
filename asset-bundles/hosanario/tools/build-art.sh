#!/bin/zsh
# Builds the derived Hosanario art (atlases + parallax strips) from the source
# pose/tile PNGs in ../images. Requires ImageMagick (`magick`).
#
# Outputs (all in ../images):
#   tile-atlas.png    128x64   floor(kind 0) | block(kind 1) — single-tileset atlas
#   player-atlas.png  1024x80  8 right-facing poses then the same 8 mirrored left
#   checkpoint.png    128x96   flag-down(frame 0) | flag-up(frame 1)
#   platform.png      128x24   moving platform
#   sky.png           1280x720 screen-fit sky
#   hills-strip.png   2560x720 periodic hills (period 1280) for scrollSlack wrap
#   clouds-strip.png  2048x288 periodic drifting cloud band (period 1024)
set -e
cd "$(dirname "$0")/../images"

# --- terrain tileset atlas (one tileset: Tiled canonical subset allows only one) ---
magick tile-floor.png tile-block.png +append tile-atlas.png

# --- enemy atlas: walker(frame 0) | flyer(frame 1) ---
magick enemy-walker.png enemy-flyer.png +append enemy-atlas.png

# --- player atlas: idle run1-4 jump fall dead, right then mirrored left ---
poses=(idle run-1 run-2 run-3 run-4 jump fall dead)
rights=()
lefts=()
for pose in $poses; do
  rights+=(player-$pose.png)
  magick player-$pose.png -flop /tmp/hosanario-player-$pose-l.png
  lefts+=(/tmp/hosanario-player-$pose-l.png)
done
magick $rights $lefts +append player-atlas.png
rm -f /tmp/hosanario-player-*-l.png

# --- checkpoint flag: 64x96 frames, down (grey) then raised (gold) ---
magick -size 64x96 xc:none \
  -fill '#64748b' -draw 'rectangle 29,6 35,90' \
  -fill '#475569' -draw 'rectangle 22,88 42,95' \
  -fill '#94a3b8' -draw 'polygon 35,64 56,72 35,80' \
  /tmp/hosanario-cp-down.png
magick -size 64x96 xc:none \
  -fill '#64748b' -draw 'rectangle 29,6 35,90' \
  -fill '#475569' -draw 'rectangle 22,88 42,95' \
  -fill '#fbbf24' -draw 'polygon 35,8 62,18 35,28' \
  -fill '#f59e0b' -draw 'rectangle 35,8 38,28' \
  /tmp/hosanario-cp-up.png
magick /tmp/hosanario-cp-down.png /tmp/hosanario-cp-up.png +append checkpoint.png
rm -f /tmp/hosanario-cp-down.png /tmp/hosanario-cp-up.png

# --- moving platform (matches the old DrawRect art) ---
magick -size 128x24 xc:'#713f12' -fill '#facc15' -draw 'rectangle 6,4 122,9' platform.png

# --- sky: screen-fit single blit ---
magick parallax-sky.png -resize '1280x720!' sky.png

# --- hills: SINGLE period (1280); the direct layer composes two copies for the
# wrap, keeping the bitmap under the Roku 2048px texture cap.
magick parallax-hills.png -resize '1280x720!' hills-strip.png

# --- foreground sea band: seamless wavy Mario-style water (foam crest + depth
# gradient), screen-pinned to the bottom. Period 1280; see gen-water-strip.mjs.
# (cwd is ../images here, so the generator is one dir up under tools/.) ---
node ../tools/gen-water-strip.mjs

# --- drifting cloud band: single period 1280, band 288 (double-drawn at compose) ---
python3 - <<'EOF'
import subprocess
period, band = 1280, 288
placements = [  # (large?, fx, fy, scale) — mirrors the old controller tables
    (True, 0.04, 0.08, 1.9), (False, 0.27, 0.42, 1.2), (True, 0.46, 0.0, 1.5),
    (False, 0.63, 0.5, 1.0), (True, 0.78, 0.22, 2.1), (False, 0.9, 0.6, 1.3),
]
args = ['magick', '-size', f'{period}x{band}', 'xc:none']
for large, fx, fy, scale in placements:
    src = 'tile-cloud-large.png' if large else 'tile-cloud-small.png'
    w, h = int(192 * scale), int(96 * scale)
    x = min(int(fx * period), max(0, period - w - 4))
    y = min(int(fy * band), max(0, band - h))
    args += ['(', src, '-resize', f'{w}x{h}!', ')', '-geometry', f'+{x}+{y}', '-composite']
args.append('clouds-strip.png')
subprocess.run(args, check=True)
EOF

echo "hosanario art built:"
magick identify -format '%f %wx%h\n' tile-atlas.png player-atlas.png checkpoint.png platform.png sky.png hills-strip.png clouds-strip.png
