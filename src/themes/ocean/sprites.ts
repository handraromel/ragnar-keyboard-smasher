import { circle, dot, ellipse, face, INK, OUTLINE, shape, starPath, svg } from '../art';

/** Ocean & Beach art (original). Order = `oceanTheme.characters`, then the peek-a-boo frame. */
export const oceanSprites: Readonly<Record<string, string>> = {
  fish: svg(
    shape('M70 50 L94 32 Q90 50 94 68Z', '{{a}}') +
      ellipse(46, 50, 33, 23, '{{b}}') +
      shape('M38 28 Q48 14 58 28Z', '{{a}}') +
      `<path d="M62 38 Q68 50 62 62" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" opacity=".5"/>` +
      circle(30, 45, 5.5, '#ffffff') +
      dot(29, 45, 2.8, INK) +
      `<path d="M22 58 Q30 64 38 58" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  ),
  crab: svg(
    `<path d="M26 68 L12 80 M36 74 L26 90 M74 68 L88 80 M64 74 L74 90" fill="none" ${OUTLINE}/>` +
      `<path d="M34 46 L26 28 M66 46 L74 28" fill="none" ${OUTLINE}/>` +
      circle(16, 30, 11, '{{a}}') +
      circle(84, 30, 11, '{{a}}') +
      ellipse(50, 62, 32, 22, '{{b}}') +
      circle(36, 44, 6, '#ffffff') +
      circle(64, 44, 6, '#ffffff') +
      dot(37, 45, 3, INK) +
      dot(63, 45, 3, INK) +
      `<path d="M40 66 Q50 76 60 66" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  ),
  starfish: svg(
    shape(starPath(50, 52, 46, 22), '{{b}}') +
      dot(50, 20, 2.6, '{{a}}') +
      dot(24, 44, 2.6, '{{a}}') +
      dot(76, 44, 2.6, '{{a}}') +
      dot(34, 76, 2.6, '{{a}}') +
      dot(66, 76, 2.6, '{{a}}') +
      face(50, 53, 0.9),
  ),
  shell: svg(
    shape('M50 88 L12 40 Q50 -4 88 40Z', '#ffd9b3') +
      `<path d="M50 88 L30 22 M50 88 L50 14 M50 88 L70 22 M50 88 L18 34 M50 88 L82 34" fill="none" stroke="{{b}}" stroke-width="3.5" stroke-linecap="round"/>` +
      shape('M30 88 Q50 98 70 88 L64 80 L36 80Z', '{{a}}') +
      face(50, 60, 0.7),
  ),
  jellyfish: svg(
    `<path d="M30 56 Q24 70 32 82 M42 58 Q38 74 44 90 M58 58 Q62 74 56 90 M70 56 Q76 70 68 82" fill="none" stroke="{{a}}" stroke-width="5" stroke-linecap="round"/>` +
      shape('M14 54 A36 38 0 0 1 86 54 Q50 64 14 54Z', '{{b}}') +
      dot(34, 30, 5, '#fff', 0.55) +
      face(50, 44, 1),
  ),
  whale: svg(
    shape('M80 52 Q92 34 96 24 Q98 40 94 54 Q98 64 98 74 Q90 66 80 62Z', '{{a}}') +
      shape('M6 58 Q8 28 46 28 Q82 28 84 56 Q76 80 38 78 Q10 78 6 58Z', '{{b}}') +
      `<path d="M12 62 Q40 80 80 60 Q70 76 40 78 Q18 76 12 62Z" fill="#ffffff" opacity=".85"/>` +
      `<path d="M40 28 Q38 16 30 12 M40 28 Q44 16 52 12" fill="none" stroke="#9be7ff" stroke-width="4" stroke-linecap="round"/>` +
      circle(28, 50, 4.5, '#ffffff') +
      dot(27, 50, 2.4, INK) +
      `<path d="M16 60 Q26 68 36 60" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  ),
  ball: svg(
    circle(50, 50, 38, '#ffffff') +
      `<path d="M50 50 L50 12 A38 38 0 0 1 83 31Z" fill="{{b}}"/>` +
      `<path d="M50 50 L83 69 A38 38 0 0 1 50 88Z" fill="{{a}}"/>` +
      `<path d="M50 50 L17 69 A38 38 0 0 1 17 31Z" fill="#ffd23f"/>` +
      `<circle cx="50" cy="50" r="38" fill="none" ${OUTLINE}/>` +
      circle(50, 50, 6, '#ffffff') +
      dot(36, 26, 5, '#fff', 0.7),
  ),
  turtle: svg(
    shape('M12 66 L1 69 L13 73Z', '#7cc674') +
      ellipse(22, 76, 8, 6, '#7cc674') +
      ellipse(58, 76, 8, 6, '#7cc674') +
      circle(82, 57, 12, '#7cc674') +
      shape('M10 70 A36 34 0 0 1 74 70Z', '{{b}}') +
      `<path d="M26 70 L30 52 L42 46 L56 54 L56 70 M30 52 L20 64 M42 46 L42 70" fill="none" stroke="{{a}}" stroke-width="3.5" stroke-linejoin="round"/>` +
      circle(86, 53, 3.4, '#ffffff') +
      dot(87, 53, 1.8, INK) +
      `<path d="M78 63 Q84 68 90 62" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`,
  ),
  // Peek-a-boo frame: a big shiny bubble ring. The photo sits in the middle.
  frame: svg(
    `<circle cx="50" cy="50" r="39" fill="none" stroke="${INK}" stroke-width="18"/>` +
      `<circle cx="50" cy="50" r="39" fill="none" stroke="#bdeeff" stroke-width="11"/>` +
      `<path d="M22 34 A32 32 0 0 1 44 20" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>` +
      `<path d="M78 68 A32 32 0 0 1 64 80" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".8"/>` +
      circle(88, 22, 4.5, '#e6fbff') +
      circle(12, 80, 3.5, '#e6fbff'),
  ),
};
