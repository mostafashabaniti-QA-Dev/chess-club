/*
 * analysis.js - the post-game review.
 *
 * Everything here is a local estimate. Each position in the game is searched at
 * one fixed depth (ANALYSIS_DEPTH), the move that was actually played is scored
 * at the same depth, and the difference in centipawns becomes the loss for that
 * move. Labels, accuracy and the evaluation graph all come from those numbers.
 *
 * This is not an official rating, and it is not a copy of how any commercial
 * site scores a game. Accuracy here is a plain exponential of the average
 * centipawn loss, nothing more.
 */

/** Every position is searched to this depth, whatever level the game was played at. */
import { Chess } from './vendor/chess.js';

export const ANALYSIS_DEPTH = 5;

export const LABELS = {
  brilliant: { name: 'Brilliant', color: '#1baca6' },
  best: { name: 'Best', color: '#81b64c' },
  book: { name: 'Book', color: '#a88865' },
  excellent: { name: 'Excellent', color: '#95bb4a' },
  good: { name: 'Good', color: '#8fa88a' },
  inaccuracy: { name: 'Inaccuracy', color: '#e3b341' },
  mistake: { name: 'Mistake', color: '#e8963c' },
  blunder: { name: 'Blunder', color: '#e5484d' },
};

/*
 * A short list of common opening lines, in standard algebraic notation. A move
 * is labelled "Book" only when the game so far matches one of these lines move
 * for move, so the label is a fact about the list rather than a guess about
 * theory.
 */
export const BOOK_LINES = [
  ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O'],
  ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5'],
  ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3', 'd6', 'c3', 'O-O'],
  ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nf6', 'Nc3'],
  ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
  ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6'],
  ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6'],
  ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'e5', 'Nfd7'],
  ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'],
  ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O'],
  ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'c6'],
  ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4'],
  ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O'],
  ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6', 'g3', 'Bb7', 'Bg2', 'Be7'],
  ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4', 'e6', 'e3', 'c5', 'c3'],
  ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2'],
];

const PIECE_VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

/* The engine's mate score, so a mating move can be scored without searching it. */
const MATE_SCORE = 100000;

/** Length of the longest book line that matches the start of this game. */
export function bookLength(sans) {
  let best = 0;
  for (const line of BOOK_LINES) {
    let i = 0;
    while (i < line.length && i < sans.length && line[i] === sans[i]) i++;
    if (i > best) best = i;
    if (best === sans.length) break;
  }
  return best;
}

/** Material of one side, in centipawns. */
function materialFor(chess, color) {
  let total = 0;
  for (const row of chess.board()) {
    for (const square of row) {
      if (square && square.color === color) total += PIECE_VALUE[square.type];
    }
  }
  return total;
}

/** Material balance from one side's point of view, in centipawns. */
function balanceFor(chess, color) {
  return materialFor(chess, color) - materialFor(chess, color === 'w' ? 'b' : 'w');
}

/**
 * How much material the mover really gives up: play the move, play the
 * opponent's best reply, then let both sides take back on that square with
 * their cheapest piece, three plies deep. A plain knight trade comes out at
 * zero; a knight thrown at a pawn comes out at minus a piece.
 */
function exchangeAfter(move, reply) {
  const probe = new Chess(move.before);
  const mover = move.color;
  const start = balanceFor(probe, mover);

  probe.move({ from: move.from, to: move.to, promotion: move.promotion });
  if (!reply) return 0;

  let played;
  try {
    played = probe.move({ from: reply.from, to: reply.to, promotion: reply.promotion });
  } catch (err) {
    return 0;
  }
  if (!played.captured) return 0;

  const square = reply.to;
  let side = mover;
  for (let ply = 0; ply < 3; ply++) {
    if (probe.turn() !== side) break;
    const captures = probe.moves({ verbose: true })
      .filter((candidate) => candidate.to === square && candidate.captured)
      .sort((a, b) => PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece]);
    if (captures.length === 0) break;
    probe.move(captures[0]);
    side = side === 'w' ? 'b' : 'w';
  }

  return balanceFor(probe, mover) - start;
}

/*
 * Centipawn loss thresholds. Loss is measured against the engine's own best
 * move at the analysis depth, so a move that matches it is always "Best".
 */
export function classifyMove({ isBook, isBest, brilliant, loss }) {
  if (brilliant) return 'brilliant';
  if (isBook) return 'book';
  if (isBest || loss <= 10) return 'best';
  if (loss <= 25) return 'excellent';
  if (loss <= 60) return 'good';
  if (loss <= 120) return 'inaccuracy';
  if (loss <= 300) return 'mistake';
  return 'blunder';
}

/**
 * Accuracy as a percentage, from the average centipawn loss:
 * 100 * e^(-averageLoss / 250). A game with no loss scores 100, an average loss
 * of 173 cp scores about 50. It is a plain estimate, not a rating.
 */
export function accuracyFromCPL(averageLoss) {
  return 100 * Math.exp(-Math.max(0, averageLoss) / 250);
}

function sameMove(a, b) {
  if (!a || !b) return false;
  if (a.from !== b.from || a.to !== b.to) return false;
  return (a.promotion || '') === (b.promotion || '');
}

function summarise(results, color) {
  const mine = results.filter((entry) => entry.color === color);
  const total = mine.reduce((sum, entry) => sum + entry.loss, 0);
  const averageLoss = mine.length ? total / mine.length : 0;
  const worst = mine.reduce((worstSoFar, entry) => (!worstSoFar || entry.loss > worstSoFar.loss ? entry : worstSoFar), null);
  return {
    color,
    moves: mine.length,
    averageLoss: Math.round(averageLoss),
    accuracy: Math.round(accuracyFromCPL(averageLoss) * 10) / 10,
    blunders: mine.filter((entry) => entry.label === 'blunder').length,
    mistakes: mine.filter((entry) => entry.label === 'mistake').length,
    worst,
  };
}

/**
 * Walk the game, scoring every position and every move that was played.
 *
 * `evaluate(fen, depth)` must resolve to { bestMove, score, legalMoves }.
 * `sanOf(fen, move)` is optional and only used to name the best move.
 * Resolves to null when the run was cancelled.
 */
export async function analyzeGame({
  moves, evaluate, depth = ANALYSIS_DEPTH, onProgress, isCancelled, sanOf,
}) {
  if (!moves || moves.length === 0) return null;

  const results = [];
  const evals = [];
  const sans = moves.map((move) => move.san);
  const bookPlies = bookLength(sans);
  const cancelled = () => !!(isCancelled && isCancelled());

  const first = await evaluate(moves[0].before, depth);
  if (!first || cancelled()) return null;
  const firstSign = moves[0].color === 'w' ? 1 : -1;
  evals.push({ ply: 0, evalWhite: first.score * firstSign, label: null });

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const best = i === 0 ? first : await evaluate(move.before, depth);
    if (!best || cancelled()) return null;

    const child = await evaluate(move.after, Math.max(1, depth - 1));
    if (!child || cancelled()) return null;

    const sign = move.color === 'w' ? 1 : -1;
    /*
     * A position with no legal move is mate or stalemate, and the engine reports
     * no score for it. Score the move that produced it directly.
     */
    const playedScore = child.legalMoves === 0
      ? (child.inCheck ? MATE_SCORE - 1 : 0)
      : -child.score;                                 // from the mover's point of view
    const loss = Math.max(0, Math.min(1000, best.score - playedScore));

    /*
     * A sacrifice means the mover ends up down material once the opponent has
     * taken what was offered and the exchange on that square has played out.
     */
    const exchange = exchangeAfter(move, child.bestMove);
    const sacrifice = exchange <= -100;

    const isBest = sameMove(best.bestMove, move);
    const brilliant = isBest && sacrifice && best.legalMoves > 1 && best.score >= -50;
    const isBook = i < bookPlies;
    const label = classifyMove({ isBook, isBest, brilliant, loss });

    results.push({
      index: i,
      ply: i + 1,
      color: move.color,
      san: move.san,
      label,
      loss,
      bestScore: best.score,
      playedScore,
      best: best.bestMove,
      bestSan: best.bestMove && sanOf ? sanOf(move.before, best.bestMove) : '',
      evalWhite: playedScore * sign,
      sacrifice,
    });
    evals.push({ ply: i + 1, evalWhite: playedScore * sign, label });

    if (onProgress) onProgress(i + 1, moves.length);
  }

  return {
    depth,
    moves: results,
    evals,
    white: summarise(results, 'w'),
    black: summarise(results, 'b'),
  };
}

/** Format centipawns the way the page shows them: pawns, or a mate distance. */
export function formatEval(score) {
  if (Math.abs(score) >= 90000) {
    const plies = 100000 - Math.abs(score);
    const moves = Math.ceil(plies / 2);
    return `${score > 0 ? '' : '-'}M${moves}`;
  }
  const pawns = score / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * The evaluation graph: an SVG line of the eval from White's point of view,
 * with blunders and mistakes marked.
 */
export function buildEvalChart(points) {
  const width = 600;
  const height = 190;
  const padLeft = 34;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 24;
  const mid = padTop + (height - padTop - padBottom) / 2;
  const clamp = 800;
  const count = points.length;
  const step = count > 1 ? (width - padLeft - padRight) / (count - 1) : 0;

  const x = (i) => padLeft + i * step;
  const y = (value) => {
    const v = Math.max(-clamp, Math.min(clamp, value));
    return mid - (v / clamp) * (mid - padTop);
  };

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.evalWhite).toFixed(1)}`).join(' ');
  const area = `${line} L${x(count - 1).toFixed(1)} ${mid.toFixed(1)} L${x(0).toFixed(1)} ${mid.toFixed(1)} Z`;

  const gridLines = [400, 0, -400].map((value) => (
    `<line x1="${padLeft}" y1="${y(value).toFixed(1)}" x2="${width - padRight}" y2="${y(value).toFixed(1)}"`
    + ` class="chart-grid${value === 0 ? ' chart-mid' : ''}"/>`
  )).join('');

  const yLabels = [400, 0, -400].map((value) => (
    `<text x="${padLeft - 6}" y="${(y(value) + 3.5).toFixed(1)}" class="chart-tick" text-anchor="end">`
    + `${value === 0 ? '0' : (value > 0 ? '+' : '-') + (Math.abs(value) / 100)}</text>`
  )).join('');

  let xLabels = '';
  const every = count > 40 ? 10 : count > 20 ? 6 : 4;
  for (let i = 0; i < count; i++) {
    if (i === 0 || i % every === 0 || i === count - 1) {
      const moveNumber = Math.max(1, Math.ceil(i / 2));
      xLabels += `<text x="${x(i).toFixed(1)}" y="${height - 6}" class="chart-tick" text-anchor="middle">${moveNumber}</text>`;
    }
  }

  const markers = points.map((p, i) => {
    if (p.label === 'blunder') {
      return `<circle cx="${x(i).toFixed(1)}" cy="${y(p.evalWhite).toFixed(1)}" r="3.8" class="chart-blunder"/>`;
    }
    if (p.label === 'mistake') {
      return `<circle cx="${x(i).toFixed(1)}" cy="${y(p.evalWhite).toFixed(1)}" r="2.6" class="chart-mistake"/>`;
    }
    return '';
  }).join('');

  const blunders = points.filter((p) => p.label === 'blunder').length;

  return `<svg class="eval-chart" viewBox="0 0 ${width} ${height}" role="img"`
    + ` aria-label="Evaluation from White's point of view after each move, ${blunders} blunder${blunders === 1 ? '' : 's'} marked">`
    + `<defs><linearGradient id="chartFill" gradientUnits="userSpaceOnUse" x1="0" y1="${padTop}" x2="0" y2="${height - padBottom}">`
    + '<stop offset="0%" stop-color="#81b64c" stop-opacity="0.34"/>'
    + '<stop offset="50%" stop-color="#81b64c" stop-opacity="0.06"/>'
    + '<stop offset="50%" stop-color="#e5484d" stop-opacity="0.06"/>'
    + '<stop offset="100%" stop-color="#e5484d" stop-opacity="0.3"/>'
    + '</linearGradient></defs>'
    + gridLines
    + `<path d="${area}" fill="url(#chartFill)"/>`
    + `<path d="${line}" class="chart-line"/>`
    + markers
    + yLabels
    + xLabels
    + '</svg>';
}
