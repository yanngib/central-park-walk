import { useCallback, useEffect, useRef, useState } from 'react';
import { DIRECTIONS } from './graph.js';
import { createGame, setDogEvery, tick, tryMove, DOG_HOP_DEFAULT_MS, DOG_LEVELS, TICK_MS } from './engine.js';

const ALL_DIRS = Object.keys(DIRECTIONS);
const SOLO_SEATS = [{ id: 'solo', dirs: ALL_DIRS, name: 'You' }];

// The solo level is remembered between visits (online, the room's level is shared instead).
function loadDogEvery() {
  try {
    const ms = Number(localStorage.getItem('cp-solo-dog-every'));
    return DOG_LEVELS.some((l) => l.ms === ms) ? ms : DOG_HOP_DEFAULT_MS;
  } catch {
    return DOG_HOP_DEFAULT_MS;
  }
}

function saveDogEvery(ms) {
  try {
    localStorage.setItem('cp-solo-dog-every', String(ms));
  } catch {
    /* storage unavailable */
  }
}

// Single-player game that runs entirely in the browser. Exposes the same interface as
// useRoom (the online game), except the player owns all four directions.
export function useLocalGame() {
  const [game, setGame] = useState(() => createGame(1, loadDogEvery()));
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

  const reset = useCallback(() => {
    const g = gameRef.current;
    update(createGame(g.round + 1, g.dogEveryMs));
  }, []);

  const changeDogEvery = useCallback((ms) => {
    const next = setDogEvery(gameRef.current, ms);
    if (!next) return;
    update(next);
    saveDogEvery(ms);
  }, []);

  return {
    state: { ...game, room: null, playerCount: 1, seats: SOLO_SEATS, players: 1 },
    you: null,
    myDirs: ALL_DIRS,
    connected: true,
    lastPress,
    serverNow: Date.now,
    move,
    reset,
    setDogEvery: changeDogEvery,
    takeSeat: () => {},
    setPlayerCount: () => {},
  };
}
