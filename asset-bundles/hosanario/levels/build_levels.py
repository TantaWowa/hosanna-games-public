#!/usr/bin/env python3
"""Builds the Hosanario Tiled level JSON files (canonical Hs2d subset).

The level geometry is authored as ASCII rows (one char per 64px tile):
  .  empty            #  solid floor tile (kind 0)
  B  solid block tile (kind 1)
  P  player spawn     G  exit gate (64x128 art, object bottom sits on G row + 1)
  C  coin             K  checkpoint flag (64x96, planted on the tile below)
  W  walker enemy     F  flyer enemy
  M  horizontal moving platform   V  vertical moving platform

Holes are carved out of the bottom floor rows per-level (`holes`), each hole
also emitting a `hazard` kill rect in the `zones` object group so falling in
dies immediately instead of waiting for the world-bottom kill plane.

Output is already canonical (orthogonal, finite, CSV data, one embedded
tileset, no flips) so `hst game prep-level` passes it through unchanged.
"""
import json
import os

TILE = 64
WIDTH = 228

# --- shared ASCII helpers (mirrors the retired HosanarioLevel.ts stamps) ---


def stamp(row: str, x: int, value: str) -> str:
    return row[:x] + value + row[x + len(value):]


def level_row(stamps=()) -> str:
    row = '.' * WIDTH
    for x, value in stamps:
        row = stamp(row, x, value)
    return row


LEVEL_1_ROWS = [
    level_row([(36, 'C'), (66, 'CCC'), (70, 'M'), (78, 'C'), (126, 'F'), (176, 'C'), (188, 'CC'), (194, 'V')]),
    level_row([(28, 'V'), (54, 'BBBBBB'), (106, 'BBBBBB'), (158, 'BBBBBB')]),
    level_row([(28, 'C'), (58, 'CC'), (62, 'V'), (88, 'F'), (145, 'C'), (162, 'CC'), (166, 'M'), (198, 'C'), (202, 'CC')]),
    level_row([(44, 'BBBBB'), (92, 'BBBBBB'), (142, 'BBBBBB'), (190, 'BBBBB')]),
    level_row([(34, 'M'), (40, 'CCC'), (64, 'C'), (96, 'V'), (102, 'CC'), (120, 'W'), (170, 'C'), (174, 'CC')]),
    level_row([(62, 'BBBBBB'), (112, 'BBBBBB'), (164, 'BBBBBB')]),
    level_row([(83, 'C'), (112, 'CCC'), (116, 'M'), (138, 'F'), (170, 'CC'), (174, 'V'), (210, 'G')]),
    level_row([(82, 'BBBBBB'), (132, 'BBBBBB'), (154, 'M'), (184, 'BBBBBB'), (208, 'BBBBBBBB')]),
    level_row([(48, 'BBBBBB'), (66, 'BBBBBB'), (104, 'C'), (124, 'CC'), (128, 'V'), (158, 'W'), (193, 'CCC'), (198, 'M')]),
    level_row([(28, 'C'), (74, 'M'), (132, 'BBBBBB'), (174, 'C')]),
    level_row([(32, 'BBBBBB'), (68, 'M'), (110, 'F'), (152, 'BBBBBB'), (188, 'V')]),
    level_row([(18, 'C'), (54, 'V'), (96, 'C'), (138, 'CC'), (142, 'M'), (188, 'W')]),
    level_row([(18, 'BBBBBB'), (118, 'M'), (172, 'BBBBBB')]),
    level_row([(52, 'W'), (80, 'CCC'), (84, 'M'), (118, 'C'), (156, 'CC'), (160, 'V'), (198, 'F')]),
    level_row([(10, 'BBBBBB'), (58, 'BBBBBB'), (82, 'M'), (136, 'C'), (150, 'V')]),
    level_row([(31, 'BBBBBB'), (90, 'C'), (108, 'CCC'), (112, 'M'), (154, 'BBBBBB'), (180, 'CC'), (184, 'V')]),
    level_row([(20, 'C'), (52, 'BBBBBB'), (78, 'CC'), (82, 'V'), (118, 'W'), (142, 'C'), (146, 'M'), (182, 'C')]),
    level_row([(73, 'BBBBBB'), (124, 'V'), (144, 'C'), (200, 'BBBBBB')]),
    level_row([(36, 'F'), (60, 'C'), (64, 'M'), (96, 'BBBBBB'), (130, 'CC'), (134, 'V'), (168, 'W')]),
    level_row([(38, 'V'), (68, 'BBBBB'), (116, 'V'), (118, 'BBBBBB'), (150, 'C'), (154, 'M'), (190, 'C')]),
    level_row([(76, 'C'), (104, 'M'), (134, 'F'), (140, 'BBBBBB'), (162, 'BBBBBB'), (196, 'V')]),
    level_row([(34, 'W'), (78, 'BBBBB'), (100, 'C'), (118, 'CC'), (122, 'M'), (176, 'BBBBBB')]),
    level_row([(40, 'BBBBBB'), (88, 'BBBBB'), (118, 'F'), (144, 'V'), (166, 'M'), (186, 'W'), (190, 'BBBBBB')]),
    level_row([(62, 'C'), (72, 'BBBBB'), (106, 'CC'), (110, 'M'), (158, 'C'), (174, 'CC'), (178, 'V'), (200, 'BBBBBB')]),
    level_row([(52, 'BBBBB'), (60, 'BBBBBB'), (116, 'V'), (130, 'BBBBBB'), (208, 'BBBBBBBB')]),
    level_row([(42, 'W'), (44, 'BBBBB'), (70, 'CC'), (74, 'V'), (96, 'C'), (120, 'CCC'), (124, 'M'), (152, 'F'), (204, 'C')]),
    level_row([(28, 'BBBBBB'), (36, 'BBBBB'), (94, 'BBBBBBBB'), (120, 'M'), (148, 'F'), (183, 'BBBBBBBBBB')]),
    level_row([(18, 'C'), (22, 'BBBBB'), (76, 'BBBBBB'), (104, 'V'), (132, 'W'), (146, 'V'), (172, 'C')]),
    level_row([(14, 'BBBBBBBB'), (52, 'BBBBB'), (59, 'BBBBBBBB'), (84, 'CCC'), (88, 'M'), (157, 'BBBBBBBBB'), (192, 'CC'), (196, 'V')]),
    # First walker sits ON the row-30 platform (tiles 28-35) so it patrols up
    # there instead of dropping down and owning the whole spawn stretch.
    level_row([(2, 'P'), (31, 'W'), (44, 'C'), (64, 'CCC'), (68, 'V'), (94, 'BBBBBBBB'), (136, 'C'), (154, 'CCC'), (158, 'M'), (184, 'W')]),
    level_row([(28, 'BBBBBBBB'), (66, 'CCC'), (70, 'M'), (113, 'BBBBBBBB'), (126, 'F'), (142, 'CC'), (146, 'V'), (168, 'C'), (207, 'BBBBBBBBBB')]),
    level_row([(43, 'BBBBB'), (78, 'C'), (100, 'CC'), (104, 'M'), (134, 'BBBBBBBB'), (168, 'CCC'), (172, 'V'), (192, 'F')]),
    '#' * WIDTH,
    '#' * WIDTH,
]

# Level 2 "Sky Bridges": horizontal run with short block tiers, moving
# platforms bridging the pits, and a zig-zag climb to an elevated gate.
# Only the lower third is authored; the sky stays open for the debug zoom.
LEVEL_2_ROWS = (
    [level_row() for _ in range(21)]
    + [
        level_row([(157, 'CCC'), (212, 'G')]),                                                            # 21
        level_row([(156, 'BBBBBB'), (164, 'M'), (172, 'BBBBB'), (210, 'BBBBBB')]),                        # 22
        level_row([(205, 'CC')]),                                                                         # 23
        level_row([(150, 'V'), (204, 'BBBBBB')]),                                                         # 24
        level_row([(77, 'CC'), (211, 'CC')]),                                                             # 25
        level_row([(76, 'BBBBB'), (140, 'BBBBB'), (174, 'CC'), (196, 'F'), (210, 'BBBBBB')]),             # 26
        level_row([(53, 'CCC'), (133, 'W'), (205, 'CC')]),                                                # 27
        level_row([(35, 'V'), (52, 'BBBBBB'), (69, 'BBBBB'), (109, 'F'), (132, 'BBBBBB'), (191, 'V'), (204, 'BBBBBB')]),  # 28
        level_row([(2, 'P'), (63, 'CC'), (197, 'CC')]),                                                   # 29
        level_row([(44, 'BBBBBB'), (62, 'BBBBB'), (86, 'CC'), (124, 'BBBBB'), (196, 'BBBBBB')]),          # 30
        level_row([(10, 'CCC'), (20, 'W'), (90, 'W'), (114, 'CC'), (160, 'W')]),                          # 31
    ]
    + ['#' * WIDTH, '#' * WIDTH]
)

# Level 3 "The Gauntlet": the hard set — chained pits (including a double pit
# with a ground island), walkers patrolling elevated ledges, flyers guarding
# every crossing, and a six-tier zig-zag climb guarded by a flyer at the top.
LEVEL_3_ROWS = (
    [level_row() for _ in range(19)]
    + [
        level_row([(208, 'G'), (212, 'CC')]),                                                             # 19
        level_row([(200, 'F'), (206, 'BBBBB')]),                                                          # 20
        level_row([(215, 'CC')]),                                                                         # 21
        level_row([(214, 'BBBBBB')]),                                                                     # 22
        level_row([(209, 'CC')]),                                                                         # 23
        level_row([(208, 'BBBBB')]),                                                                      # 24
        level_row([(157, 'F'), (165, 'CC'), (215, 'CC')]),                                                # 25
        level_row([(164, 'BBBBB'), (214, 'BBBBBB')]),                                                     # 26
        level_row([(53, 'F'), (81, 'CC'), (127, 'CC'), (172, 'V'), (209, 'CC')]),                         # 27
        level_row([(25, 'F'), (80, 'BBBBB'), (111, 'F'), (126, 'BBBBB'), (156, 'BBBBB'), (195, 'V')]),    # 28
        level_row([(2, 'P'), (74, 'W'), (100, 'M'), (127, 'W'), (201, 'CC')]),                            # 29
        level_row([(49, 'CC'), (72, 'BBBBB'), (88, 'BBBBB'), (118, 'BBBBB'), (134, 'BBBBB'), (148, 'BBBBB'), (200, 'BBBBBB')]),  # 30
        level_row([(8, 'CC'), (16, 'W'), (70, 'W'), (96, 'W'), (130, 'W'), (174, 'CC')]),                 # 31
    ]
    + ['#' * WIDTH, '#' * WIDTH]
)

LEVELS = {
    1: {
        'rows': LEVEL_1_ROWS,
        # (startTileX, endTileX inclusive) carved out of the bottom floor rows
        'holes': [(46, 48), (101, 103), (141, 144), (196, 198)],
        # tileX of each checkpoint flag, planted on the ground row
        'checkpoints': [60, 122, 176],
    },
    2: {
        'rows': LEVEL_2_ROWS,
        'holes': [(34, 36), (76, 79), (108, 111), (146, 149), (190, 193)],
        'checkpoints': [58, 118, 182],
    },
    3: {
        'rows': LEVEL_3_ROWS,
        # Double pit at 44-55 with a four-tile island between (48-51).
        'holes': [(24, 27), (44, 47), (52, 55), (80, 83), (110, 113), (138, 141), (162, 165), (194, 197)],
        'checkpoints': [64, 122, 178],
    },
}

# Solvability guard rails derived from the sim constants (HosanarioGame.ts):
# jump velocity 820 / gravity 2200 -> apex ~153px (2.4 tiles): risers must stay
# <= 2 tiles. Full-speed airtime ~0.75s at 420px/s -> ~4.9 tiles of reach:
# pits wider than 4 tiles are uncrossable without a platform.
MAX_HOLE_TILES = 4


def validate_level(number: int, config: dict) -> None:
    rows = config['rows']
    height = len(rows)
    for index, row in enumerate(rows):
        assert len(row) == WIDTH, f'level {number} row {index}: width {len(row)} != {WIDTH}'
    joined = ''.join(rows)
    assert joined.count('P') == 1, f'level {number}: needs exactly one P spawn'
    assert joined.count('G') == 1, f'level {number}: needs exactly one G gate'
    for start, end in config['holes']:
        assert end - start + 1 <= MAX_HOLE_TILES, f'level {number}: hole ({start},{end}) is wider than a full-speed jump'
        for tile_x in config['checkpoints']:
            assert not (start <= tile_x <= end), f'level {number}: checkpoint {tile_x} floats over hole ({start},{end})'
    for y in range(height):
        x = rows[y].find('G')
        if x >= 0:
            assert y + 1 < height and rows[y + 1][x] in '#B', f'level {number}: gate at ({x},{y}) has no footing below'


def props(values: dict) -> list:
    out = []
    for name, value in values.items():
        kind = 'string'
        if isinstance(value, bool):
            kind = 'bool'
        elif isinstance(value, int):
            kind = 'int'
        elif isinstance(value, float):
            kind = 'float'
        out.append({'name': name, 'type': kind, 'value': value})
    return out


def build_level(config: dict) -> dict:
    rows = [list(row) for row in config['rows']]
    height = len(rows)
    ground_row = height - 2  # first of the two solid floor rows

    for start, end in config['holes']:
        for y in (ground_row, ground_row + 1):
            for x in range(start, end + 1):
                rows[y][x] = '.'

    def solid_at(x, y):
        return 0 <= x < WIDTH and 0 <= y < height and rows[y][x] in '#B'

    def settle_walker(x, y):
        """Walkers authored on empty air would rain down mid-game; settle them
        onto solid footing at build time so they patrol bounded stretches."""
        for dx in (0, -1, 1, -2, 2, -3, 3, -4, 4):
            column = x + dx
            if not 0 <= column < WIDTH:
                continue
            for row_y in range(y, height - 1):
                if solid_at(column, row_y + 1):
                    return column, row_y
        return None

    terrain = []
    objects = []
    zones = []
    next_id = [1]

    def add(target, obj_type, name, x, y, w, h, properties=None):
        obj = {'id': next_id[0], 'name': name, 'type': obj_type,
               'x': x, 'y': y, 'width': w, 'height': h, 'rotation': 0, 'visible': True}
        if properties:
            obj['properties'] = props(properties)
        next_id[0] += 1
        target.append(obj)

    for y in range(height):
        for x in range(WIDTH):
            token = rows[y][x]
            wx, wy = x * TILE, y * TILE
            if token == '#':
                terrain.append(1)  # tileset kind 0: floor
            elif token == 'B':
                terrain.append(2)  # tileset kind 1: block
            else:
                terrain.append(0)
            if token == 'C':
                add(objects, 'coin', f'coin-{x}-{y}', wx, wy, TILE, TILE)
            elif token == 'W':
                settled = settle_walker(x, y)
                if settled:
                    add(objects, 'enemy', f'walker-{x}-{y}', settled[0] * TILE, settled[1] * TILE, TILE, TILE,
                        {'variant': 'walker'})
            elif token == 'F':
                add(objects, 'enemy', f'flyer-{x}-{y}', wx, wy, TILE, TILE, {'variant': 'flyer'})
            elif token == 'M':
                add(objects, 'platform', f'platform-{x}-{y}', wx, wy, 128, 24, {'axis': 'horizontal'})
            elif token == 'V':
                add(objects, 'platform', f'platform-{x}-{y}', wx, wy, 128, 24, {'axis': 'vertical'})
            elif token == 'G':
                # 64x128 gate; bottom flush with the platform row below the G token
                add(objects, 'exit-gate', 'exit', wx, (y + 1) * TILE - 128, 64, 128)
            elif token == 'P':
                add(zones, 'player-spawn', 'spawn', wx, wy, TILE, TILE)

    ground_top = ground_row * TILE
    for index, tile_x in enumerate(config['checkpoints']):
        add(objects, 'checkpoint', f'checkpoint-{index + 1}', tile_x * TILE, ground_top - 96, 64, 96,
            {'order': index + 1})
    for start, end in config['holes']:
        add(zones, 'hazard', f'pit-{start}', start * TILE, ground_top + TILE,
            (end - start + 1) * TILE, height * TILE - (ground_top + TILE))

    image_layer_id = [1000]

    def image_layer(name, image, properties, **kwargs):
        layer = {'type': 'imagelayer', 'id': image_layer_id[0], 'name': name, 'image': image,
                 'x': 0, 'y': 0, 'opacity': 1, 'visible': True,
                 'properties': props(properties)}
        layer.update(kwargs)
        image_layer_id[0] += 1
        return layer

    return {
        'type': 'map',
        'orientation': 'orthogonal',
        'renderorder': 'right-down',
        'infinite': False,
        'width': WIDTH,
        'height': height,
        'tilewidth': TILE,
        'tileheight': TILE,
        'properties': props({'hs2d:clearColor': '#7dd3fc'}),
        'tilesets': [{
            'firstgid': 1,
            'name': 'tile-atlas',
            'image': 'tile-atlas.png',
            'imagewidth': 128,
            'imageheight': 64,
            'tilewidth': TILE,
            'tileheight': TILE,
            'columns': 2,
            'tilecount': 2,
            'tiles': [
                {'id': 0, 'properties': props({'solid': True})},
                {'id': 1, 'properties': props({'solid': True})},
            ],
        }],
        'layers': [
            # All backgrounds compose 'direct': one clipped blit per frame, no
            # intermediate surfaces (Roku fill-rate is the fps ceiling).
            image_layer('sky', 'sky.png', {
                'hs2d:asset': 'sky',
                'hs2d:designHeight': 720,
                'hs2d:compose': 'direct',
            }, parallaxx=0, parallaxy=0),
            # (no hills layer: parallax-hills.png is placeholder art the old
            # pipeline never actually displayed — the mountain backdrop lives
            # in the sky image)
            image_layer('clouds', 'clouds-strip.png', {
                'hs2d:asset': 'clouds-strip',
                'hs2d:designHeight': 720,
                'hs2d:compose': 'direct',
                'hs2d:scrollSlack': 1280,
                'hs2d:driftX': 7,
            }, parallaxx=0.08, parallaxy=0, offsety=24),
            {
                'type': 'tilelayer', 'id': 1, 'name': 'terrain',
                'width': WIDTH, 'height': height, 'x': 0, 'y': 0,
                'opacity': 1, 'visible': True, 'data': terrain,
                'properties': props({'hs2d:mode': 'auto', 'hs2d:z': 40}),
            },
            {
                'type': 'objectgroup', 'id': 2, 'name': 'entities',
                'draworder': 'topdown', 'opacity': 1, 'visible': True, 'x': 0, 'y': 0,
                'objects': objects,
            },
            # In FRONT of the world (placed after the entity layer): a
            # translucent water band anchored to the world bottom
            # (anchorBottomWorldY). anchorWorldHeight declares the band's
            # depth in WORLD px, so it Y-scales with the camera zoom and the
            # waterline holds its world position (just below the ground top)
            # at every zoom instead of flooding up over the terrain when the
            # camera pulls back. At ground level (camera bottom-clamped) the
            # band rests at the screen bottom. Climbing recedes it below the
            # screen at parallaxy times the world's on-screen rate (vertical
            # parallax); the rise clamps at zero so zooming out never lifts
            # it above its rest.
            image_layer('water', 'water-strip.png', {
                'hs2d:asset': 'water-strip',
                'hs2d:designHeight': 720,
                'hs2d:compose': 'direct',
                'hs2d:scrollSlack': 1280,
                'hs2d:driftX': 16,
                'hs2d:anchorBottomWorldY': height * TILE,
                'hs2d:anchorWorldHeight': 60,
            }, parallaxx=0.6, parallaxy=0.5),
            {
                'type': 'objectgroup', 'id': 3, 'name': 'zones',
                'draworder': 'topdown', 'opacity': 1, 'visible': True, 'x': 0, 'y': 0,
                'objects': zones,
                'properties': props({'hs2d:role': 'zones'}),
            },
        ],
    }


def main() -> None:
    out_dir = os.path.dirname(os.path.abspath(__file__))
    for number, config in LEVELS.items():
        validate_level(number, config)
        path = os.path.join(out_dir, f'level-{number}.json')
        with open(path, 'w') as handle:
            json.dump(build_level(config), handle, separators=(',', ':'))
        print(f'wrote {path} ({os.path.getsize(path)} bytes)')


if __name__ == '__main__':
    main()
