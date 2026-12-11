# Chess Club

A chess game you can play in the browser against a club-level engine. It is plain
HTML, CSS and JavaScript: no build step, no npm install, no framework, and no
server beyond static file hosting.

![The board in the middle of a game](assets/screenshot.png)

## Play it

Open the GitHub Pages address for this repository, or run it locally (see
[Running it locally](#running-it-locally)).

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

## Files

```
index.html          the page
style.css           all styling, no framework
game.js             board, clicks, move list, engine plumbing
engine.js           the search and the evaluation
engine-worker.js    runs engine.js off the main thread
pieces.js           the piece artwork, inline SVG
vendor/chess.js     chess.js 1.4.0, vendored so the page works offline
assets/mostafa.jpg  author photo
tests/perft.mjs     move generation check
tests/engine.mjs    engine behaviour check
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
