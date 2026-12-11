/*
 * game.js - the board, the interaction and the game record.
 *
 * chess.js owns the rules (legal moves, checks, promotion, draws, SAN) and the
 * engine in engine.js picks the computer's moves. This file only wires the two
 * to the page.
 */
import { Chess } from './vendor/chess.js';
import { pieceMarkup, PIECE_NAME } from './pieces.js';
import { search } from './engine.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/*
 * The three levels. Depth and the size of the randomness window are what make
 * the difference: level 1 looks two plies ahead and picks freely among moves
 * that are close, level 2 searches four plies and only occasionally takes a
 * near-equal alternative, level 3 searches deeper still and never gambles.
 * These numbers are tuned by feel; they are not a measured rating.
 */
const LEVELS = {
  easy: { maxDepth: 2, timeMs: 350, randomness: 160 },
  medium: { maxDepth: 4, timeMs: 900, randomness: 20 },
  hard: { maxDepth: 6, timeMs: 2200, randomness: 0 },
};

const els = {
  board: document.getElementById('board'),
  status: document.getElementById('status'),
  statusDetail: document.getElementById('status-detail'),
  moves: document.getElementById('movelist'),
  level: document.getElementById('level'),
  side: document.getElementById('side'),
  promotion: document.getElementById('promotion'),
  newGame: document.getElementById('new-game'),
  undo: document.getElementById('undo'),
  flip: document.getElementById('flip'),
};

const state = {
  game: new Chess(),
  playerColor: 'w',
  flipped: false,
  selected: null,
  targets: new Map(),
  lastMove: null,
  thinking: false,
  over: false,
  generation: 0,
};

/* ------------------------------------------------------------------- engine */

class EngineClient {
  constructor() {
    this.worker = null;
    this.seq = 0;
    this.pending = new Map();
    this.startWorker();
  }

  startWorker() {
    if (typeof Worker === 'undefined') return;
    if (location.protocol === 'file:') return; // workers are blocked for file:// pages
    try {
      const worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (event) => {
        const entry = this.pending.get(event.data.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        this.pending.delete(event.data.id);
        entry.resolve(event.data);
      };
      worker.onerror = () => {
        this.worker = null;
      };
      this.worker = worker;
    } catch (err) {
      this.worker = null;
    }
  }

  think(fen, level) {
    const options = { maxDepth: level.maxDepth, timeMs: level.timeMs, randomness: level.randomness };

    if (!this.worker) {
      return new Promise((resolve) => {
        setTimeout(() => resolve(search(fen, options)), 30);
      });
    }

    const id = ++this.seq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(search(fen, options));
      }, options.timeMs + 4000);
      this.pending.set(id, { resolve, timer });
      this.worker.postMessage({ id, fen, options });
    });
  }
}

const engine = new EngineClient();

/* ------------------------------------------------------------------ helpers */

function pieceMap() {
  const map = {};
  for (const row of state.game.board()) {
    for (const cell of row) {
      if (cell) map[cell.square] = cell;
    }
  }
  return map;
}

function findKing(color) {
  for (const row of state.game.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

function describeSquare(square, piece) {
  if (!piece) return square;
  return `${square}, ${piece.color === 'w' ? 'white' : 'black'} ${PIECE_NAME[piece.type]}`;
}

/* ------------------------------------------------------------------- render */

function renderBoard() {
  const game = state.game;
  const pieces = pieceMap();
  const checkedKing = game.inCheck() ? findKing(game.turn()) : null;
  const fragment = document.createDocumentFragment();

  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 8; column++) {
      const rankIndex = state.flipped ? row : 7 - row;      // 0 = rank 1
      const fileIndex = state.flipped ? 7 - column : column;
      const square = FILES[fileIndex] + (rankIndex + 1);
      const dark = (fileIndex + rankIndex) % 2 === 0;
      const piece = pieces[square];

      const cell = document.createElement('div');
      cell.className = `square ${dark ? 'dark' : 'light'}`;
      cell.dataset.square = square;
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', describeSquare(square, piece));

      if (state.lastMove && (state.lastMove.from === square || state.lastMove.to === square)) {
        cell.classList.add('last');
      }
      if (state.selected === square) cell.classList.add('selected');
      if (state.selected && state.targets.has(square)) {
        cell.classList.add('target');
        if (piece) cell.classList.add('capture');
      }
      if (checkedKing === square) cell.classList.add('check');

      if (piece) cell.insertAdjacentHTML('beforeend', pieceMarkup(piece.type, piece.color));
      if (column === 0) cell.insertAdjacentHTML('beforeend', `<span class="coord rank">${rankIndex + 1}</span>`);
      if (row === 7) cell.insertAdjacentHTML('beforeend', `<span class="coord file">${FILES[fileIndex]}</span>`);

      fragment.appendChild(cell);
    }
  }

  els.board.replaceChildren(fragment);
}

function renderStatus() {
  const game = state.game;
  let text = '';
  let detail = '';
  let tone = 'normal';

  if (game.isCheckmate()) {
    const winner = game.turn() === 'w' ? 'Black' : 'White';
    text = `Checkmate. ${winner} wins.`;
    tone = 'over';
  } else if (game.isStalemate()) {
    text = 'Stalemate. The game is a draw.';
    tone = 'over';
  } else if (game.isInsufficientMaterial()) {
    text = 'Draw. Not enough material to mate.';
    tone = 'over';
  } else if (game.isThreefoldRepetition()) {
    text = 'Draw by threefold repetition.';
    tone = 'over';
  } else if (game.isDrawByFiftyMoves()) {
    text = 'Draw by the fifty-move rule.';
    tone = 'over';
  } else if (state.thinking) {
    text = 'Engine is thinking';
    detail = 'Level ' + levelLabel();
    tone = 'thinking';
  } else {
    const side = game.turn() === 'w' ? 'White' : 'Black';
    const yours = game.turn() === state.playerColor;
    text = `${side} to move${yours ? ' (you)' : ''}`;
    if (game.inCheck()) {
      text += ' - check!';
      tone = 'check';
    }
    if (state.lastEngine) {
      detail = `Engine: depth ${state.lastEngine.depth} in ${state.lastEngine.timeMs} ms`;
    }
  }

  els.status.textContent = text;
  els.status.dataset.tone = tone;
  els.statusDetail.textContent = detail;
}

function levelLabel() {
  const value = els.level.value;
  return { easy: 'casual', medium: 'club', hard: 'sharp' }[value] || 'club';
}

function renderMoves() {
  const history = state.game.history();
  const rows = [];
  for (let i = 0; i < history.length; i += 2) {
    const number = i / 2 + 1;
    const white = history[i] || '';
    const black = history[i + 1] || '';
    const lastWhite = i === history.length - 1;
    const lastBlack = i + 1 === history.length - 1;
    rows.push(
      `<li><span class="num">${number}.</span>`
      + `<span class="san${lastWhite ? ' current' : ''}">${white}</span>`
      + `<span class="san${lastBlack ? ' current' : ''}">${black}</span></li>`,
    );
  }
  els.moves.innerHTML = rows.join('');
  els.moves.scrollTop = els.moves.scrollHeight;
}

function refresh() {
  renderBoard();
  renderStatus();
  renderMoves();

  if (state.game.isGameOver()) {
    state.over = true;
    return;
  }
  state.over = false;
  if (state.game.turn() !== state.playerColor) engineTurn();
}

/* -------------------------------------------------------------------- moves */

function selectSquare(square) {
  state.selected = square;
  state.targets.clear();
  for (const move of state.game.moves({ square, verbose: true })) {
    if (!state.targets.has(move.to)) state.targets.set(move.to, []);
    state.targets.get(move.to).push(move);
  }
  renderBoard();
}

function clearSelection() {
  state.selected = null;
  state.targets.clear();
}

function commitMove(move) {
  try {
    state.game.move({ from: move.from, to: move.to, promotion: move.promotion });
  } catch (err) {
    console.error('rejected move', move, err);
    return;
  }
  state.lastMove = { from: move.from, to: move.to };
  clearSelection();
  hidePromotion();
  refresh();
}

function playTo(square) {
  const options = state.targets.get(square);
  if (!options || !options.length) return;
  if (options.length > 1 && options[0].promotion) {
    askPromotion(options);
    return;
  }
  commitMove(options[0]);
}

function onSquareClick(square) {
  if (state.over || state.thinking) return;
  if (state.game.turn() !== state.playerColor) return;

  if (state.selected && state.targets.has(square)) {
    playTo(square);
    return;
  }

  const piece = pieceMap()[square];
  if (piece && piece.color === state.playerColor) {
    selectSquare(square);
    return;
  }

  if (state.selected) {
    clearSelection();
    renderBoard();
  }
}

/* --------------------------------------------------------------- promotion */

function askPromotion(options) {
  const color = state.playerColor;
  els.promotion.hidden = false;
  els.promotion.innerHTML = `
    <div class="promo-card" role="dialog" aria-label="Choose a piece to promote to">
      <p>Promote to</p>
      <div class="promo-choices">
        ${['q', 'r', 'b', 'n'].map((type) => (
    `<button type="button" data-promo="${type}" aria-label="${PIECE_NAME[type]}">${pieceMarkup(type, color)}</button>`
  )).join('')}
      </div>
      <button type="button" class="promo-cancel">Cancel</button>
    </div>`;

  for (const button of els.promotion.querySelectorAll('[data-promo]')) {
    button.addEventListener('click', () => {
      const move = options.find((option) => option.promotion === button.dataset.promo);
      if (move) commitMove(move);
    });
  }
  els.promotion.querySelector('.promo-cancel').addEventListener('click', () => {
    hidePromotion();
    clearSelection();
    renderBoard();
  });
}

function hidePromotion() {
  els.promotion.hidden = true;
  els.promotion.innerHTML = '';
}

/* ------------------------------------------------------------- engine moves */

async function engineTurn() {
  if (state.thinking || state.over) return;
  const generation = state.generation;
  const level = LEVELS[els.level.value] || LEVELS.medium;

  state.thinking = true;
  renderStatus();

  let result = null;
  try {
    result = await engine.think(state.game.fen(), level);
  } catch (err) {
    console.error('engine failed', err);
  }

  if (generation !== state.generation) return; // a new game started while thinking
  state.thinking = false;

  if (!result || !result.bestMove) {
    renderStatus();
    return;
  }

  try {
    const played = state.game.move({
      from: result.bestMove.from,
      to: result.bestMove.to,
      promotion: result.bestMove.promotion,
    });
    state.lastEngine = result;
    state.lastEngineSan = played.san;
    state.lastMove = { from: result.bestMove.from, to: result.bestMove.to };
  } catch (err) {
    console.error('engine move rejected by chess.js', result.bestMove, err);
    renderStatus();
    return;
  }

  refresh();
}

/* ----------------------------------------------------------------- controls */

function newGame() {
  state.generation++;
  state.game = new Chess();
  state.playerColor = els.side.value;
  state.flipped = state.playerColor === 'b';
  clearSelection();
  state.lastMove = null;
  state.lastEngine = null;
  state.lastEngineSan = '';
  state.thinking = false;
  state.over = false;
  hidePromotion();
  refresh();
}

function undo() {
  if (state.thinking) return;
  const game = state.game;
  if (!game.history().length) return;

  state.generation++;
  game.undo();
  if (game.history().length && game.turn() !== state.playerColor) game.undo();

  const last = game.history({ verbose: true }).pop();
  state.lastMove = last ? { from: last.from, to: last.to } : null;
  state.lastEngine = null;
  state.over = false;
  clearSelection();
  hidePromotion();
  refresh();
}

/* -------------------------------------------------------------------- wiring */

els.board.addEventListener('click', (event) => {
  const cell = event.target.closest('.square');
  if (cell) onSquareClick(cell.dataset.square);
});

els.newGame.addEventListener('click', newGame);
els.undo.addEventListener('click', undo);
els.flip.addEventListener('click', () => {
  state.flipped = !state.flipped;
  renderBoard();
});
els.side.addEventListener('change', newGame);

document.addEventListener('keydown', (event) => {
  if (event.key === 'u' || event.key === 'U') undo();
  if (event.key === 'n' || event.key === 'N') newGame();
});

newGame();
