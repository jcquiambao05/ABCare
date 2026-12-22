/** The clinic logo, redrawn from its paper form. `stroke` is a line width; shapes without it are filled. */
export const LOGO_VIEW_BOX = '0 0 100 102';

export const LOGO_SHAPES: { d: string; stroke?: number }[] = [
  // Open hexagon with an inner line
  { d: 'M94 27 51 5 6 28v48l45 22 43-22', stroke: 6 },
  { d: 'M90 32 51 12.500 12.500 32v40L51 90.500 90 71', stroke: 1.8 },
  // Stethoscope
  { d: 'M43 25c-9 0-10 11-2 17M54 25c9 0 10 11 2 17', stroke: 3 },
  { d: 'M40.500 42c3 4 13 4 16 0M48.500 45v7', stroke: 5 },
  { d: 'M48.500 54c-1 5 2 6 6 5M63 41c0-3 2-4 4-4', stroke: 2 },
  { d: 'M75.500 37a4 4 0 1 1-8 0a4 4 0 1 1 8 0z', stroke: 3 },
  // Heart cut out of a disc
  { d: 'M80 56a12 12 0 1 1-24 0a12 12 0 1 1 24 0zM68 63.500c13-8 6-17 0-10.500-6-6.500-13 2.500 0 10.500z' },
  // Cross cut out of a disc, with a ring
  { d: 'M46.500 68a9.500 9.500 0 1 1-19 0a9.500 9.500 0 1 1 19 0zM35 62v4h-4v4h4v4h4v-4h4v-4h-4v-4z' },
  { d: 'M49.500 68a12.500 12.500 0 1 1-25 0a12.500 12.500 0 1 1 25 0z', stroke: 1.8 },
];

/** For pages built as text: the print pages and the pages the server sends */
export const logoSvg = (className: string): string =>
  `<svg class="${className}" viewBox="${LOGO_VIEW_BOX}" aria-hidden="true">${LOGO_SHAPES.map(({ d, stroke }) => stroke
    ? `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${stroke}"/>`
    : `<path d="${d}" fill="currentColor" fill-rule="evenodd"/>`).join('')}</svg>`;
