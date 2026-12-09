import { circle, dot, ellipse, face, INK, OUTLINE, shape, starPath, svg } from '../art';

/** Galaxy art (original). Order = `galaxyTheme.characters`, then the peek-a-boo frame. */
export const galaxySprites: Readonly<Record<string, string>> = {
  planet: svg(
    circle(50, 50, 36, '{{b}}') +
      `<path d="M16.5 40 Q50 52 83.5 40 L82 47 Q50 59 18 47Z" fill="{{a}}" opacity=".55"/>` +
      dot(34, 72, 4, '#fff', 0.5) +
      face(50, 56, 1.1),
  ),
  ringed: svg(
    circle(50, 50, 26, '{{b}}') +
      `<ellipse cx="50" cy="58" rx="45" ry="12" transform="rotate(-18 50 58)" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>` +
      `<ellipse cx="50" cy="58" rx="45" ry="12" transform="rotate(-18 50 58)" fill="none" stroke="{{a}}" stroke-width="6" stroke-linecap="round"/>` +
      face(50, 40, 0.95),
  ),
  star: svg(shape(starPath(50, 52, 44, 20), '#ffd166') + face(50, 53, 0.95)),
  moon: svg(
    circle(50, 50, 38, '#ffe9a8') +
      dot(30, 36, 6, '#f3d27a') +
      dot(72, 62, 7, '#f3d27a') +
      dot(40, 74, 4.5, '#f3d27a') +
      face(52, 48, 1.05),
  ),
  rocket: svg(
    shape('M36 58 L20 80 L38 74Z', '{{a}}') +
      shape('M64 58 L80 80 L62 74Z', '{{a}}') +
      shape('M42 74 Q50 98 58 74Z', '#ff9f1c') +
      shape('M50 5 C70 22 72 54 65 74 L35 74 C28 54 30 22 50 5Z', '#ffffff') +
      shape('M50 5 C58 13 63 22 64 31 L36 31 C37 22 42 13 50 5Z', '{{b}}') +
      circle(50, 50, 9, '#9be7ff') +
      dot(47, 47, 2.6, '#fff'),
  ),
  comet: svg(
    shape('M60 40 Q28 48 6 94 Q46 80 76 50Z', '{{b}}', 'opacity=".85"') +
      circle(70, 32, 20, '#fff3b0') +
      face(70, 32, 0.8),
  ),
  alien: svg(
    `<path d="M36 30 L28 10 M64 30 L72 10" fill="none" ${OUTLINE}/>` +
      circle(28, 9, 4.5, '{{a}}') +
      circle(72, 9, 4.5, '{{a}}') +
      ellipse(50, 56, 36, 32, '{{b}}') +
      ellipse(36, 52, 9, 12, '#ffffff', -12) +
      ellipse(64, 52, 9, 12, '#ffffff', 12) +
      dot(37, 55, 5, INK) +
      dot(63, 55, 5, INK) +
      `<path d="M40 72 Q50 80 60 72" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  ),
  // Peek-a-boo frame: an astronaut-helmet ring with a visor glint. The photo sits in the middle.
  frame: svg(
    `<circle cx="50" cy="50" r="39" fill="none" stroke="${INK}" stroke-width="18"/>` +
      `<circle cx="50" cy="50" r="39" fill="none" stroke="#dfe6ff" stroke-width="11"/>` +
      `<path d="M24 32 A32 32 0 0 1 48 20" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/>` +
      circle(86, 24, 5, '#ff5f6d') +
      circle(14, 76, 4, '#3ddbc9'),
  ),
};
