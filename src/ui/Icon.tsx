import type { CSSProperties } from 'react';

/*
 * Pixel icon set. Every icon is a hand-drawn grid of letters; each letter is one pixel and
 * maps to a CSS class (blocks.css colours them with the design tokens). A 1px ink outline is
 * added around the art automatically. Rendered as SVG rects with crispEdges at a whole-number
 * scale, so icons never blur. Never emoji.
 *
 * Letters: x currentColor, k ink, w white text, c card cream, e card edge, r card red,
 * R danger red, l loss red, y yellow, o orange, g green, b blue, B light blue, p purple, m muted.
 */
type Grid = readonly string[];

const SUIT_SPADE: Grid = [
  '....xx....',
  '...xxxx...',
  '..xxxxxx..',
  '.xxxxxxxx.',
  'xxxxxxxxxx',
  'xxxxxxxxxx',
  'xxxxxxxxxx',
  '.xx.xx.xx.',
  '....xx....',
  '...xxxx...',
];
const SUIT_HEART: Grid = [
  '.xxx..xxx.',
  'xxxxxxxxxx',
  'xxxxxxxxxx',
  'xxxxxxxxxx',
  'xxxxxxxxxx',
  '.xxxxxxxx.',
  '..xxxxxx..',
  '...xxxx...',
  '....xx....',
];
const SUIT_DIAMOND: Grid = [
  '....xx....',
  '...xxxx...',
  '..xxxxxx..',
  '.xxxxxxxx.',
  'xxxxxxxxxx',
  'xxxxxxxxxx',
  '.xxxxxxxx.',
  '..xxxxxx..',
  '...xxxx...',
  '....xx....',
];
const SUIT_CLUB: Grid = [
  '....xxx....',
  '...xxxxx...',
  '...xxxxx...',
  '....xxx....',
  '.xxx.x.xxx.',
  'xxxxxxxxxxx',
  'xxxxxxxxxxx',
  '.xxx.x.xxx.',
  '.....x.....',
  '....xxx....',
  '...xxxxx...',
];

const CRY: Grid = [
  '...yyyy...',
  '.yyyyyyyy.',
  '.yyyyyyyy.',
  'yykkyykkyy',
  'yyByyyyByy',
  'yyByyyyByy',
  'yyBkkkkByy',
  '.yBkyyk.y.',
  '.yyyyyyyy.',
  '...yyyy...',
];

function dieFace(n: number): Grid {
  const pips: Record<number, [number, number][]> = {
    1: [[4, 4]],
    2: [[1, 1], [7, 7]],
    3: [[1, 1], [4, 4], [7, 7]],
    4: [[1, 1], [1, 7], [7, 1], [7, 7]],
    5: [[1, 1], [1, 7], [4, 4], [7, 1], [7, 7]],
    6: [[1, 1], [1, 7], [4, 1], [4, 7], [7, 1], [7, 7]],
  };
  const g = Array.from({ length: 10 }, () => Array<string>(10).fill('c'));
  for (const [r, c] of [[0, 0], [0, 9], [9, 0], [9, 9]]) g[r][c] = '.';
  for (let c = 1; c < 9; c++) g[9][c] = 'e';
  g[9][0] = '.'; g[9][9] = '.';
  for (const [r, c] of pips[n]) {
    const p = n === 1 ? 'r' : 'k';
    g[r][c] = p; g[r][c + 1] = p; g[r + 1][c] = p; g[r + 1][c + 1] = p;
  }
  return g.map((row) => row.join(''));
}

const ART = {
  spade: SUIT_SPADE,
  heart: [
    '.rrr..rrr.',
    'rwwrrrrrrr',
    'rwrrrrrrrr',
    'rrrrrrrrrr',
    'rrrrrrrrrr',
    '.rrrrrrrr.',
    '..rrrrrr..',
    '...rrrr...',
    '....rr....',
  ],
  diamond: SUIT_DIAMOND,
  club: SUIT_CLUB,
  /** Blackjack: an Ace and a Jack make 21. */
  blackjack: [
    '.cccccccc.kkcccccccck',
    'cccccccccckcccccccccc',
    'ccckkkcccckcccccrrccc',
    'cckkckkccckcccccrrccc',
    'cckkckkccckcccccrrccc',
    'cckkkkkccckccrrcrrccc',
    'cckkckkccckccrrcrrccc',
    'cckkckkccckcccrrrcccc',
    'cccccccccckcccccccccc',
    'cccccccccckcccccccccc',
    'cccccccccckcccccccccc',
    '.eeekkkkkkkkkkkkkeeek',
    '...kkkkkkkkkkkkkkkkkk',
    '...kkkwwwkkkkwwkkk...',
    '...kkwwkwwkkwwwkkk...',
    '...kkkkkwwkkkwwkkk...',
    '...kkkkwwkkkkwwkkk...',
    '...kkkwwkkkkkwwkkk...',
    '...kkwwwwwkkkwwkkk...',
    '....kkkkkkkkkkkkk....',
  ],
  /** Baccarat: the Player and Banker cards, and the 9 everyone wants. */
  baccarat: [
    '.bbbbbbbb.kkRRRRRRRRk',
    'bbbbbbbbbbkRRRRRRRRRR',
    'bbwwwwbbbbkRRRwwwwRRR',
    'bbwwbwwbbbkRRRwwRwwRR',
    'bbwwbwwbbbkRRRwwwwRRR',
    'bbwwwwbbbbkRRRwwRwwRR',
    'bbwwbbbbbbkRRRwwRwwRR',
    'bbwwbbbbbbkRRRwwwwRRR',
    'bbbbbbbbbbkRRRRRRRRRR',
    'bbbbbbbbbbkRRRRRRRRRR',
    'bbbbbbbbbbkRRRRRRRRRR',
    '.kkkkkkkkkkkkkkkkkkkk',
    '.....kkkkkkkkkkkkkkkk',
    '.....kkkkwwwkkkk.....',
    '.....kkkwwkwwkkk.....',
    '.....kkkwwkwwkkk.....',
    '.....kkkkwwwwkkk.....',
    '.....kkkkkkwwkkk.....',
    '.....kkkkwwwkkkk.....',
    '......kkkkkkkkk......',
  ],
  dice: dieFace(5),
  chat: [
    '.xxxxxxxxx.',
    'xxxxxxxxxxx',
    'xxxxxxxxxxx',
    'xxkxxkxxkxx',
    'xxxxxxxxxxx',
    '.xxxxxxxxx.',
    '..xxx......',
    '..xx.......',
    '..x........',
  ],
  smiley: [
    '...yyyy...',
    '.yyyyyyyy.',
    '.yyyyyyyy.',
    'yyykyykyyy',
    'yyykyykyyy',
    'yyyyyyyyyy',
    'yykyyyykyy',
    'yyykkkkyyy',
    '.yyyyyyyy.',
    '...yyyy...',
  ],
  fire: [
    '....r.....',
    '...rr.....',
    '...rrr..r.',
    '..rrorr.rr',
    '..rroorrrr',
    '.rrooyoorr',
    '.rooyyyoor',
    'rrooyyyoor',
    '.rooyyyor.',
    '..rrrrrr..',
  ],
  cry: CRY,
  back: [
    '...x......',
    '..xx......',
    '.xxxxxxxxx',
    'xxxxxxxxxx',
    '.xxxxxxxxx',
    '..xx......',
    '...x......',
  ],
  list: [
    'yy.xxxxxxx',
    'yy.xxxxxxx',
    '..........',
    'yy.xxxxxxx',
    'yy.xxxxxxx',
    '..........',
    'yy.xxxxxxx',
    'yy.xxxxxxx',
  ],
  close: [
    'xx......xx',
    'xxx....xxx',
    '.xxx..xxx.',
    '..xxxxxx..',
    '...xxxx...',
    '...xxxx...',
    '..xxxxxx..',
    '.xxx..xxx.',
    'xxx....xxx',
    'xx......xx',
  ],
  star: [
    '....yy....',
    '....yy....',
    '...yyyy...',
    'yyyyyyyyyy',
    '.yyyyyyyy.',
    '..yyyyyy..',
    '..yyyyyy..',
    '.yyy..yyy.',
    '.yy....yy.',
  ],
  'die-1': dieFace(1),
  'die-2': dieFace(2),
  'die-3': dieFace(3),
  'die-4': dieFace(4),
  'die-5': dieFace(5),
  'die-6': dieFace(6),

  // ---- the 8 reactions (PLAN-B, final) ----
  'react-bluff': [
    '...yyyy.....www.',
    '.yyyyyyyy..ww.ww',
    '.kyyyyyyk.....ww',
    'yykkyykkyy...ww.',
    'yyyyyyyyyy...ww.',
    'ykkkyykkky......',
    'yyyyyyyyyy...ww.',
    'yyyyykkkyy......',
    '.yyyyyyyy.......',
    '...yyyy.........',
  ],
  'react-lucky': [
    '.ggg...ggg.',
    'ggggg.ggggg',
    'ggggg.ggggg',
    'gggggkggggg',
    '.ggggkgggg.',
    '..kkkkkkk..',
    '.ggggkgggg.',
    'gggggkggggg',
    'ggggg.ggggg',
    'ggggg.ggggg',
    '.ggg.g.ggg.',
    '......g....',
    '.......g...',
  ],
  'react-nit': [
    '.....oooooo.........',
    '....ooyyooyyo.......',
    '...oyyyooyyyoo......',
    '..ooooyyyyooooo.ggg.',
    '..oyyooyyooyyoo.gkgg',
    '.kkkkkkkkkkkkkkkgggg',
    '..gg.......gg...ggg.',
    '..gg.......gg.......',
  ],
  'react-tilt': [
    'w.w....w.w',
    '.w......w.',
    '...llll...',
    '.llllllll.',
    '.kkllllkk.',
    'lllkllklll',
    'llwkllwkll',
    'llllllllll',
    'llkwkwkwll',
    '.llllllll.',
    '...llll...',
  ],
  'react-fish': [
    '....bbbb......',
    '..BBBBBBBB..bb',
    '.BwkBBBBBBBbbb',
    'BBkkBBBBBBbb..',
    'kBBBBBBBBBBb..',
    '.BBBBBBBBBbbb.',
    '..BBBBBBBB.bbb',
    '....bbb...bb..',
  ],
  'react-cry': CRY,
  'react-shipit': [
    '.......yyyyy',
    '.........yyy',
    '........yyyy',
    '.......yyy.y',
    '......yyy...',
    '.....yyy....',
    'rrcrrcrr....',
    'rrrrrrrr....',
    'kkkkkkkk....',
    'bbcbbcbb....',
    'bbbbbbbb....',
    'kkkkkkkk....',
    'ggcggcgg....',
    'gggggggg....',
  ],
  'react-ggez': [
    'y....yy....y',
    'yy...yy...yy',
    'yyy.yyyy.yyy',
    'yyyyyyyyyyyy',
    'yyyyybbyyyyy',
    'yryyybbyyyry',
    'yyyyyyyyyyyy',
    'kkkkkkkkkkkk',
    'yyyyyyyyyyyy',
  ],
} satisfies Record<string, Grid>;

export type IconName = keyof typeof ART;
export const ICON_NAMES = Object.keys(ART) as IconName[];

/** Suits by card letter, drawn without the outline so they sit cleanly on a card face. */
export const SUIT_ICON: Record<string, IconName> = { s: 'spade', h: 'heart', d: 'diamond', c: 'club' };
export const SUIT_PLAIN: Record<string, Grid> = { spade: SUIT_SPADE, heart: SUIT_HEART, diamond: SUIT_DIAMOND, club: SUIT_CLUB };

interface Built { w: number; h: number; runs: { x: number; y: number; n: number; c: string }[] }
const cache = new Map<string, Built>();

function build(name: string, grid: Grid, outline: boolean): Built {
  const key = `${name}:${outline}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pad = outline ? 1 : 0;
  const h = grid.length + pad * 2;
  const w = Math.max(...grid.map((r) => r.length)) + pad * 2;
  const cells: string[][] = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => grid[y - pad]?.[x - pad] ?? '.'));
  if (outline) {
    const filled = (y: number, x: number) => cells[y]?.[x] !== undefined && cells[y][x] !== '.' && cells[y][x] !== '#';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (cells[y][x] !== '.') continue;
      if (filled(y - 1, x) || filled(y + 1, x) || filled(y, x - 1) || filled(y, x + 1)) cells[y][x] = '#';
    }
  }
  const runs: Built['runs'] = [];
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      const c = cells[y][x];
      let n = 1;
      while (x + n < w && cells[y][x + n] === c) n++;
      if (c !== '.') runs.push({ x, y, n, c: c === '#' ? 'k' : c });
      x += n;
    }
  }
  const out = { w, h, runs };
  cache.set(key, out);
  return out;
}

export interface IconProps {
  name: IconName;
  /** Whole-number pixel scale (1 art pixel = scale CSS px). Never fractional. */
  scale?: number;
  /** Accessible name. Without one the icon is decorative and hidden from screen readers. */
  label?: string;
  /** Draw the automatic 1px ink outline (default true). */
  outline?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function Icon({ name, scale = 2, label, outline = true, className = '', style }: IconProps) {
  const s = Math.max(1, Math.round(scale));
  const plain = !outline && SUIT_PLAIN[name];
  const b = build(name, plain || ART[name], outline);
  return (
    <svg
      className={`px-ic ${className}`}
      width={b.w * s}
      height={b.h * s}
      viewBox={`0 0 ${b.w} ${b.h}`}
      shapeRendering="crispEdges"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      style={style}
    >
      {b.runs.map((r, i) => <rect key={i} className={`p-${r.c}`} x={r.x} y={r.y} width={r.n} height={1} />)}
    </svg>
  );
}

/** Icon size in art pixels (with outline), for layout math. */
export function iconSize(name: IconName, outline = true): { w: number; h: number } {
  const b = build(name, (!outline && SUIT_PLAIN[name]) || ART[name], outline);
  return { w: b.w, h: b.h };
}

/** The whole-number scale that draws an icon closest to `px` CSS pixels on its longest side. */
export function iconScaleFor(name: IconName, px: number): number {
  const { w, h } = iconSize(name);
  return Math.max(1, Math.round(px / Math.max(w, h)));
}

// ---- Reactions ----
export const REACT_KINDS = ['bluff', 'lucky', 'nit', 'tilt', 'fish', 'cry', 'shipit', 'ggez'] as const;
export type ReactKind = (typeof REACT_KINDS)[number];
export const REACT_LABEL: Record<ReactKind, string> = {
  bluff: 'BLUFF?', lucky: 'LUCKY', nit: 'NIT', tilt: 'TILT', fish: 'FISH', cry: 'CRY', shipit: 'SHIP IT', ggez: 'GG EZ',
};

/** A reaction tile: pixel art on a coloured tile with its Silkscreen label. A button when onClick is given. */
export function ReactionTile({ kind, onClick, scale = 2, pop, className = '' }: {
  kind: ReactKind; onClick?: () => void; scale?: number; pop?: boolean; className?: string;
}) {
  const body = (
    <>
      <span className="px-react-art"><Icon name={`react-${kind}`} scale={scale} /></span>
      <span className="px-react-label">{REACT_LABEL[kind]}</span>
    </>
  );
  const cls = `px-react px-react--${kind} ${pop ? 'px-pop' : ''} ${className}`;
  if (onClick) return <button type="button" className={cls} onClick={onClick} aria-label={`React: ${REACT_LABEL[kind]}`}>{body}</button>;
  return <span className={cls} role="img" aria-label={REACT_LABEL[kind]}>{body}</span>;
}
