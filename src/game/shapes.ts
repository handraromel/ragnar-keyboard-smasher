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
