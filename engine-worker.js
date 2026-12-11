/*
 * engine-worker.js - runs the search off the main thread so the board stays
 * responsive while the engine thinks. Falls back to the main thread (see
 * game.js) if a worker cannot be started, for example when the page is opened
 * straight from the file system.
 */
import { search } from './engine.js';

self.onmessage = (event) => {
  const { id, fen, options } = event.data;
  const result = search(fen, options);
  self.postMessage({ id, ...result });
};
