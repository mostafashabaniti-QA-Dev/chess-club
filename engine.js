/*
 * engine.js - a small chess engine for the club board.
 *
 * Plain negamax with alpha-beta pruning, material plus piece-square tables,
 * a mobility term, pawn-structure terms, and a quiescence search over captures
 * and promotions. Positions are kept on a 0x88 board and moves are encoded in
 * an integer, so a search of a few hundred thousand nodes stays quick.
 *
 * The engine only needs a FEN and returns a move. chess.js stays in charge of
 * the rules of the actual game; this file is only the opponent.
 */

export const WHITE = 1;
export const BLACK = -1;

export const EMPTY = 0;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

const KNIGHT_DIRS = [-33, -31, -18, -14, 14, 18, 31, 33];
const BISHOP_DIRS = [-17, -15, 15, 17];
const ROOK_DIRS = [-16, -1, 1, 16];
const KING_DIRS = [-17, -16, -15, -1, 1, 15, 16, 17];

const PIECE_VALUE = [0, 100, 320, 330, 500, 900, 0];
const MOBILITY_WEIGHT = [0, 0, 4, 4, 2, 1, 0];

const CASTLE_WK = 1;
const CASTLE_WQ = 2;
const CASTLE_BK = 4;
const CASTLE_BQ = 8;

const MATE_SCORE = 100000;
const INF = 1000000;
const MAX_PLY = 64;

/* Piece-square tables, written from White's side with the first row on rank 8. */
const T_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 25, 25, 10,  5,  5,
   0,  0,  0, 20, 20,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const T_KNIGHT = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 10, 15, 15, 10,  0,-30,
 -30,  5, 15, 20, 20, 15,  5,-30,
 -30,  0, 15, 20, 20, 15,  0,-30,
 -30,  5, 10, 15, 15, 10,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const T_BISHOP = [
 -20,-10,-10,-10,-10,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5, 10, 10,  5,  0,-10,
 -10,  5,  5, 10, 10,  5,  5,-10,
 -10,  0, 10, 10, 10, 10,  0,-10,
 -10, 10, 10, 10, 10, 10, 10,-10,
 -10,  5,  0,  0,  0,  0,  5,-10,
 -20,-10,-10,-10,-10,-10,-10,-20,
];

const T_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  5,  5,  0,  0,  0,
];

const T_QUEEN = [
 -20,-10,-10, -5, -5,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
   0,  0,  5,  5,  5,  5,  0, -5,
 -10,  5,  5,  5,  5,  5,  0,-10,
 -10,  0,  5,  0,  0,  0,  0,-10,
 -20,-10,-10, -5, -5,-10,-10,-20,
];

const T_KING_MID = [
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -20,-30,-30,-40,-40,-30,-30,-20,
 -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 30, 10,  0,  0, 10, 30, 20,
];

const T_KING_END = [
 -50,-40,-30,-20,-20,-30,-40,-50,
 -30,-20,-10,  0,  0,-10,-20,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-30,  0,  0,  0,  0,-30,-30,
 -50,-30,-30,-30,-30,-30,-30,-50,
];

/* Turn a rank-8-first table into 0x88 indexed tables for each side. */
function buildTables(rows) {
  const white = new Int16Array(128);
  const black = new Int16Array(128);
  for (let row = 0; row < 8; row++) {
    for (let file = 0; file < 8; file++) {
      const value = rows[row * 8 + file];
      const rank = 7 - row;              // 0 = rank 1
      white[rank * 16 + file] = value;
      black[(7 - rank) * 16 + file] = value;
    }
  }
  return { white, black };
}

const PST = [];
PST[PAWN] = buildTables(T_PAWN);
PST[KNIGHT] = buildTables(T_KNIGHT);
PST[BISHOP] = buildTables(T_BISHOP);
PST[ROOK] = buildTables(T_ROOK);
PST[QUEEN] = buildTables(T_QUEEN);
PST[KING] = buildTables(T_KING_MID);
const KING_END_TABLES = buildTables(T_KING_END);

/* ------------------------------------------------------------------ squares */

export function squareToAlgebraic(square) {
  return 'abcdefgh'[square & 7] + String((square >> 4) + 1);
}

export function algebraicToSquare(name) {
  return (name.charCodeAt(1) - 49) * 16 + (name.charCodeAt(0) - 97);
}

/* -------------------------------------------------------------------- moves */

function encodeMove(from, to, promotion) {
  return from | (to << 7) | ((promotion || 0) << 14);
}

const PROMOTION_LETTER = { 2: 'n', 3: 'b', 4: 'r', 5: 'q' };

export function decodeMove(move) {
  const from = move & 127;
  const to = (move >> 7) & 127;
  const promotion = (move >> 14) & 7;
  const result = { from: squareToAlgebraic(from), to: squareToAlgebraic(to) };
  if (promotion) result.promotion = PROMOTION_LETTER[promotion];
  return result;
}

/* ----------------------------------------------------------------- position */

export class Position {
  constructor() {
    this.board = new Int8Array(128);
    this.turn = WHITE;
    this.castling = 0;
    this.ep = -1;
    this.halfmove = 0;
    this.fullmove = 1;
    this.wKing = -1;
    this.bKing = -1;
    this.stack = [];
  }

  static fromFEN(fen) {
    const parts = String(fen).trim().split(/\s+/);
    const pos = new Position();
    const board = pos.board;
    let rank = 7;
    let file = 0;
    for (const ch of parts[0]) {
      if (ch === '/') {
        rank--;
        file = 0;
      } else if (ch >= '1' && ch <= '8') {
        file += Number(ch);
      } else {
        const lower = ch.toLowerCase();
        const type = lower === 'p' ? PAWN
          : lower === 'n' ? KNIGHT
          : lower === 'b' ? BISHOP
          : lower === 'r' ? ROOK
          : lower === 'q' ? QUEEN
          : lower === 'k' ? KING : EMPTY;
        const side = ch === lower ? BLACK : WHITE;
        const square = rank * 16 + file;
        board[square] = type * side;
        if (type === KING) {
          if (side === WHITE) pos.wKing = square; else pos.bKing = square;
        }
        file++;
      }
    }
    pos.turn = parts[1] === 'b' ? BLACK : WHITE;
    const rights = parts[2] || '-';
    if (rights.includes('K')) pos.castling |= CASTLE_WK;
    if (rights.includes('Q')) pos.castling |= CASTLE_WQ;
    if (rights.includes('k')) pos.castling |= CASTLE_BK;
    if (rights.includes('q')) pos.castling |= CASTLE_BQ;
    pos.ep = parts[3] && parts[3] !== '-' ? algebraicToSquare(parts[3]) : -1;
    pos.halfmove = parts[4] ? Number(parts[4]) : 0;
    pos.fullmove = parts[5] ? Number(parts[5]) : 1;
    return pos;
  }

  clone() {
    const copy = new Position();
    copy.board.set(this.board);
    copy.turn = this.turn;
    copy.castling = this.castling;
    copy.ep = this.ep;
    copy.halfmove = this.halfmove;
    copy.fullmove = this.fullmove;
    copy.wKing = this.wKing;
    copy.bKing = this.bKing;
    return copy;
  }

  fen() {
    let out = '';
    for (let rank = 7; rank >= 0; rank--) {
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const piece = this.board[rank * 16 + file];
        if (piece === EMPTY) {
          empty++;
        } else {
          if (empty) { out += empty; empty = 0; }
          const letter = ' pnbrqk'[Math.abs(piece)];
          out += piece > 0 ? letter.toUpperCase() : letter;
        }
      }
      if (empty) out += empty;
      if (rank) out += '/';
    }
    out += this.turn === WHITE ? ' w ' : ' b ';
    let rights = '';
    if (this.castling & CASTLE_WK) rights += 'K';
    if (this.castling & CASTLE_WQ) rights += 'Q';
    if (this.castling & CASTLE_BK) rights += 'k';
    if (this.castling & CASTLE_BQ) rights += 'q';
    out += rights || '-';
    out += ' ';
    out += this.ep >= 0 ? squareToAlgebraic(this.ep) : '-';
    out += ' ' + this.halfmove + ' ' + this.fullmove;
    return out;
  }

  kingSquare(side) {
    return side === WHITE ? this.wKing : this.bKing;
  }

  inCheck(side) {
    return this.isAttacked(this.kingSquare(side), -side);
  }

  /* Is `square` attacked by any piece of side `by`? */
  isAttacked(square, by) {
    const board = this.board;

    if (by === WHITE) {
      let s = square - 17;
      if (!(s & 0x88) && board[s] === PAWN) return true;
      s = square - 15;
      if (!(s & 0x88) && board[s] === PAWN) return true;
    } else {
      let s = square + 17;
      if (!(s & 0x88) && board[s] === -PAWN) return true;
      s = square + 15;
      if (!(s & 0x88) && board[s] === -PAWN) return true;
    }

    const knight = by * KNIGHT;
    for (let i = 0; i < 8; i++) {
      const s = square + KNIGHT_DIRS[i];
      if (!(s & 0x88) && board[s] === knight) return true;
    }

    const king = by * KING;
    for (let i = 0; i < 8; i++) {
      const s = square + KING_DIRS[i];
      if (!(s & 0x88) && board[s] === king) return true;
    }

    const bishop = by * BISHOP;
    const queen = by * QUEEN;
    for (let i = 0; i < 4; i++) {
      const dir = BISHOP_DIRS[i];
      let s = square + dir;
      while (!(s & 0x88)) {
        const piece = board[s];
        if (piece !== EMPTY) {
          if (piece === bishop || piece === queen) return true;
          break;
        }
        s += dir;
      }
    }

    const rook = by * ROOK;
    for (let i = 0; i < 4; i++) {
      const dir = ROOK_DIRS[i];
      let s = square + dir;
      while (!(s & 0x88)) {
        const piece = board[s];
        if (piece !== EMPTY) {
          if (piece === rook || piece === queen) return true;
          break;
        }
        s += dir;
      }
    }

    return false;
  }

  genPseudoMoves(out, capturesOnly) {
    const board = this.board;
    const side = this.turn;
    const ep = this.ep;
    const forward = 16 * side;
    const startRank = side === WHITE ? 1 : 6;
    const promoteRank = side === WHITE ? 7 : 0;
    let n = 0;

    for (let square = 0; square < 128; square++) {
      if (square & 0x88) { square += 7; continue; }
      const piece = board[square];
      if (piece === EMPTY) continue;
      if ((piece > 0 ? WHITE : BLACK) !== side) continue;
      const type = piece > 0 ? piece : -piece;

      if (type === PAWN) {
        const one = square + forward;
        if (!(one & 0x88) && board[one] === EMPTY) {
          if ((one >> 4) === promoteRank) {
            out[n++] = encodeMove(square, one, QUEEN);
            out[n++] = encodeMove(square, one, ROOK);
            out[n++] = encodeMove(square, one, BISHOP);
            out[n++] = encodeMove(square, one, KNIGHT);
          } else if (!capturesOnly) {
            out[n++] = encodeMove(square, one, 0);
            if ((square >> 4) === startRank) {
              const two = square + forward + forward;
              if (board[two] === EMPTY) out[n++] = encodeMove(square, two, 0);
            }
          }
        }
        for (let d = -1; d <= 1; d += 2) {
          const to = square + forward + d;
          if (to & 0x88) continue;
          const target = board[to];
          if (target !== EMPTY && (target > 0 ? WHITE : BLACK) !== side) {
            if ((to >> 4) === promoteRank) {
              out[n++] = encodeMove(square, to, QUEEN);
              out[n++] = encodeMove(square, to, ROOK);
              out[n++] = encodeMove(square, to, BISHOP);
              out[n++] = encodeMove(square, to, KNIGHT);
            } else {
              out[n++] = encodeMove(square, to, 0);
            }
          } else if (target === EMPTY && to === ep && ep >= 0) {
            out[n++] = encodeMove(square, to, 0);
          }
        }
        continue;
      }

      if (type === KNIGHT || type === KING) {
        const dirs = type === KNIGHT ? KNIGHT_DIRS : KING_DIRS;
        for (let i = 0; i < 8; i++) {
          const to = square + dirs[i];
          if (to & 0x88) continue;
          const target = board[to];
          if (target === EMPTY) {
            if (!capturesOnly) out[n++] = encodeMove(square, to, 0);
          } else if ((target > 0 ? WHITE : BLACK) !== side) {
            out[n++] = encodeMove(square, to, 0);
          }
        }
        if (type === KING && !capturesOnly) {
          if (side === WHITE && square === 4) {
            if ((this.castling & CASTLE_WK) && board[5] === EMPTY && board[6] === EMPTY
              && !this.isAttacked(4, BLACK) && !this.isAttacked(5, BLACK) && !this.isAttacked(6, BLACK)) {
              out[n++] = encodeMove(4, 6, 0);
            }
            if ((this.castling & CASTLE_WQ) && board[3] === EMPTY && board[2] === EMPTY && board[1] === EMPTY
              && !this.isAttacked(4, BLACK) && !this.isAttacked(3, BLACK) && !this.isAttacked(2, BLACK)) {
              out[n++] = encodeMove(4, 2, 0);
            }
          } else if (side === BLACK && square === 116) {
            if ((this.castling & CASTLE_BK) && board[117] === EMPTY && board[118] === EMPTY
              && !this.isAttacked(116, WHITE) && !this.isAttacked(117, WHITE) && !this.isAttacked(118, WHITE)) {
              out[n++] = encodeMove(116, 118, 0);
            }
            if ((this.castling & CASTLE_BQ) && board[115] === EMPTY && board[114] === EMPTY && board[113] === EMPTY
              && !this.isAttacked(116, WHITE) && !this.isAttacked(115, WHITE) && !this.isAttacked(114, WHITE)) {
              out[n++] = encodeMove(116, 114, 0);
            }
          }
        }
        continue;
      }

      const dirs = type === BISHOP ? BISHOP_DIRS : type === ROOK ? ROOK_DIRS : KING_DIRS;
      const count = type === QUEEN ? 8 : 4;
      for (let i = 0; i < count; i++) {
        const dir = dirs[i];
        let to = square + dir;
        while (!(to & 0x88)) {
          const target = board[to];
          if (target === EMPTY) {
            if (!capturesOnly) out[n++] = encodeMove(square, to, 0);
          } else {
            if ((target > 0 ? WHITE : BLACK) !== side) out[n++] = encodeMove(square, to, 0);
            break;
          }
          to += dir;
        }
      }
    }

    return n;
  }

  make(move) {
    const board = this.board;
    const from = move & 127;
    const to = (move >> 7) & 127;
    const promotion = (move >> 14) & 7;
    const piece = board[from];
    const side = piece > 0 ? WHITE : BLACK;
    const type = piece > 0 ? piece : -piece;

    const undo = {
      move,
      captured: board[to],
      capturedSquare: -1,
      castling: this.castling,
      ep: this.ep,
      halfmove: this.halfmove,
      wKing: this.wKing,
      bKing: this.bKing,
    };

    if (type === PAWN && to === this.ep && board[to] === EMPTY) {
      const capturedSquare = to - 16 * side;
      undo.captured = board[capturedSquare];
      undo.capturedSquare = capturedSquare;
      board[capturedSquare] = EMPTY;
    }

    board[to] = promotion ? promotion * side : piece;
    board[from] = EMPTY;

    if (type === KING && Math.abs(to - from) === 2) {
      if (to > from) {
        board[from + 1] = board[from + 3];
        board[from + 3] = EMPTY;
      } else {
        board[from - 1] = board[from - 4];
        board[from - 4] = EMPTY;
      }
    }

    if (type === KING) {
      if (side === WHITE) {
        this.wKing = to;
        this.castling &= ~(CASTLE_WK | CASTLE_WQ);
      } else {
        this.bKing = to;
        this.castling &= ~(CASTLE_BK | CASTLE_BQ);
      }
    }

    if (board[7] !== ROOK) this.castling &= ~CASTLE_WK;
    if (board[0] !== ROOK) this.castling &= ~CASTLE_WQ;
    if (board[119] !== -ROOK) this.castling &= ~CASTLE_BK;
    if (board[112] !== -ROOK) this.castling &= ~CASTLE_BQ;

    this.ep = -1;
    if (type === PAWN && Math.abs(to - from) === 32) this.ep = from + 16 * side;

    if (type === PAWN || undo.captured !== EMPTY) this.halfmove = 0;
    else this.halfmove++;

    if (side === BLACK) this.fullmove++;
    this.turn = -side;
    this.stack.push(undo);
    return undo;
  }

  unmake() {
    const undo = this.stack.pop();
    const board = this.board;
    const move = undo.move;
    const from = move & 127;
    const to = (move >> 7) & 127;
    const promotion = (move >> 14) & 7;
    const moved = board[to];
    const side = moved > 0 ? WHITE : BLACK;
    const type = moved > 0 ? moved : -moved;
    const original = promotion ? PAWN * side : moved;

    board[from] = original;
    board[to] = EMPTY;
    if (undo.capturedSquare >= 0) board[undo.capturedSquare] = undo.captured;
    else if (undo.captured !== EMPTY) board[to] = undo.captured;

    if (type === KING && Math.abs(to - from) === 2) {
      if (to > from) {
        board[from + 3] = board[from + 1];
        board[from + 1] = EMPTY;
      } else {
        board[from - 4] = board[from - 1];
        board[from - 1] = EMPTY;
      }
    }

    this.castling = undo.castling;
    this.ep = undo.ep;
    this.halfmove = undo.halfmove;
    this.wKing = undo.wKing;
    this.bKing = undo.bKing;
    this.turn = side;
    if (side === BLACK) this.fullmove--;
    return undo;
  }

  genLegalMoves(capturesOnly) {
    const pseudo = [];
    const count = this.genPseudoMoves(pseudo, !!capturesOnly);
    const legal = [];
    const side = this.turn;
    for (let i = 0; i < count; i++) {
      const move = pseudo[i];
      this.make(move);
      if (!this.inCheck(side)) legal.push(move);
      this.unmake();
    }
    return legal;
  }
}

/* ------------------------------------------------------------------ evaluate */

function attacksFrom(board, square, type, side) {
  let count = 0;
  if (type === KNIGHT || type === KING) {
    const dirs = type === KNIGHT ? KNIGHT_DIRS : KING_DIRS;
    for (let i = 0; i < 8; i++) {
      const to = square + dirs[i];
      if (to & 0x88) continue;
      const target = board[to];
      if (target === EMPTY || (target > 0 ? WHITE : BLACK) !== side) count++;
    }
    return count;
  }
  const dirs = type === BISHOP ? BISHOP_DIRS : type === ROOK ? ROOK_DIRS : KING_DIRS;
  const rays = type === QUEEN ? 8 : 4;
  for (let i = 0; i < rays; i++) {
    const dir = dirs[i];
    let to = square + dir;
    while (!(to & 0x88)) {
      count++;
      if (board[to] !== EMPTY) break;
      to += dir;
    }
  }
  return count;
}

/* Score in centipawns from White's point of view. */
function evaluateWhite(pos) {
  const board = pos.board;
  let score = 0;
  let phaseMaterial = 0;

  for (let square = 0; square < 128; square++) {
    if (square & 0x88) { square += 7; continue; }
    const piece = board[square];
    if (piece === EMPTY) continue;
    const type = piece > 0 ? piece : -piece;
    if (type !== PAWN && type !== KING) phaseMaterial += PIECE_VALUE[type];
  }

  const endgame = phaseMaterial <= 2600;
  const whiteFiles = [0, 0, 0, 0, 0, 0, 0, 0];
  const blackFiles = [0, 0, 0, 0, 0, 0, 0, 0];
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let square = 0; square < 128; square++) {
    if (square & 0x88) { square += 7; continue; }
    const piece = board[square];
    if (piece === EMPTY) continue;
    const white = piece > 0;
    const type = white ? piece : -piece;
    const tables = type === KING && endgame ? KING_END_TABLES : PST[type];
    const value = PIECE_VALUE[type] + (white ? tables.white[square] : tables.black[square]);
    const mobility = MOBILITY_WEIGHT[type] * attacksFrom(board, square, type, white ? WHITE : BLACK);

    if (white) {
      score += value + mobility;
      if (type === PAWN) whiteFiles[square & 7]++;
      else if (type === BISHOP) whiteBishops++;
    } else {
      score -= value + mobility;
      if (type === PAWN) blackFiles[square & 7]++;
      else if (type === BISHOP) blackBishops++;
    }
  }

  if (whiteBishops >= 2) score += 30;
  if (blackBishops >= 2) score -= 30;

  for (let file = 0; file < 8; file++) {
    const whiteCount = whiteFiles[file];
    const blackCount = blackFiles[file];
    if (whiteCount > 1) score -= 12 * (whiteCount - 1);
    if (blackCount > 1) score += 12 * (blackCount - 1);

    const left = file === 0 ? 0 : whiteFiles[file - 1];
    const right = file === 7 ? 0 : whiteFiles[file + 1];
    if (whiteCount > 0 && left === 0 && right === 0) score -= 14;

    const blackLeft = file === 0 ? 0 : blackFiles[file - 1];
    const blackRight = file === 7 ? 0 : blackFiles[file + 1];
    if (blackCount > 0 && blackLeft === 0 && blackRight === 0) score += 14;
  }

  score += pos.turn === WHITE ? 10 : -10;
  return score;
}

function evaluate(pos) {
  const white = evaluateWhite(pos);
  return pos.turn === WHITE ? white : -white;
}

/* -------------------------------------------------------------------- search */

class Searcher {
  constructor(pos) {
    this.pos = pos;
    this.nodes = 0;
    this.deadline = Infinity;
    this.stopped = false;
    this.killers = new Int32Array(MAX_PLY * 2);
    this.history = new Int32Array(128 * 128);
    this.scoreBuffer = [];
    this.rootMargin = 0;
  }

  timeUp() {
    if ((this.nodes & 1023) === 0 && Date.now() >= this.deadline) this.stopped = true;
    return this.stopped;
  }

  moveScore(move, ply) {
    const board = this.pos.board;
    const from = move & 127;
    const to = (move >> 7) & 127;
    const promotion = (move >> 14) & 7;
    const victim = board[to];

    if (victim !== EMPTY) {
      const attacker = board[from];
      const attackerType = attacker > 0 ? attacker : -attacker;
      return 1000000 + PIECE_VALUE[victim > 0 ? victim : -victim] * 10
        - PIECE_VALUE[attackerType] + (promotion ? 800 : 0);
    }
    if (promotion) return 900000 + PIECE_VALUE[promotion];
    if (move === this.killers[ply * 2]) return 800000;
    if (move === this.killers[ply * 2 + 1]) return 790000;
    const history = this.history[from * 128 + to];
    return history > 700000 ? 700000 : history;
  }

  orderMoves(moves, count, ply) {
    if (count < 2) return;
    let scores = this.scoreBuffer[ply];
    if (!scores || scores.length < count) {
      scores = new Int32Array(Math.max(count, 64));
      this.scoreBuffer[ply] = scores;
    }
    for (let i = 0; i < count; i++) scores[i] = this.moveScore(moves[i], ply);
    for (let i = 0; i < count - 1; i++) {
      let best = i;
      for (let j = i + 1; j < count; j++) if (scores[j] > scores[best]) best = j;
      if (best !== i) {
        const move = moves[i]; moves[i] = moves[best]; moves[best] = move;
        const score = scores[i]; scores[i] = scores[best]; scores[best] = score;
      }
    }
  }

  quiesce(alpha, beta, ply) {
    if (this.stopped) return 0;
    this.nodes++;
    if (this.timeUp()) return 0;

    const pos = this.pos;
    const side = pos.turn;
    const inCheck = pos.inCheck(side);
    let best;

    if (inCheck) {
      if (ply >= MAX_PLY - 2) return evaluate(pos);
      best = -INF;
    } else {
      best = evaluate(pos);
      if (best >= beta) return best;
      if (best > alpha) alpha = best;
      if (ply >= MAX_PLY - 2) return best;
    }

    const moves = [];
    const count = pos.genPseudoMoves(moves, !inCheck);
    this.orderMoves(moves, count, ply);

    for (let i = 0; i < count; i++) {
      const move = moves[i];
      pos.make(move);
      if (pos.inCheck(side)) {
        pos.unmake();
        continue;
      }
      const score = -this.quiesce(-beta, -alpha, ply + 1);
      pos.unmake();
      if (this.stopped) return best;
      if (score > best) {
        best = score;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) break;
        }
      }
    }

    return best;
  }

  negamax(depth, alpha, beta, ply) {
    if (this.stopped) return 0;
    this.nodes++;
    if (this.timeUp()) return 0;
    if (ply >= MAX_PLY - 2) return evaluate(this.pos);

    const pos = this.pos;
    const side = pos.turn;
    const inCheck = pos.inCheck(side);
    if (inCheck && ply < 24) depth++;

    if (depth <= 0) return this.quiesce(alpha, beta, ply);

    const moves = [];
    const count = pos.genPseudoMoves(moves, false);
    this.orderMoves(moves, count, ply);

    let best = -INF;
    let legal = 0;

    for (let i = 0; i < count; i++) {
      const move = moves[i];
      const to = (move >> 7) & 127;
      const isCapture = pos.board[to] !== EMPTY || to === pos.ep;
      pos.make(move);
      if (pos.inCheck(side)) {
        pos.unmake();
        continue;
      }
      legal++;
      let score;
      if (legal === 1) {
        score = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      } else {
        score = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1);
        if (score > alpha && score < beta && !this.stopped) {
          score = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
        }
      }
      pos.unmake();
      if (this.stopped) return best > -INF ? best : 0;

      if (score > best) {
        best = score;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            if (!isCapture) {
              const from = move & 127;
              this.history[from * 128 + to] += depth * depth;
              this.killers[ply * 2 + 1] = this.killers[ply * 2];
              this.killers[ply * 2] = move;
            }
            break;
          }
        }
      }
    }

    if (legal === 0) return inCheck ? -MATE_SCORE + ply : 0;
    return best;
  }

  /* One full iteration over the root moves. Returns null if time ran out. */
  searchRoot(depth, legalMoves, previous) {
    const pos = this.pos;
    const moves = legalMoves.slice();

    if (previous && previous.length) {
      const bestMove = previous[0].move;
      const index = moves.indexOf(bestMove);
      if (index > 0) {
        moves.splice(index, 1);
        moves.unshift(bestMove);
      }
    }

    const scored = [];
    let best = -INF;
    const side = pos.turn;

    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      pos.make(move);
      const alpha = best === -INF ? -INF : best - this.rootMargin - 1;
      const score = -this.negamax(depth - 1, -INF, -alpha, 1);
      pos.unmake();
      if (this.stopped) return null;
      scored.push({ move, score });
      if (score > best) best = score;
    }

    scored.sort((a, b) => b.score - a.score);
    return scored;
  }
}

/**
 * Pick a move for the side to move.
 *
 * @param {string} fen
 * @param {{maxDepth?: number, timeMs?: number, randomness?: number}} options
 * @returns {{bestMove: {from: string, to: string, promotion?: string}|null,
 *            score: number, depth: number, nodes: number, timeMs: number}}
 */
export function search(fen, options = {}) {
  const maxDepth = Math.max(1, Math.min(8, options.maxDepth || 4));
  const timeMs = options.timeMs || 800;
  const randomness = options.randomness || 0;

  const started = Date.now();
  const pos = Position.fromFEN(fen);
  const legal = pos.genLegalMoves();
  const inCheck = pos.inCheck(pos.turn);

  if (legal.length === 0) {
    /* No legal move: either mate (a loss for the side to move) or stalemate. */
    return {
      bestMove: null,
      score: inCheck ? -MATE_SCORE : 0,
      depth: 0,
      nodes: 0,
      timeMs: Date.now() - started,
      legalMoves: 0,
      inCheck,
    };
  }

  const searcher = new Searcher(pos);
  searcher.deadline = started + timeMs;
  searcher.rootMargin = randomness;

  let scored = null;
  let reachedDepth = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    const result = searcher.searchRoot(depth, legal, scored);
    if (!result) break;
    scored = result;
    reachedDepth = depth;
    if (Math.abs(scored[0].score) > MATE_SCORE - 1000) break;
    if (Date.now() >= searcher.deadline) break;
  }

  if (!scored || scored.length === 0) {
    const move = decodeMove(legal[0]);
    return {
      bestMove: move,
      score: 0,
      depth: 1,
      nodes: searcher.nodes,
      timeMs: Date.now() - started,
      legalMoves: legal.length,
      inCheck,
    };
  }

  const bestScore = scored[0].score;
  let pool = scored.filter((entry) => entry.score >= bestScore - randomness);
  if (pool.length === 0) pool = [scored[0]];
  const chosen = pool[Math.floor(Math.random() * pool.length)];

  return {
    bestMove: decodeMove(chosen.move),
    score: chosen.score,
    depth: reachedDepth,
    nodes: searcher.nodes,
    timeMs: Date.now() - started,
    legalMoves: legal.length,
    inCheck,
  };
}

/* --------------------------------------------------------------------- perft */

/** Count leaf nodes to `depth`; the classic check that move generation is right. */
export function perft(fen, depth) {
  const pos = Position.fromFEN(fen);
  return perftPosition(pos, depth);
}

function perftPosition(pos, depth) {
  if (depth === 0) return 1;
  const moves = [];
  const count = pos.genPseudoMoves(moves, false);
  const side = pos.turn;
  let nodes = 0;
  for (let i = 0; i < count; i++) {
    const move = moves[i];
    pos.make(move);
    if (!pos.inCheck(side)) {
      nodes += depth === 1 ? 1 : perftPosition(pos, depth - 1);
    }
    pos.unmake();
  }
  return nodes;
}

/** Perft split by first move, useful when a count is wrong. */
export function perftDivide(fen, depth) {
  const pos = Position.fromFEN(fen);
  const moves = [];
  const count = pos.genPseudoMoves(moves, false);
  const side = pos.turn;
  const result = [];
  for (let i = 0; i < count; i++) {
    const move = moves[i];
    pos.make(move);
    if (!pos.inCheck(side)) {
      const nodes = depth === 1 ? 1 : perftPosition(pos, depth - 1);
      result.push({ move: decodeMove(move), nodes });
    }
    pos.unmake();
  }
  result.sort((a, b) => b.nodes - a.nodes);
  return result;
}
