/**
 * Path2D cache for the Standard shapes (§6.6), built once at unit size (radius 1) and drawn with
 * a transform, so drawing costs the same at any size. `Path2D` does not exist in Node, so the
 * cache is built lazily on first use in the browser.
 */
const TAU = Math.PI * 2;

function polygon(sides: number, rotation: number): Path2D {
  const p = new Path2D();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i / sides) * TAU;
    if (i === 0) p.moveTo(Math.cos(a), Math.sin(a));
    else p.lineTo(Math.cos(a), Math.sin(a));
  }
  p.closePath();
  return p;
}

function star(): Path2D {
  const p = new Path2D();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 1 : 0.45;
    const a = -Math.PI / 2 + (i / 10) * TAU;
    if (i === 0) p.moveTo(r * Math.cos(a), r * Math.sin(a));
    else p.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  p.closePath();
  return p;
}

function heart(): Path2D {
  const p = new Path2D();
  p.moveTo(0, 0.9);
  p.bezierCurveTo(-1.3, 0.1, -1, -0.9, -0.5, -0.9);
  p.bezierCurveTo(-0.2, -0.9, 0, -0.65, 0, -0.45);
  p.bezierCurveTo(0, -0.65, 0.2, -0.9, 0.5, -0.9);
  p.bezierCurveTo(1, -0.9, 1.3, 0.1, 0, 0.9);
  p.closePath();
  return p;
}

function square(): Path2D {
  const p = new Path2D();
  const s = 0.8;
  const r = 0.22;
  p.moveTo(-s + r, -s);
  p.arcTo(s, -s, s, s, r);
  p.arcTo(s, s, -s, s, r);
  p.arcTo(-s, s, -s, -s, r);
  p.arcTo(-s, -s, s, -s, r);
  p.closePath();
  return p;
}

function cloud(): Path2D {
  const p = new Path2D();
  p.arc(-0.45, 0.15, 0.45, 0, TAU);
  p.moveTo(0.1, 0.15);
  p.arc(0, -0.1, 0.5, 0, TAU);
  p.moveTo(0.85, 0.2);
  p.arc(0.45, 0.2, 0.4, 0, TAU);
  p.rect(-0.45, 0.15, 0.9, 0.45);
  return p;
}

function circle(): Path2D {
  const p = new Path2D();
  p.arc(0, 0, 0.9, 0, TAU);
  return p;
}

let cache: ReadonlyMap<string, Path2D> | null = null;

export function shapePaths(): ReadonlyMap<string, Path2D> {
  cache ??= new Map<string, Path2D>([
    ['circle', circle()],
    ['star', star()],
    ['heart', heart()],
    ['triangle', polygon(3, -Math.PI / 2)],
    ['square', square()],
    ['hexagon', polygon(6, 0)],
    ['cloud', cloud()],
  ]);
  return cache;
}

/** Where each shape's face sits (unit space) and how big it is. */
const FACES: Readonly<Record<string, readonly [y: number, scale: number]>> = {
  circle: [-0.02, 1],
  star: [0.04, 0.72],
  heart: [-0.22, 0.95],
  triangle: [0.1, 0.7],
  square: [-0.02, 1],
  hexagon: [-0.02, 1],
  cloud: [0.02, 0.8],
};

interface Face {
  readonly cheeks: Path2D;
  readonly eyes: Path2D;
  readonly glints: Path2D;
  readonly smile: Path2D;
}

const faces = new Map<string, Face>();

function buildFace(y: number, s: number): Face {
  const cheeks = new Path2D();
  const eyes = new Path2D();
  const glints = new Path2D();
  for (const side of [-1, 1]) {
    const ex = side * 0.23 * s;
    cheeks.moveTo(side * 0.38 * s + 0.12 * s, y + 0.19 * s);
    cheeks.ellipse(side * 0.38 * s, y + 0.19 * s, 0.12 * s, 0.08 * s, 0, 0, TAU);
    eyes.moveTo(ex + 0.095 * s, y);
    eyes.ellipse(ex, y, 0.095 * s, 0.12 * s, 0, 0, TAU);
    glints.moveTo(ex + 0.075 * s, y - 0.045 * s);
    glints.arc(ex + 0.035 * s, y - 0.045 * s, 0.04 * s, 0, TAU);
  }
  const smile = new Path2D();
  smile.moveTo(-0.14 * s, y + 0.17 * s);
  smile.quadraticCurveTo(0, y + 0.34 * s, 0.14 * s, y + 0.17 * s);
  return { cheeks, eyes, glints, smile };
}

/** One light-from-above shade per context; unit space, so it fits every shape at every size. */
const shades = new WeakMap<object, CanvasGradient>();

function shade(ctx: CanvasRenderingContext2D): CanvasGradient {
  let g = shades.get(ctx);
  if (g === undefined) {
    g = ctx.createRadialGradient(-0.35, -0.45, 0, -0.1, -0.1, 1.35);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(40,10,70,0.28)');
    shades.set(ctx, g);
  }
  return g;
}

/**
 * Turns a filled unit shape into a friendly toy: a soft 3D shade, a shine and a face. Call with
 * the shape's transform still set. Changes `fillStyle`, `strokeStyle`, `lineWidth` and `lineCap`.
 */
export function decorateShape(ctx: CanvasRenderingContext2D, id: string, path: Path2D): void {
  const at = FACES[id];
  if (at === undefined) return;
  let f = faces.get(id);
  if (f === undefined) {
    f = buildFace(at[0], at[1]);
    faces.set(id, f);
  }
  ctx.fillStyle = shade(ctx);
  ctx.fill(path);
  ctx.fillStyle = 'rgba(255,70,120,0.4)';
  ctx.fill(f.cheeks);
  ctx.fillStyle = '#2b2140';
  ctx.fill(f.eyes);
  ctx.fillStyle = '#ffffff';
  ctx.fill(f.glints);
  ctx.strokeStyle = '#2b2140';
  ctx.lineWidth = 0.065 * at[1];
  ctx.lineCap = 'round';
  ctx.stroke(f.smile);
}
