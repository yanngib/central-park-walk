// Game rules shared by the solo game (browser) and the online game server.
// Pure functions: they take a game state and a time, and return a new state
// (or the same object when nothing changed).
import { hopsFrom, movesFrom, neighborsOf, pathLength, pointAt, randomChallenge, vertices } from './graph.js';
import { SPEED } from './constants.js';

// How often the dog starts a new hop: players pick a level before a round starts.
export const DOG_LEVELS = [
  { label: 'Easy', ms: 3000 },
  { label: 'Intermediate', ms: 2000 },
  { label: 'Hard', ms: 1500 },
];
export const DOG_HOP_DEFAULT_MS = 3000;
export const DOG_SPEED = 120; // map units per second...
export const DOG_MAX_HOP_MS = 1600; // ...but a hop never lasts longer than this
export const CATCH_RADIUS = 9; // map units between runner and dog that count as a catch
export const TICK_MS = 30; // how often callers should run tick()

const vertexById = new Map(vertices.map((v) => [v.id, v]));

export function createGame(round = 1, dogEveryMs = DOG_HOP_DEFAULT_MS) {
  const challenge = randomChallenge();
  return {
    round,
    challenge,
    dogEveryMs, // the dog starts a new hop this often
    current: challenge.start, // runner's crossroad (or the one it left, while moving)
    moving: null, // runner's move in progress
    steps: 0,
    trail: [],
    startedAt: null,
    finishedAt: null,
    dog: { current: challenge.target, moving: null, nextHopAt: null },
    caughtAt: null, // { walker: {x,y}, dog: {x,y} } where they met
  };
}

function travel(points, now, extra = {}) {
  const length = pathLength(points);
  return { points, length, startedAt: now, ...extra };
}

// Where something (runner or dog) is at time `now`: { current, moving }.
export function positionOf(entity, now) {
  const m = entity.moving;
  if (!m) return vertexById.get(entity.current);
  const t = Math.min(1, Math.max(0, (now - m.startedAt) / m.duration));
  return pointAt(m.points, m.length * t);
}

// A point slightly ahead on the current move, for facing left/right.
export function headingOf(entity, now) {
  const m = entity.moving;
  if (!m) return null;
  const t = Math.min(1, Math.max(0, (now - m.startedAt) / m.duration));
  const here = pointAt(m.points, m.length * t);
  const ahead = pointAt(m.points, Math.min(m.length, m.length * t + 3));
  return ahead.x - here.x;
}

// The dog flees: it picks a random path that takes it further (in paths) from the runner,
// measured from the crossroad the runner is at or heading to. If none does, it takes one
// that keeps the same distance; if every path leads closer (cornered), it stays put.
function fleeingStep(game) {
  const runnerNode = game.moving ? game.moving.to : game.current;
  const dist = hopsFrom(runnerNode);
  const here = dist.get(game.dog.current) ?? 0;
  const options = neighborsOf(game.dog.current);
  const away = options.filter((o) => (dist.get(o.to) ?? 0) > here);
  const level = options.filter((o) => (dist.get(o.to) ?? 0) === here);
  const pool = away.length ? away : level;
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

// Change how often the dog runs. Only allowed while the clock isn't running (before the
// first move, or once the dog is caught, so it applies to the next round). Returns the new
// state, or null if that's not possible.
// True while the clock runs: room settings can't change then.
export function isRunning(game) {
  return game.startedAt !== null && !game.caughtAt;
}

export function setDogEvery(game, ms) {
  if (!DOG_LEVELS.some((l) => l.ms === ms)) return null;
  if (isRunning(game)) return null;
  if (game.dogEveryMs === ms) return null;
  return { ...game, dogEveryMs: ms };
}

// Runner tries to move in `dir`. Returns the new state, or null if that's not possible.
export function tryMove(game, dir, now) {
  if (game.caughtAt || game.moving) return null;
  const step = movesFrom(game.current)[dir];
  if (!step) return null;
  const moving = travel(step.points, now, { dir, edge: step.edge, to: step.to });
  moving.duration = (moving.length / SPEED) * 1000;
  const firstMove = game.startedAt === null;
  return {
    ...game,
    moving,
    startedAt: firstMove ? now : game.startedAt,
    // The dog starts running away once the clock starts.
    dog: firstMove ? { ...game.dog, nextHopAt: now + game.dogEveryMs } : game.dog,
  };
}

// Advance the game to time `now`: finish moves, start the dog's next hop, check for a catch.
export function tick(game, now) {
  if (game.caughtAt) return game;
  let next = game;
  const edit = (patch) => {
    next = { ...next, ...patch };
  };

  // Runner arrives at the next crossroad.
  const m = next.moving;
  if (m && now >= m.startedAt + m.duration) {
    edit({
      current: m.to,
      moving: null,
      steps: next.steps + 1,
      trail: next.trail.includes(m.edge) ? next.trail : [...next.trail, m.edge],
    });
  }

  // Dog arrives, then (if it's time) runs away along a path that increases its distance.
  let dog = next.dog;
  if (dog.moving && now >= dog.moving.startedAt + dog.moving.duration) {
    dog = { ...dog, current: dog.moving.to, moving: null };
  }
  if (!dog.moving && dog.nextHopAt !== null && now >= dog.nextHopAt) {
    const pick = fleeingStep({ ...next, dog });
    const due = dog.nextHopAt + next.dogEveryMs;
    const nextHopAt = due > now ? due : now + next.dogEveryMs;
    if (pick) {
      const moving = travel(pick.points, now, { to: pick.to });
      moving.duration = Math.min((moving.length / DOG_SPEED) * 1000, DOG_MAX_HOP_MS);
      dog = { ...dog, moving, nextHopAt };
    } else {
      dog = { ...dog, nextHopAt }; // cornered: wait for the next chance
    }
  }
  if (dog !== next.dog) edit({ dog });

  // Caught? (only once the game has started)
  if (next.startedAt !== null) {
    const w = positionOf(next, now);
    const d = positionOf(next.dog, now);
    if (Math.hypot(w.x - d.x, w.y - d.y) <= CATCH_RADIUS) {
      edit({
        caughtAt: { walker: { x: w.x, y: w.y }, dog: { x: d.x, y: d.y } },
        finishedAt: now,
        moving: null,
        dog: { ...next.dog, moving: null, nextHopAt: null },
      });
    }
  }
  return next;
}
