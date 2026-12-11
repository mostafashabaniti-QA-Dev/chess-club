# Chess Club

A chess game you can play in the browser against a club-level engine. It is plain
HTML, CSS and JavaScript: no build step, no npm install, no framework, and no
server beyond static file hosting.

**[Play it here: mostafashabaniti-QA-Dev.github.io/chess-club](https://mostafashabaniti-QA-Dev.github.io/chess-club/)**

![A game in progress](docs/preview.gif)

**[Full demo (MP4)](docs/demo.mp4)**

![The board in the middle of a game](assets/screenshot.png)

## Play it

Play it at
[mostafashabaniti-QA-Dev.github.io/chess-club](https://mostafashabaniti-QA-Dev.github.io/chess-club/),
or run it locally (see [Running it locally](#running-it-locally)).

## How to play

- Click or tap one of your pieces. Every legal destination is marked with a dot,
  and a ring around the square if the move is a capture.
- Click a destination to make the move. Click the piece again, or another square,
  to change your mind.
- The last move is highlighted, and the king glows red when it is in check.
- Choose **White** or **Black** before a new game. If you take Black, the engine
  moves first and the board is turned around.
- **New game**, **Undo** (takes back your move and the engine's reply), and
  **Flip board** are on the right. The keys `n` and `u` do the same as New game
  and Undo.
- When a pawn reaches the last rank you get a choice of queen, rook, bishop or
  knight.
- The status line shows whose turn it is, checks, checkmate, stalemate and the
  draw rules. The move list is in standard algebraic notation.

## The three levels

| Level | Search depth | What changes |
| --- | --- | --- |
| 1 - casual | 2 plies | Looks one move ahead and one move back, so it sees a piece being taken next move but not a two-move plan. Picks freely among moves that are within about 1.6 pawns of its best, which keeps it from playing the same game every time. |
| 2 - club (default) | 4 plies | Sees one and two move tactics, punishes a loose piece, and keeps an eye on king safety through the piece-square tables. It only ever takes a near-equal alternative (within 0.2 pawns), so it is varied without being careless. |
| 3 - sharp | up to 6 plies | Searches as deep as its time budget allows and always plays the best move it finds. No randomness. |

Each level has a wall-clock budget per move (0.35 s, 0.9 s and 2.2 s), so a
position that is unusually expensive simply stops one iteration earlier instead
of freezing the page. The search runs in a web worker, so the board stays
responsive while the engine thinks.

## Game review

**Analyze game** scores every move played so far and shows the result under the
board. The button stays disabled until there is at least one move, and it
reviews the game up to the current position, not only finished games.

- Every position is searched to the same fixed depth, 5 plies, with the same
  engine, whatever level the game was played at. The depth is printed on the
  page next to the results.
- The move that was actually played is scored at the same depth and compared
  with the engine's own best move in that position. The difference, in
  centipawns, is the loss for that move.
- Labels: Best, Excellent, Good, Inaccuracy, Mistake, Blunder, plus Book for
  moves that are still inside one of the short opening lines listed in
  `analysis.js`, and Brilliant for the narrow case described below. Each label
  appears under its move in the move list with a colour-coded dot.
- Accuracy per player is `100 * e^(-averageLoss / 250)`, where `averageLoss` is
  the mean centipawn loss over that player's moves. It is an estimate derived
  from centipawn loss, nothing more.
- The graph shows the evaluation from White's point of view after every move, in
  pawns, clamped to eight pawns so a mate does not flatten the rest of the line.
  Red dots mark blunders, amber dots mistakes.
- One summary line names the worst move for each side, and counts blunders and
  mistakes for each.

The review runs one position at a time in the web worker, shows "Analyzing move
12 of 40" with a progress bar, and can be cancelled. The board stays responsive
throughout. A 40 ply game takes about 15 seconds on a laptop, roughly 360 ms per
move. Any new move, undo or new game clears the review, because the labels would
no longer line up with the move list.

A game the engine played against itself comes out almost entirely "Best",
because the review uses the same engine that played it. That is expected, and it
is also why the review is a second opinion, not a referee.

### About "Brilliant"

Real brilliant-move detection is a heuristic, not a solved problem, and this one
is deliberately narrow. A move is labelled Brilliant only when all of these
hold:

- it is the engine's best move at the analysis depth;
- it gives up at least a pawn of material once the opponent's best reply and the
  captures back and forth on that square have played out, three plies deep, so an
  even trade does not count;
- more than one legal move was available, so it was not forced;
- the player making it was not already lost.

The exchange is only counted three plies deep and the reply is the engine's
own choice, so it will miss sacrifices a stronger engine would call brilliant,
and it can occasionally catch a bad trade that happens to be the best available
move. In the tests a genuine knight sacrifice for a pawn is labelled Brilliant
and an even knight trade is not. Treat it as a label on this page, not an
authority.

### What the numbers are not

The review is a local engine estimate at a fixed depth. Accuracy is derived from
centipawn loss. Neither the labels nor the percentages are an official rating,
and they are not comparable to a commercial site's analysis: a different engine,
or this engine at a different depth, would produce different numbers.

## How the engine works

It is a plain negamax search with alpha-beta pruning. Positions live on a 0x88
board and moves are packed into a single integer, which is what makes a
few hundred thousand positions per second possible in plain JavaScript. The
evaluation is material plus piece-square tables (with a separate king table once
the game is an endgame), a mobility term counting the squares each piece
attacks, the bishop pair, and doubled and isolated pawns. Leaf nodes are not
evaluated directly: a quiescence search keeps playing captures and promotions
until the position is quiet, which is what stops the engine from leaving pieces
en prise in exchange for a good-looking static score. Move ordering uses
most-valuable-victim captures first, then two killer moves per ply and a history
table, and the root runs iterative deepening so a partial deep search can always
fall back to the last completed one. Checks are extended by one ply. The engine
returns a move to the page, and chess.js remains the authority on what is legal.

## Running it locally

The page loads ES modules, so it needs to be served over HTTP rather than opened
straight from the file system:

```sh
cd chess-club
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Any static file server works; nothing is
compiled or installed.

## Tests

Two small Node scripts, no dependencies. Node 18 or newer.

```sh
node tests/perft.mjs
node tests/engine.mjs
node tests/analysis.mjs
```

`tests/perft.mjs` counts leaf nodes from six well-known positions and compares
them with the published counts. This is the standard proof that move
generation, castling, en passant and promotion are handled correctly. The counts
from a run on this machine (timing annotations trimmed):

```
start position
  perft(1) = 20  expected 20  OK
  perft(2) = 400  expected 400  OK
  perft(3) = 8902  expected 8902  OK
  perft(4) = 197281  expected 197281  OK

kiwipete
  perft(1) = 48  expected 48  OK
  perft(2) = 2039  expected 2039  OK
  perft(3) = 97862  expected 97862  OK

position 3 (en passant and pins)
  perft(1) = 14  expected 14  OK
  perft(2) = 191  expected 191  OK
  perft(3) = 2812  expected 2812  OK
  perft(4) = 43238  expected 43238  OK

position 4 (promotions)
  perft(1) = 6  expected 6  OK
  perft(2) = 264  expected 264  OK
  perft(3) = 9467  expected 9467  OK

position 5
  perft(1) = 44  expected 44  OK
  perft(2) = 1486  expected 1486  OK
  perft(3) = 62379  expected 62379  OK

position 6
  perft(1) = 46  expected 46  OK
  perft(2) = 2079  expected 2079  OK
  perft(3) = 89890  expected 89890  OK

all perft counts match
```

Deeper runs were also checked by hand: 4,865,609 nodes for the starting position
at depth 5, and 4,085,603 for kiwipete at depth 4, both matching the published
figures.

`tests/engine.mjs` checks that the engine takes free material, mates when it
can, promotes, and does not leave material hanging. The "no loose pieces" cases
compare the engine's move against every legal move in the position: a move that
leaves more material hanging than the safest move would is counted as a blunder.
Output of a run (a few timing lines trimmed):

```
Tactics (level: club)

PASS  takes a queen left hanging next to a pawn  played exd5 (e4-d5), wanted e4-d5
PASS  takes a knight left hanging next to a pawn  played bxc3 (b2-c3), wanted b2-c3
PASS  finds mate in one  played Ra8# (a1-a8), wanted a1-a8
PASS  takes a rook with a bishop on a long diagonal  played Bxa8 (g2-a8), wanted g2-a8
PASS  promotes a pawn when it can  played f8=Q+ (f7-f8=q), wanted f7-f8

No loose pieces at club level (engine move compared with every legal move)

PASS  Italian, quiet middlegame  played O-O; opponent can win 0 cp, the safest move in the position allows 0 cp
PASS  Slav, blocked centre  played e3; opponent can win 0 cp, the safest move in the position allows 0 cp
PASS  opposite castling, pieces out  played Bxe6; opponent can win 0 cp, the safest move in the position allows 0 cp
PASS  rook endgame  played Rd6; opponent can win 0 cp, the safest move in the position allows 0 cp
PASS  open centre, bishops loose  played Bxc5; opponent can win 0 cp, the safest move in the position allows 0 cp

Self play (club level against itself, 60 plies)

PASS  60 plies without an illegal move  played 60 plies, slowest move 401 ms
PASS  slowest move under 2.5 s  401 ms

all engine checks passed
```

`tests/analysis.mjs` runs the review on three scripted games: a short Italian,
a five move game with a deliberate blunder, and a 40 ply game. Real output, with
the 40 ply table trimmed:

```
Book lines

PASS  16 book lines replay cleanly  0 bad

Opening: e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6
  ply  move     played    label        loss   eval(W)  best move
    1  1.       e4        Book          15     +0.3  Nf3
    2  1...     e5        Book           2     +0.1  d5
    3  2.       Nf3       Book           0     +0.5  Nc3
    4  2...     Nc6       Book           0     +0.2  Nc6
    5  3.       Bc4       Book          26     +0.2  d4
    6  3...     Bc5       Book           7     +0.1  Nf6
    7  4.       c3        Book          31     -0.1  O-O
    8  4...     Nf6       Book           0     -0.6  Nf6
PASS  opening moves are labelled Book  8 of 8

Game: e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#
  ply  move     played    label        loss   eval(W)  best move
    1  1.       e4        Book          15     +0.3  Nf3
    2  1...     e5        Book           2     +0.1  d5
    3  2.       Bc4       Excellent     20     +0.3  d4
    4  2...     Nc6       Best           0     +0.1  Bc5
    5  3.       Qh5       Good          30     -0.1  Nc3
    6  3...     Nf6       Blunder     1000       M1  Qe7
    7  4.       Qxf7#     Best           0       M1  Qxf7#
  White: accuracy 93.7% (average loss 16 cp, 0 blunders, 0 mistakes), worst move Qh5 (Good)
  Black: accuracy 26.3% (average loss 334 cp, 1 blunder, 0 mistakes), worst move Nf6 (Blunder)
PASS  the deliberate blunder 3...Nf6 is labelled Mistake or Blunder  Nf6 -> blunder (1000 cp)
PASS  the blunder costs at least a piece  1000 cp
PASS  the mating move 4.Qxf7# is labelled Best  Qxf7# -> best
PASS  white is far more accurate than black in that game  93.7% vs 26.3%

Game: 40 plies played by the engine against itself

  White: accuracy 97.7% (average loss 6 cp, 0 blunders, 0 mistakes), worst move Rg1 (Good)
  Black: accuracy 99.3% (average loss 2 cp, 0 blunders, 0 mistakes), worst move Qb5 (Excellent)
  40 plies analyzed in 14.4 s (361 ms per move)

PASS  every move got a label
PASS  accuracy is a percentage between 0 and 100  97.7% / 99.3%
PASS  some move was called Best  35 best moves
PASS  the graph has one point per position  41 points
PASS  a full game finishes in under two minutes  14.4 s

all analysis checks passed
```

## An honest note on strength

The default level is tuned to feel like a solid club player around 1500: it sees
one and two move tactics, it takes a hanging piece, and it does not hand over
material for nothing. That is a target reached by playing against it and by the
checks above, not a measured rating. Nothing here has been calibrated against
rated opponents or an engine rating list, so treat "around 1500" as a
description of the feel, not a claim. It is not officially rated. The level names
are descriptive labels, not ratings either.

Where it is weakest: long quiet manoeuvring positions, where a four-ply search
and a simple evaluation have little to say, and endgames that need exact
technique rather than a material count.

The review has the same limits, one ply deeper. A five ply search is good at
spotting a piece left hanging and poor at judging a slow positional plan, so
expect the labels to be confident about tactics and quiet about strategy.

## Files

```
index.html          the page
style.css           all styling, no framework
game.js             board, clicks, move list, engine plumbing
engine.js           the search and the evaluation
analysis.js         the review: labels, accuracy, evaluation graph
engine-worker.js    runs engine.js off the main thread
pieces.js           the piece artwork, inline SVG
vendor/chess.js     chess.js 1.4.0, vendored so the page works offline
assets/mostafa.jpg  author photo
tests/perft.mjs     move generation check
tests/engine.mjs    engine behaviour check
tests/analysis.mjs  review check on three scripted games
```

## Licence

MIT, see [LICENSE](LICENSE).

`vendor/chess.js` is [chess.js](https://github.com/jhlywa/chess.js) by Jeff
Hlywa, used under the BSD 2-Clause licence that its header states. It handles
legal moves, validation, FEN and PGN; the engine in `engine.js` is separate and
only borrows a FEN from it.

## About the author

Mostafa Shaban, a FIDE-rated chess player with a FIDE rapid rating of 1527.
[FIDE profile](https://ratings.fide.com/profile/54295750).
