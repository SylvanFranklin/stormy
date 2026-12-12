// An animated maze behind every progress cue. A band of maze about two thirds
// of the tile wide sweeps left to right: a fresh maze grows at its leading edge
// and dissolves at its trailing edge, leaving an empty third that travels ahead
// of the growth. The tile wraps, so each lap's maze follows the last seamlessly.
// The tile is a mask; CSS paints it in white at partial opacity, so the maze is
// always a lighter shade of whatever field it sits on. Each frame is a small
// PNG at one pixel per stroke width; CSS scales it up with hard edges.

export const mazeCols = 40, mazeRows = 6, mazeCell = 9;
const fadeMs = 320;
// New passages flash at full strength, then settle so the ripple front stands out.
const settleMs = 1400, settled = .5;

export type Random = () => number;
interface Edge { a: number; b: number }
interface Visible { edge: Edge; path?: string; born: number; dying: number | null }

const wrap = (value: number, size: number) => (value % size + size) % size;
const cellAt = (col: number, row: number) => wrap(row, mazeRows) * mazeCols + wrap(col, mazeCols);
function neighbours(cell: number) {
  const col = cell % mazeCols, row = Math.floor(cell / mazeCols);
  return [cellAt(col + 1, row), cellAt(col - 1, row), cellAt(col, row + 1), cellAt(col, row - 1)];
}

/** Spanning-tree passages on a torus, so the tile repeats without seams. Mostly
 * follows the newest cell for long corridors, sometimes branches from older ones. */
export function growMaze(origin: number, random: Random): Edge[] {
  const total = mazeCols * mazeRows, visited = new Set([origin]), active = [origin], edges: Edge[] = [];
  while (active.length) {
    const index = random() < .7 ? active.length - 1 : Math.floor(random() * active.length);
    const cell = active[index];
    const open = neighbours(cell).filter(next => !visited.has(next));
    if (!open.length) { active.splice(index, 1); continue; }
    const next = open[Math.floor(random() * open.length)];
    visited.add(next); active.push(next); edges.push({ a: cell, b: next });
    if (visited.size === total) break;
  }
  return edges;
}

export interface Keyed { edge: Edge; key: number }

/** Edges keyed by how far right of the wave's starting column they sit. Middle
 * rows lead slightly, giving the front a curved crest, and a little jitter keeps
 * it ragged. Keys run from about -crest to the tile width. */
export const crest = 1.6, jitter = .9;
export function rippleKeys(edges: Edge[], startCol: number, random: Random): Keyed[] {
  const key = ({ a, b }: Edge) => {
    const row = Math.min(Math.floor(a / mazeCols), Math.floor(b / mazeCols));
    // A horizontal edge belongs to its left cell, including across the wrap.
    const left = Math.floor(a / mazeCols) === Math.floor(b / mazeCols) && wrap(a - b, mazeCols) === 1 ? b : a;
    const dx = wrap(left % mazeCols - startCol, mazeCols);
    return dx - Math.sin((row + .5) / mazeRows * Math.PI) * crest + random() * jitter;
  };
  return edges.map(edge => ({ edge, key: key(edge) })).sort((x, y) => x.key - y.key);
}

/** Fraction of the tile covered by maze; the rest is the travelling gap. */
export const mazeFill = 2 / 3;

/** One lap of the sweep: a fresh maze whose passages are due to appear at
 * sweep positions from `lapStart` across the tile's width, left to right. */
export function scheduleLap(lapStart: number, random: Random) {
  return rippleKeys(growMaze(Math.floor(random() * mazeCols * mazeRows), random), 0, random)
    .map(({ edge, key }) => ({ edge, due: lapStart + key }));
}

/** Square-capped strokes between cell centres; wrapping edges are split in two. */
function segment({ a, b }: Edge) {
  const ax = a % mazeCols, ay = Math.floor(a / mazeCols), bx = b % mazeCols, by = Math.floor(b / mazeCols);
  const x = (col: number) => (col + .5) * mazeCell, y = (row: number) => (row + .5) * mazeCell;
  if (ay === by) {
    const [left, right] = wrap(bx - ax, mazeCols) === 1 ? [ax, bx] : [bx, ax];
    return right === 0 && left === mazeCols - 1
      ? `M${x(left)} ${y(ay)}H${mazeCols * mazeCell}M0 ${y(ay)}H${x(0)}`
      : `M${x(left)} ${y(ay)}H${x(right)}`;
  }
  const [top, bottom] = wrap(by - ay, mazeRows) === 1 ? [ay, by] : [by, ay];
  return bottom === 0 && top === mazeRows - 1
    ? `M${x(ax)} ${y(top)}V${mazeRows * mazeCell}M${x(ax)} 0V${y(0)}`
    : `M${x(ax)} ${y(top)}V${y(bottom)}`;
}

/** Path data of the visible passages, grouped into a few opacity bands. */
export function mazeBands(visible: Visible[], now: number): [alpha: number, d: string][] {
  const bands = new Map<number, string[]>();
  for (const item of visible) {
    const age = now - item.born;
    let alpha = age < fadeMs ? age / fadeMs : Math.max(settled, 1 - (age - fadeMs) / settleMs * (1 - settled));
    if (item.dying !== null) alpha = Math.min(alpha, 1 - (now - item.dying) / fadeMs);
    const band = Math.round(alpha * 8) / 8;
    if (band <= 0) continue;
    let parts = bands.get(band);
    if (!parts) bands.set(band, parts = []);
    parts.push(item.path ?? segment(item.edge));
  }
  return [...bands].map(([alpha, parts]) => [alpha, parts.join('')]);
}

/** Render visible passages as an SVG tile. */
export function mazeSvg(visible: Visible[], now: number): string {
  const paths = mazeBands(visible, now).map(([alpha, d]) => `<path stroke-opacity='${alpha}' d='${d}'/>`).join('');
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${mazeCols * mazeCell}' height='${mazeRows * mazeCell}'><g fill='none' stroke='#000' stroke-width='3' stroke-linecap='square'>${paths}</g></svg>`;
}

/** Drive the shared maze, writing each frame into one stylesheet rule. */
export function installMazeCues(root: Document = document) {
  const style = root.createElement('style');
  style.dataset.mazeCue = '';
  root.head.append(style);
  const random = Math.random;
  // A small bitmap tile costs the browser far less each frame than a new SVG
  // document does. Every stroke edge lies on a 3px lattice, so the tile holds
  // one pixel per 3px square and CSS scales it up with hard edges.
  const stroke = 3, canvas = root.createElement('canvas');
  const context = typeof Path2D === 'undefined' ? null : canvas.getContext?.('2d');
  if (context) {
    canvas.width = mazeCols * mazeCell / stroke; canvas.height = mazeRows * mazeCell / stroke;
    context.scale(1 / stroke, 1 / stroke); context.lineWidth = stroke; context.lineCap = 'square';
  }
  let visible: (Visible & {removeAt: number})[] = [], last = '', tileKey = '', tileUrl = '';
  const tile = (now: number) => {
    if (!context) return `data:image/svg+xml,${encodeURIComponent(mazeSvg(visible, now))}`;
    const bands = mazeBands(visible, now), key = JSON.stringify(bands);
    if (key === tileKey) return tileUrl;
    context.clearRect(0, 0, mazeCols * mazeCell, mazeRows * mazeCell);
    for (const [alpha, d] of bands) { context.globalAlpha = alpha; context.stroke(new Path2D(d)); }
    tileKey = key;
    return tileUrl = canvas.toDataURL();
  };
  const paint = (now: number) => {
    const url = `url("${tile(now)}")`;
    if (url === last) return;
    last = url;
    style.textContent = `button.progress-cue:not(:disabled)::before,button.shimmer-action:not(:disabled)::before,.phase-progress-cue::before{-webkit-mask-image:${url};mask-image:${url}}`;
  };
  // The maze animates even when the system asks for reduced motion, by request.
  // Passages appear when the sweep reaches them and dissolve once it is
  // `mazeFill` of a tile further on, so there is always an empty band ahead.
  const speed = .7, fill = mazeCols * mazeFill;
  let position = -crest, nextLap = 0;
  let pending: { edge: Edge; due: number }[] = [];
  const timer = setInterval(() => {
    if (root.hidden || !root.querySelector('.progress-cue,.shimmer-action,.phase-progress-cue')) return;
    const now = performance.now();
    position += speed;
    if (position + crest + 1 >= nextLap) { pending = [...pending, ...scheduleLap(nextLap, random)].sort((x, y) => x.due - y.due); nextLap += mazeCols; }
    while (pending.length && pending[0].due <= position) {
      const { edge, due } = pending.shift();
      visible.push({ edge, path: segment(edge), removeAt: due + fill, born: now, dying: null });
    }
    for (const item of visible) if (item.dying === null && item.removeAt <= position) item.dying = now;
    visible = visible.filter(item => item.dying === null || now - item.dying < fadeMs);
    paint(now);
  }, 60);
  return () => { clearInterval(timer); style.remove(); };
}
