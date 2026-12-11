/*
 * engine.mjs - behaviour checks for the engine.
 *
 * Run with: node tests/engine.mjs
 *
 * The tactical cases check that the engine takes free material and mates when
 * it can. The "no loose pieces" cases compare the engine's move against every
 * legal move in the position: a move that leaves more material hanging than
 * some other move would is a blunder, and the test fails.
 */
import { Chess } from '../vendor/chess.js';
import { search } from '../engine.js';

const LEVELS = {
  easy: { maxDepth: 2, timeMs: 350, randomness: 160 },
  medium: { maxDepth: 4, timeMs: 900, randomness: 20 },
  hard: { maxDepth: 6, timeMs: 2200, randomness: 0 },
};

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function material(chess, color) {
  let total = 0;
  for (const row of chess.board()) {
    for (const square of row) {
      if (square && square.color === color) total += VALUE[square.type];
    }
  }
  return total;
}

/*
 * How much material the side to move can win with one capture, assuming the
 * opponent answers with their best capture. Two plies: enough to spot a piece
 * that has been left hanging or a capture into a defended square.
 */
function bestCaptureGain(chess) {
  const me = chess.turn();
  const before = material(chess, me);
  let best = 0;

  for (const move of chess.moves({ verbose: true })) {
    if (!move.captured) continue;
    chess.move(move);
    let worst = material(chess, me) - before;
    for (const reply of chess.moves({ verbose: true })) {
      if (!reply.captured) continue;
      chess.move(reply);
      const gain = material(chess, me) - before;
      if (gain < worst) worst = gain;
      chess.undo();
    }
    chess.undo();
    if (worst > best) best = worst;
  }

  return best;
}

function playEngineMove(fen, levelName) {
  const level = LEVELS[levelName];
  const result = search(fen, { maxDepth: level.maxDepth, timeMs: level.timeMs, randomness: 0 });
  const chess = new Chess(fen);
  const played = chess.move({
    from: result.bestMove.from,
    to: result.bestMove.to,
    promotion: result.bestMove.promotion,
  });
  return { result, chess, san: played.san };
}

let failures = 0;
function report(name, ok, detail) {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
}

/* ---------------------------------------------------------- tactical cases */

const TACTICS = [
  {
    name: 'takes a queen left hanging next to a pawn',
    fen: '4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1',
    expect: ['e4', 'd5'],
  },
  {
    name: 'takes a knight left hanging next to a pawn',
    fen: '4k3/8/8/8/8/2n5/1P6/4K3 w - - 0 1',
    expect: ['b2', 'c3'],
  },
  {
    name: 'finds mate in one',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    expect: ['a1', 'a8'],
  },
  {
    name: 'takes a rook with a bishop on a long diagonal',
    fen: 'r3k3/8/8/8/8/8/6B1/4K3 w - - 0 1',
    expect: ['g2', 'a8'],
  },
  {
    name: 'promotes a pawn when it can',
    fen: '7k/5P2/8/8/8/8/8/4K3 w - - 0 1',
    expect: ['f7', 'f8'],
    promotion: 'q',
  },
];

console.log('Tactics (level: club)\n');
for (const test of TACTICS) {
  const { result, san } = playEngineMove(test.fen, 'medium');
  const got = [result.bestMove.from, result.bestMove.to];
  const rightSquare = got[0] === test.expect[0] && got[1] === test.expect[1];
  const rightPromotion = !test.promotion || result.bestMove.promotion === test.promotion;
  report(
    test.name,
    rightSquare && rightPromotion,
    `played ${san} (${got.join('-')}${result.bestMove.promotion ? '=' + result.bestMove.promotion : ''}), wanted ${test.expect.join('-')}`,
  );
}

/* ------------------------------------------------------- no loose material */

const POSITIONS = [
  { name: 'Italian, quiet middlegame', fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5' },
  { name: 'Slav, blocked centre', fen: 'rnbqkb1r/pp2pppp/2p2n2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 0 4' },
  { name: 'opposite castling, pieces out', fen: 'r2q1rk1/1b1nbppp/p2ppn2/1p6/3NPP2/1BN1B3/PPPQ2PP/2KR3R w - - 0 12' },
  { name: 'rook endgame', fen: '8/5pk1/6p1/3R3p/1P5P/6P1/5PK1/8 w - - 0 1' },
  { name: 'open centre, bishops loose', fen: 'r3k2r/pp3ppp/2n1bn2/2bpp3/4P3/2NPBN2/PPP2PPP/R2QKB1R w KQkq - 0 8' },
];

console.log('\nNo loose pieces at club level (engine move compared with every legal move)\n');
for (const position of POSITIONS) {
  const probe = new Chess(position.fen);

  let safest = Infinity;
  for (const move of probe.moves({ verbose: true })) {
    probe.move(move);
    const gain = bestCaptureGain(probe);
    probe.undo();
    if (gain < safest) safest = gain;
  }

  const { result, chess, san } = playEngineMove(position.fen, 'medium');
  const left = bestCaptureGain(chess);
  const ok = left <= safest + 100 && left <= 100;
  report(
    position.name,
    ok,
    `played ${san}; opponent can win ${left} cp, the safest move in the position allows ${safest} cp`,
  );
}

/* ---------------------------------------------------------------- self play */

console.log('\nSelf play (club level against itself, 60 plies)\n');
{
  const chess = new Chess();
  let plies = 0;
  let worstMs = 0;
  let illegal = 0;
  while (plies < 60 && !chess.isGameOver()) {
    const level = LEVELS.medium;
    const started = Date.now();
    const result = search(chess.fen(), { maxDepth: level.maxDepth, timeMs: level.timeMs, randomness: 20 });
    worstMs = Math.max(worstMs, Date.now() - started);
    if (!result.bestMove) { illegal++; break; }
    try {
      chess.move({ from: result.bestMove.from, to: result.bestMove.to, promotion: result.bestMove.promotion });
    } catch (err) {
      illegal++;
      console.log('  illegal move from the engine:', result.bestMove, err.message);
      break;
    }
    plies++;
  }
  report('60 plies without an illegal move', illegal === 0, `played ${plies} plies, slowest move ${worstMs} ms`);
  report('slowest move under 2.5 s', worstMs < 2500, `${worstMs} ms`);
  console.log('  final position:', chess.fen());
}

console.log(failures === 0 ? '\nall engine checks passed' : `\n${failures} engine checks failed`);
process.exit(failures === 0 ? 0 : 1);
