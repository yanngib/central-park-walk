import { useCallback, useEffect, useRef, useState } from 'react';
import { DIRECTIONS } from './graph.js';
import { createGame, isRunning, setDogEvery, tick, tryMove, DOG_HOP_DEFAULT_MS, DOG_LEVELS, TICK_MS } from './engine.js';
import { reportSolo } from './gameServer.js';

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
// `name` (may be empty), `animal` (dog or cat) and the level go with the events reported.
export function useLocalGame(name, animal) {
  const [game, setGame] = useState(() => createGame(1, loadDogEvery()));
  const [lastPress, setLastPress] = useState(null);
  const gameRef = useRef(game);
  // Analytics for this solo game: one session from opening it to leaving it.
  const statsRef = useRef(null);
  if (!statsRef.current) {
    statsRef.current = {
      session: Math.random().toString(16).slice(2, 10),
      openedAt: Date.now(),
      rounds: 0, // rounds started
      caught: 0,
    };
  }
  const whoRef = useRef(null);
  whoRef.current = { ...(name ? { name } : {}), animal };
  const report = (event, properties, options) =>
    reportSolo(statsRef.current.session, event, properties, {
      ...options,
      who: { ...whoRef.current, dogEveryMs: gameRef.current.dogEveryMs },
    });

  // Switching animal mid-game (the first one goes with solo_start).
  const animalRef = useRef(animal);
  useEffect(() => {
    if (animalRef.current === animal) return;
    animalRef.current = animal;
    report('animal', {});
  }, [animal]);

  const update = (next) => {
    const prev = gameRef.current;
    gameRef.current = next; // so a second key press sees it before React re-renders
    setGame(next);
    // The moments a round's clock starts and stops, as the server logs them for online games.
    const round = { round: next.round, dogEveryMs: next.dogEveryMs };
    if (prev.startedAt === null && next.startedAt !== null) {
      statsRef.current.rounds++;
      report('round_start', round);
    }
    if (!prev.caughtAt && next.caughtAt) {
      statsRef.current.caught++;
      report('caught', { ...round, steps: next.steps, durationMs: next.finishedAt - next.startedAt });
    }
  };

  // Opening and leaving the solo game (closing the tab counts as leaving).
  useEffect(() => {
    const stats = statsRef.current;
    let ended = false;
    report('solo_start', { dogEveryMs: gameRef.current.dogEveryMs });
    const end = (leaving) => {
      if (ended) return;
      ended = true;
      const summary = { durationMs: Date.now() - stats.openedAt, rounds: stats.rounds, caught: stats.caught };
      report('solo_end', summary, { leaving });
    };
    const onPageHide = () => end(true); // the tab is closing: the page may be gone before a reply
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      end(false);
    };
  }, []);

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
    report('new_round', { round: g.round + 1, abandoned: isRunning(g) });
    update(createGame(g.round + 1, g.dogEveryMs));
  }, []);

  const changeDogEvery = useCallback((ms) => {
    const next = setDogEvery(gameRef.current, ms);
    if (!next) return;
    update(next);
    saveDogEvery(ms);
    report('level', { dogEveryMs: ms });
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
