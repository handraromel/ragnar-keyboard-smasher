import { circle, dot, ellipse, face, INK, OUTLINE, shape, svg } from '../art';

/** Mountain Farm art (original). Order = `farmTheme.characters`, then the peek-a-boo frame. */
export const farmSprites: Readonly<Record<string, string>> = {
  cow: svg(
    `<path d="M30 22 L24 10 M70 22 L76 10" fill="none" ${OUTLINE}/>` +
      ellipse(20, 34, 9, 6, '#ffffff', -20) +
      ellipse(80, 34, 9, 6, '#ffffff', 20) +
      ellipse(50, 48, 34, 32, '#ffffff') +
      `<path d="M30 28 Q44 20 40 38 Q34 46 24 40Z" fill="{{b}}"/>` +
      `<path d="M72 54 Q86 50 82 66 Q74 72 66 64Z" fill="{{b}}"/>` +
      ellipse(50, 68, 20, 14, '#ffb3c1') +
      dot(43, 68, 2.8, INK) +
      dot(57, 68, 2.8, INK) +
      dot(39, 46, 3.4, INK) +
      dot(61, 46, 3.4, INK),
  ),
  sheep: svg(
    ellipse(20, 84, 4, 8, INK) +
      ellipse(80, 84, 4, 8, INK) +
      circle(26, 44, 16, '#ffffff') +
      circle(74, 44, 16, '#ffffff') +
      circle(36, 28, 16, '#ffffff') +
      circle(64, 28, 16, '#ffffff') +
      circle(50, 62, 22, '#ffffff') +
      ellipse(50, 52, 20, 22, '{{b}}') +
      dot(42, 48, 3.2, INK) +
      dot(58, 48, 3.2, INK) +
      `<path d="M44 60 Q50 66 56 60" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`,
  ),
  chicken: svg(
    shape('M50 6 Q54 0 58 8 Q62 0 66 10 Q60 16 52 14Z', '#ff3b4a') +
      shape('M92 60 L74 54 L74 66Z', '#ff9f1c') +
      ellipse(48, 56, 32, 30, '#ffffff') +
      shape('M26 54 Q34 78 56 72 Q54 56 40 48Z', '{{b}}') +
      shape('M40 78 L38 92 M56 80 L58 92', '#ff9f1c') +
      circle(66, 44, 4.4, '#ffffff') +
      dot(67, 44, 2.4, INK) +
      shape('M70 66 Q74 76 68 78Z', '#ff3b4a'),
  ),
  pig: svg(
    shape('M20 30 L34 14 L46 30Z', '{{b}}') +
      shape('M80 30 L66 14 L54 30Z', '{{b}}') +
      ellipse(50, 54, 38, 34, '#ffb3c1') +
      ellipse(50, 62, 18, 13, '{{a}}') +
      dot(43, 62, 3, INK) +
      dot(57, 62, 3, INK) +
      dot(36, 44, 3.6, INK) +
      dot(64, 44, 3.6, INK) +
      dot(26, 58, 5, '#ff8fa3', 0.6) +
      dot(74, 58, 5, '#ff8fa3', 0.6),
  ),
  tractor: svg(
    `<path d="M70 12 L70 36" fill="none" ${OUTLINE}/>` +
      shape('M10 62 L10 42 Q10 36 16 36 L52 36 L52 62Z', '{{b}}') +
      shape('M52 62 L52 28 Q52 22 58 22 L78 22 Q84 22 84 28 L84 62Z', '{{a}}') +
      `<rect x="58" y="28" width="20" height="16" rx="3" fill="#bdeeff" ${OUTLINE}/>` +
      circle(66, 70, 20, INK) +
      circle(66, 70, 9, '#ffd23f') +
      circle(24, 76, 12, INK) +
      circle(24, 76, 5, '#ffd23f') +
      face(32, 50, 0.6),
  ),
  sunflower: svg(
    Array.from(
      { length: 12 },
      (_, i) =>
        `<ellipse cx="50" cy="19" rx="8" ry="15" transform="rotate(${i * 30} 50 50)" fill="#ffd23f" ${OUTLINE}/>`,
    ).join('') +
      circle(50, 50, 22, '{{b}}') +
      circle(50, 50, 17, '#8a5a2b') +
      face(50, 48, 0.9),
  ),
  apple: svg(
    `<path d="M50 24 Q52 12 60 8" fill="none" ${OUTLINE}/>` +
      shape('M56 14 Q70 4 80 14 Q68 24 56 14Z', '#5cb85c') +
      shape(
        'M50 26 Q28 14 14 36 Q6 62 24 82 Q38 94 50 86 Q62 94 76 82 Q94 62 86 36 Q72 14 50 26Z',
        '{{b}}',
      ) +
      dot(28, 40, 6, '#fff', 0.45) +
      face(50, 58, 1),
  ),
  duck: svg(
    shape('M86 36 Q98 40 94 48 Q88 46 80 44Z', '#ff9f1c') +
      ellipse(44, 66, 34, 24, '#ffd23f') +
      circle(68, 36, 18, '#ffd23f') +
      shape('M16 64 Q26 52 40 62 Q36 76 18 74Z', '{{b}}') +
      circle(72, 32, 3.6, '#ffffff') +
      dot(73, 32, 2, INK),
  ),
  // Peek-a-boo frame: sunflower petals around the photo. The photo sits in the middle.
  frame: svg(
    Array.from(
      { length: 14 },
      (_, i) =>
        `<ellipse cx="50" cy="14" rx="9" ry="13" transform="rotate(${(i * 360) / 14} 50 50)" fill="#ffd23f" ${OUTLINE}/>`,
    ).join('') + `<circle cx="50" cy="50" r="33" fill="none" stroke="#8a5a2b" stroke-width="7"/>`,
  ),
};
