/*
 * analysis.mjs - checks the post-game review.
 *
 * Run with: node tests/analysis.mjs
 *
 * Three scripted games:
 *   1. a short Italian, to check that opening moves are labelled Book;
 *   2. a five move game with a deliberate blunder (3...Nf6?? walks into Qxf7#),
 *      to check that the blunder is caught and the mate is called Best;
 *   3. a 40 ply game played by the engine against itself, to check the labels,
 *      accuracy and timings over a whole game.
 */
import { Chess } from '../vendor/chess.js';
import { search } from '../engine.js';
import {
  ANALYSIS_DEPTH, BOOK_LINES, LABELS, analyzeGame, formatEval,
} from '../analysis.js';

const ITALIAN = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'];

/* Deliberate blunder: 3...Nf6?? allows 4.Qxf7#. */
const BLUNDER_GAME = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'];

/* A full game, played by the engine against itself at level 2 with no randomness. */
const LONG_GAME = [
  'Nf3', 'Nc6', 'Nc3', 'd5', 'e4', 'd4', 'Nd5', 'e6', 'Nf4', 'e5',
  'Nd5', 'Nf6', 'Nxf6+', 'Qxf6', 'Bb5', 'a6', 'Bxc6+', 'Qxc6', 'd3', 'Bd6',
  'Bd2', 'Qb6', 'Qb1', 'O-O', 'O-O', 'Bg4', 'h3', 'Bxf3', 'gxf3', 'Qb5',
  'Re1', 'Qd7', 'Kg2', 'Qe6', 'Qd1', 'f5', 'Qe2', 'h6', 'Rg1', 'Be7',
];

function replay(sans) {
  const chess = new Chess();
  const moves = [];
  for (const san of sans) {
    const played = chess.move(san);
    if (!played) throw new Error(`illegal scripted move: ${san}`);
    moves.push({
      san: played.san,
      before: played.before,
      after: played.after,
      color: played.color,
      from: played.from,
      to: played.to,
      promotion: played.promotion,
    });
  }
  return moves;
}

function sanOf(fen, move) {
  try {
    return new Chess(fen).move({ from: move.from, to: move.to, promotion: move.promotion }).san;
  } catch (err) {
    return `${move.from}${move.to}`;
  }
}

const evaluate = (fen, depth) => Promise.resolve(search(fen, {
  maxDepth: depth, timeMs: 600000, randomness: 0,
}));

let failures = 0;
function report(name, ok, detail) {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
}

function labelName(label) {
  return (LABELS[label] || { name: label }).name;
}

function printTable(result) {
  console.log('  ply  move     played    label        loss   eval(W)  best move');
  for (const entry of result.moves) {
    const moveNumber = Math.ceil(entry.ply / 2);
    const dots = entry.color === 'w' ? '.' : '...';
    console.log(
      `  ${String(entry.ply).padStart(3)}  ${String(moveNumber + dots).padEnd(7)}`
      + `  ${entry.san.padEnd(9)} ${labelName(entry.label).padEnd(11)} ${String(Math.round(entry.loss)).padStart(4)}`
      + `  ${formatEval(entry.evalWhite).padStart(7)}  ${entry.bestSan || ''}`,
    );
  }
}

function printSummary(result) {
  for (const side of [result.white, result.black]) {
    const who = side.color === 'w' ? 'White' : 'Black';
    console.log(`  ${who}: accuracy ${side.accuracy}% (average loss ${side.averageLoss} cp, `
      + `${side.blunders} blunder${side.blunders === 1 ? '' : 's'}, `
      + `${side.mistakes} mistake${side.mistakes === 1 ? '' : 's'})`
      + `${side.worst ? `, worst move ${side.worst.san} (${labelName(side.worst.label)})` : ''}`);
  }
}

async function main() {
  /* 1. every book line must replay to exactly the SAN it is written with */
  console.log('Book lines\n');
  let badLines = 0;
  for (const line of BOOK_LINES) {
    const chess = new Chess();
    for (const san of line) {
      const played = chess.move(san);
      if (!played || played.san !== san) {
        badLines++;
        console.log(`  bad: ${line.join(' ')} -> failed at ${san} (got ${played ? played.san : 'illegal'})`);
        break;
      }
    }
  }
  report(`${BOOK_LINES.length} book lines replay cleanly`, badLines === 0, `${badLines} bad`);

  /* 2. a real opening should come out as Book */
  console.log(`\nOpening: ${ITALIAN.join(' ')}`);
  const opening = await analyzeGame({ moves: replay(ITALIAN), evaluate, depth: ANALYSIS_DEPTH, sanOf });
  printTable(opening);
  const bookPlies = opening.moves.filter((entry) => entry.label === 'book').length;
  report('opening moves are labelled Book', bookPlies === ITALIAN.length, `${bookPlies} of ${ITALIAN.length}`);

  /* 3. the deliberate blunder */
  console.log(`\nGame: ${BLUNDER_GAME.join(' ')}`);
  const short = await analyzeGame({ moves: replay(BLUNDER_GAME), evaluate, depth: ANALYSIS_DEPTH, sanOf });
  printTable(short);
  printSummary(short);

  const blunder = short.moves[5]; // 3...Nf6
  const mate = short.moves[6];    // 4.Qxf7#
  report('the deliberate blunder 3...Nf6 is labelled Mistake or Blunder',
    blunder.label === 'mistake' || blunder.label === 'blunder',
    `${blunder.san} -> ${blunder.label} (${Math.round(blunder.loss)} cp)`);
  report('the blunder costs at least a piece', blunder.loss >= 300, `${Math.round(blunder.loss)} cp`);
  report('the mating move 4.Qxf7# is labelled Best', mate.label === 'best',
    `${mate.san} -> ${mate.label}`);
  report('white is far more accurate than black in that game', short.white.accuracy > short.black.accuracy + 15,
    `${short.white.accuracy}% vs ${short.black.accuracy}%`);

  /* 4. a whole game */
  console.log(`\nGame: ${LONG_GAME.length} plies played by the engine against itself\n`);
  const started = Date.now();
  const long = await analyzeGame({
    moves: replay(LONG_GAME),
    evaluate,
    depth: ANALYSIS_DEPTH,
    sanOf,
    onProgress: (done, total) => {
      if (done === total || done % 10 === 0) process.stdout.write(`  analyzing ${done}/${total}\n`);
    },
  });
  const elapsed = Date.now() - started;
  console.log('');
  printTable(long);
  printSummary(long);
  console.log(`  ${LONG_GAME.length} plies analyzed in ${(elapsed / 1000).toFixed(1)} s `
    + `(${Math.round(elapsed / LONG_GAME.length)} ms per move)\n`);

  report('every move got a label', long.moves.every((entry) => !!LABELS[entry.label]));
  report('accuracy is a percentage between 0 and 100',
    long.white.accuracy > 0 && long.white.accuracy <= 100
    && long.black.accuracy > 0 && long.black.accuracy <= 100,
    `${long.white.accuracy}% / ${long.black.accuracy}%`);
  report('some move was called Best', long.moves.filter((entry) => entry.label === 'best').length > 0,
    `${long.moves.filter((entry) => entry.label === 'best').length} best moves`);
  report('the graph has one point per position', long.evals.length === long.moves.length + 1,
    `${long.evals.length} points`);
  report('a full game finishes in under two minutes', elapsed < 120000, `${(elapsed / 1000).toFixed(1)} s`);

  /* 5. the brilliant heuristic, with a stubbed engine so the case is exact */
  console.log('\nBrilliant heuristic (stubbed engine)\n');
  const fried = replay(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7']);
  const playedByFen = new Map(fried.map((move) => [move.before, {
    from: move.from, to: move.to, promotion: move.promotion,
  }]));
  const sac = fried[10]; // 6.Nxf7, a knight given up for a pawn

  const stubWith = (reply) => (fen) => {
    if (fen === sac.after) {
      return Promise.resolve({ bestMove: reply, score: -40, legalMoves: 25, inCheck: false });
    }
    if (fen === sac.before) {
      return Promise.resolve({
        bestMove: playedByFen.get(fen), score: 60, legalMoves: 30, inCheck: false,
      });
    }
    return Promise.resolve({
      bestMove: playedByFen.get(fen) || null, score: 0, legalMoves: 20, inCheck: false,
    });
  };

  const taking = await analyzeGame({
    moves: fried, evaluate: stubWith({ from: 'e8', to: 'f7' }), depth: ANALYSIS_DEPTH, sanOf,
  });
  const sacEntry = taking.moves[10];
  report('a sacrifice that is also the best move is labelled Brilliant',
    sacEntry.label === 'brilliant', `${sacEntry.san} -> ${sacEntry.label}`);

  const quiet = await analyzeGame({
    moves: fried, evaluate: stubWith({ from: 'd8', to: 'e7' }), depth: ANALYSIS_DEPTH, sanOf,
  });
  const quietEntry = quiet.moves[10];
  report('the same move is not Brilliant when nothing is actually given up',
    quietEntry.label !== 'brilliant', `${quietEntry.san} -> ${quietEntry.label}`);

  console.log(failures === 0 ? '\nall analysis checks passed' : `\n${failures} analysis checks failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
