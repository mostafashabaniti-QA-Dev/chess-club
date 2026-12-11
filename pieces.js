/*
 * pieces.js - the piece artwork.
 *
 * Every piece is an inline SVG drawn on a 45x45 grid, so it scales cleanly at
 * any board size and needs no image files or icon font. Shapes are filled by
 * CSS: `.piece.w` and `.piece.b` pick the fill and the outline colour.
 */

const BASE = '<rect class="p-body" x="10.5" y="35" width="24" height="4.8" rx="1.5"/>';

const PAWN = `
  <circle class="p-body" cx="22.5" cy="13.2" r="5.2"/>
  <path class="p-body" d="M17.7 18.4h9.6l-1.8 5.4h-6z"/>
  <path class="p-body" d="M15.2 35c0-5.6 2.7-7.7 4.7-11.2h5.2c2 3.5 4.7 5.6 4.7 11.2z"/>
  ${BASE}
`;

const ROOK = `
  <path class="p-body" d="M11.4 12.2h4.3v3.7h4v-3.7h5.6v3.7h4v-3.7h4.3v9.5H11.4z"/>
  <path class="p-body" d="M14.6 21.7h15.8l-1.6 13.3H16.2z"/>
  <path class="p-line" d="M16.6 26.2h11.8"/>
  ${BASE}
`;

const KNIGHT = `
  <path class="p-body" d="M13.5 39.8 14.5 33.6c-.1-3.4 1.3-6.2 3.1-8.2l-4.2-3-1-2.4 4.8-3.6 1.4-4.8 3.4 3.8c4.4 1 7.6 4.4 8 8.6.4 4-1.2 7.2-1.4 9.8-.1 2.4.2 4.4.6 6z"/>
  <path class="p-line" d="M22.6 17.2c3 1.2 5 3.6 5.6 6.8"/>
  <circle class="p-eye" cx="21.2" cy="19.4" r="0.95"/>
  ${BASE}
`;

const BISHOP = `
  <circle class="p-body" cx="22.5" cy="11" r="2.7"/>
  <path class="p-body" d="M22.5 14.4c4.7 4.1 7.8 8.1 7.8 11.6 0 2.9-2.3 4.7-5.3 4.7h-5c-3 0-5.3-1.8-5.3-4.7 0-3.5 3.1-7.5 7.8-11.6z"/>
  <path class="p-line" d="M22.5 19.6v7.8"/>
  <path class="p-body" d="M16.6 30.7h11.8l1.5 4.3H15.1z"/>
  ${BASE}
`;

const QUEEN = `
  <path class="p-body" d="M12.2 28 14 17.2l4.5 4.7 4-9.2 4 9.2 4.5-4.7 1.8 10.8z"/>
  <circle class="p-body" cx="14" cy="15.8" r="2"/>
  <circle class="p-body" cx="22.5" cy="11.2" r="2"/>
  <circle class="p-body" cx="31" cy="15.8" r="2"/>
  <circle class="p-body" cx="18.5" cy="20.2" r="1.5"/>
  <circle class="p-body" cx="26.5" cy="20.2" r="1.5"/>
  <path class="p-body" d="M12.8 28h19.4l-1.9 6.4H14.7z"/>
  ${BASE}
`;

const KING = `
  <path class="p-body" d="M20.8 6.2h3.4v3.4h3.4v3.4h-3.4v3.4h-3.4V13H17.4V9.6h3.4z"/>
  <path class="p-body" d="M12.8 27.6 14.5 17.6l4.3 4.5 3.7-6.3 3.7 6.3 4.3-4.5 1.7 10z"/>
  <path class="p-body" d="M12.8 27.6h19.4l-1.9 6.8H14.7z"/>
  <path class="p-line" d="M13.2 31.1h18.6"/>
  ${BASE}
`;

export const PIECE_SVG = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };

export const PIECE_NAME = {
  p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king',
};

/** Markup for one piece, coloured 'w' or 'b'. */
export function pieceMarkup(type, color) {
  return `<span class="piece ${color}"><svg viewBox="3.5 3.5 40 40" aria-hidden="true" focusable="false">${PIECE_SVG[type]}</svg></span>`;
}
