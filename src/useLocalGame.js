import { useCallback, useEffect, useRef, useState } from 'react';
import { DIRECTIONS } from './graph.js';
import { createGame, tick, tryMove, TICK_MS } from './engine.js';

const ALL_DIRS = Object.keys(DIRECTIONS);
const SOLO_SEATS = Object.fromEntries(ALL_DIRS.map((d) => [d, { name: 'You' }]));

// Single-player game that runs entirely in the browser. Exposes the same interface as
// useRoom (the online game), except the player owns all four directions.
export function useLocalGame() {
  const [game, setGame] = useState(() => createGame(1));
  const [lastPress, setLastPress] = useState(null);
  const gameRef = useRef(game);

  const update = (next) => {
    gameRef.current = next; // so a second key press sees it before React re-renders
    setGame(next);
  };

  // Same loop the server runs: finish moves, move the dog, check for a catch.
  useEffect(() => {
    const id = setInterval(() => {
      const next = tick(gameRef.current, Date.now());
      if (next !== gameRef.current) update(next);
    }, TICK_MS);
    return () => clearInterval(id);
  }, []);

  const move = useCallback((dir) => {
    const next = tryMove(gameRef.current, dir, Date.now());
    setLastPress({ dir, ok: Boolean(next), name: 'You', at: Date.now() });
    if (next) update(next);
  }, []);

  const reset = useCallback(() => update(createGame(gameRef.current.round + 1)), []);

  return {
    state: { ...game, room: null, seats: SOLO_SEATS, players: 1 },
    you: null,
    myDirs: ALL_DIRS,
    connected: true,
    lastPress,
    serverNow: Date.now,
    move,
    reset,
    takeSeat: () => {},
  };
}
