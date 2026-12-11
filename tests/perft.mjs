/*
 * perft.mjs - move generation check.
 *
 * Counts leaf nodes from well known positions and compares them with the
 * published counts. Run with: node tests/perft.mjs
 */
import { perft, perftDivide } from '../engine.js';

const SUITES = [
  {
    name: 'start position',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    counts: [20, 400, 8902, 197281],
  },
  {
    name: 'kiwipete',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    counts: [48, 2039, 97862],
  },
  {
    name: 'position 3 (en passant and pins)',
    fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    counts: [14, 191, 2812, 43238],
  },
  {
    name: 'position 4 (promotions)',
    fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    counts: [6, 264, 9467],
  },
  {
    name: 'position 5',
    fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    counts: [44, 1486, 62379],
  },
  {
    name: 'position 6',
    fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    counts: [46, 2079, 89890],
  },
];

let failures = 0;

for (const suite of SUITES) {
  console.log(`\n${suite.name}`);
  console.log(`  ${suite.fen}`);
  for (let depth = 1; depth <= suite.counts.length; depth++) {
    const started = Date.now();
    const actual = perft(suite.fen, depth);
    const expected = suite.counts[depth - 1];
    const ms = Date.now() - started;
    const ok = actual === expected;
    if (!ok) failures++;
    console.log(`  perft(${depth}) = ${actual}  expected ${expected}  ${ok ? 'OK' : 'MISMATCH'}  (${ms} ms)`);
    if (!ok) {
      console.log('  split by move:');
      for (const row of perftDivide(suite.fen, depth)) {
        console.log(`    ${row.move.from}${row.move.to}${row.move.promotion || ''}  ${row.nodes}`);
      }
    }
  }
}

console.log(failures === 0 ? '\nall perft counts match' : `\n${failures} perft mismatches`);
process.exit(failures === 0 ? 0 : 1);
