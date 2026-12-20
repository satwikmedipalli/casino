"""Draws the app icon and the launch picture in the game's pixel style. Run: python3 art/icon.py (no packages needed)."""
import math, struct, zlib, os
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '../ios/App/App/Assets.xcassets')
N = 32
INK, CREAM, EDGE, RED, YELLOW, ORANGE, WHITE = '#0e161b', '#f4f1e8', '#c8c2b3', '#d42f35', '#ffd23f', '#ff9800', '#ffffff'
BG = '#1b2b34'
SPADE = ['....xx....', '...xxxx...', '..xxxxxx..', '.xxxxxxxx.', 'xxxxxxxxxx', 'xxxxxxxxxx', 'xxxxxxxxxx', '.xx.xx.xx.', '....xx....', '...xxxx...']
HEART = ['xx.xx', 'xxxxx', 'xxxxx', '.xxx.', '..x..']
rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def swirl(x, y):
    dx, dy = x - 15.5, y - 15.5
    r, a = math.hypot(dx, dy), math.atan2(dy, dx)
    v = math.sin(a * 3 + r * 0.33)
    shades = ['#0a4f86', '#0a63ad', '#0a74c9']
    return shades[0 if v < -0.35 else 1 if v < 0.4 else 2]

def draw(g):
    def put(x, y, c):
        if 0 <= x < N and 0 <= y < N: g[y][x] = c
    def card(x, y, w, h, face, edge):
        for j in range(-1, h + 1):
            for i in range(-1, w + 1):
                if (i in (-1, w)) and (j in (-1, h)): continue
                put(x + i, y + j, INK)
        for j in range(h):
            for i in range(w):
                if (i in (0, w - 1)) and (j in (0, h - 1)): put(x + i, y + j, INK); continue
                put(x + i, y + j, edge if j == h - 1 else face)
    def art(rows, x, y, c):
        for j, row in enumerate(rows):
            for i, p in enumerate(row):
                if p == 'x': put(x + i, y + j, c)
    card(14, 4, 13, 19, RED, '#9c2226')          # the card behind
    art(HEART, 21, 7, CREAM)
    card(5, 7, 14, 20, CREAM, EDGE)              # the spade in front
    art(SPADE, 7, 12, INK)
    cx, cy = 23, 23                              # a chip
    for j in range(-6, 7):
        for i in range(-6, 7):
            d = math.hypot(i, j)
            if d < 6.3: put(cx + i, cy + j, INK)
            if d < 5.3:
                edge = d >= 3.4
                notch = edge and (abs(i) <= 1 or abs(j) <= 1)
                put(cx + i, cy + j, WHITE if notch else YELLOW if edge else ORANGE)
    art(['.x.', 'xxx', '.x.'], cx - 1, cy - 1, YELLOW)

def png(path, g, scale, alpha=False):
    raw = b''
    for row in g:
        line = b''.join(((bytes(rgb(c)) + (b'\xff' if alpha else b'')) if c else b'\0\0\0\0') * scale for c in row)
        raw += (b'\0' + line) * scale
    n = N * scale
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 6 if alpha else 2, 0, 0, 0))
                + chunk(b'sRGB', b'\0') + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

icon = [[swirl(x, y) for x in range(N)] for y in range(N)]
draw(icon)
png(f'{ASSETS}/AppIcon.appiconset/AppIcon-512@2x.png', icon, 32)
splash = [[None] * N for _ in range(N)]
draw(splash)
for k in (1, 2, 3): png(f'{ASSETS}/Splash.imageset/splash@{k}x.png', splash, 8 * k, True)
