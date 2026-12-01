import { useCallback, useEffect, useRef, useState } from 'react';
import { DIRECTIONS, movesFrom, pathLength, randomChallenge } from './graph.js';
import { SPEED } from './constants.js';

const ALL_DIRS = Object.keys(DIRECTIONS);

function freshState(round) {
  const challenge = randomChallenge();
  return {
    room: null,
    round,
    challenge,
    current: challenge.start,
    steps: 0,
    trail: [],
    startedAt: null,
    finishedAt: null,
    moving: null,
    seats: Object.fromEntries(ALL_DIRS.map((d) => [d, { name: 'You' }])),
    players: 1,
  };
}

// Single-player game that runs entirely in the browser. Exposes the same interface as
// useRoom (the online game), except the player owns all four directions.
export function useLocalGame() {
  const [state, setState] = useState(() => freshState(1));
  const [lastPress, setLastPress] = useState(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const move = useCallback((dir) => {
    const s = stateRef.current;
    const won = s.current === s.challenge.target && !s.moving;
    const step = !s.moving && !won ? movesFrom(s.current)[dir] : null;
    setLastPress({ dir, ok: Boolean(step), name: 'You', at: Date.now() });
    if (!step) return;

    const now = Date.now();
    const duration = (pathLength(step.points) / SPEED) * 1000;
    const next = {
      ...s,
      startedAt: s.startedAt ?? now,
      moving: { dir, edge: step.edge, to: step.to, points: step.points, startedAt: now, duration },
    };
    stateRef.current = next; // block a second press before React re-renders
    setState(next);

    timerRef.current = setTimeout(() => {
      setState((cur) => {
        const arrived = {
          ...cur,
          current: step.to,
          steps: cur.steps + 1,
          trail: cur.trail.includes(step.edge) ? cur.trail : [...cur.trail, step.edge],
          moving: null,
        };
        if (arrived.current === arrived.challenge.target) arrived.finishedAt = Date.now();
        return arrived;
      });
    }, duration);
  }, []);

  const reset = useCallback(() => {
    clearTimeout(timerRef.current);
    setState((cur) => freshState(cur.round + 1));
  }, []);

  return {
    state,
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
