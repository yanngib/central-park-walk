// Rooms: one authoritative game per room code, plus who sits in each seat.
// With 4 players each seat owns one direction; with 2 players the four directions
// are split at random into two pairs (re-split for every new challenge).
// A seat may only move the walker in its own directions.
import { DIRECTIONS } from '../src/graph.js';
import { createGame, isRunning, setDogEvery, tick, tryMove, TICK_MS } from '../src/engine.js';

const DIRS = Object.keys(DIRECTIONS);
const PLAYER_COUNTS = [2, 4];

const rooms = new Map();

export const roomCount = () => rooms.size;

export function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Which directions each seat owns, for `count` players.
function splitDirections(count) {
  if (count === 4) return DIRS.map((d) => [d]);
  const order = shuffled(DIRS);
  const byDirOrder = (a, b) => DIRS.indexOf(a) - DIRS.indexOf(b);
  return [order.slice(0, 2).sort(byDirOrder), order.slice(2).sort(byDirOrder)];
}

// Fresh seats for `count` players; the clients in `keep` sit down again in order
// (anyone left over becomes a spectator).
function reseat(room, count, keep = []) {
  room.playerCount = count;
  room.seats = splitDirections(count).map((dirs, i) => ({
    id: count === 4 ? dirs[0] : `p${i + 1}`,
    dirs,
    ws: null,
  }));
  for (const ws of keep) ws.seat = null;
  keep.slice(0, room.seats.length).forEach((ws, i) => {
    room.seats[i].ws = ws;
    ws.seat = room.seats[i].id;
  });
}

const seatOf = (ws) => ws.room?.seats.find((s) => s.id === ws.seat && s.ws === ws) ?? null;

function snapshot(room) {
  return {
    room: room.code,
    ...room.game,
    playerCount: room.playerCount,
    seats: room.seats.map(({ id, dirs, ws }) => ({ id, dirs, name: ws ? ws.name : null })),
    players: room.clients.size,
  };
}

function broadcastState(room) {
  const state = snapshot(room);
  const serverNow = Date.now();
  for (const ws of room.clients) send(ws, { type: 'state', serverNow, you: ws.seat, state });
}

function broadcastEvent(room, event) {
  for (const ws of room.clients) send(ws, { type: 'event', ...event });
}

// Replace the room's game with `next` (if there is one) and tell everyone.
function applyGame(room, next) {
  if (!next || next === room.game) return;
  room.game = next;
  broadcastState(room);
}

function getRoom(code) {
  let room = rooms.get(code);
  if (room) return room;
  room = {
    code,
    clients: new Set(),
    playerCount: 4,
    seats: [], // [{ id, dirs, ws }]
    game: createGame(1),
    ticker: null,
  };
  reseat(room, 4);
  // Advance moves and the dog; tell everyone whenever something happens.
  room.ticker = setInterval(() => applyGame(room, tick(room.game, Date.now())), TICK_MS);
  rooms.set(code, room);
  return room;
}

// --- Seats -----------------------------------------------------------------

function freeSeat(ws) {
  const seat = seatOf(ws);
  if (seat) seat.ws = null;
  ws.seat = null;
}

function takeSeat(ws, id) {
  const seat = ws.room.seats.find((s) => s.id === id);
  if (!seat || (seat.ws && seat.ws !== ws)) return false;
  freeSeat(ws);
  seat.ws = ws;
  ws.seat = id;
  return true;
}

const occupants = (room) => room.seats.map((s) => s.ws).filter(Boolean);

// --- Joining and leaving ---------------------------------------------------

// Take the requested seat, else the first free one (or stay a spectator if full).
export function joinRoom(ws, code, name, seat) {
  leaveRoom(ws);
  ws.name = name;
  ws.room = getRoom(code);
  ws.room.clients.add(ws);
  if (!takeSeat(ws, seat)) {
    const free = ws.room.seats.find((s) => !s.ws);
    if (free) takeSeat(ws, free.id);
  }
  broadcastState(ws.room);
}

export function leaveRoom(ws) {
  const room = ws.room;
  if (!room) return;
  freeSeat(ws);
  room.clients.delete(ws);
  ws.room = null;
  if (room.clients.size === 0) {
    clearInterval(room.ticker);
    rooms.delete(room.code);
  } else {
    broadcastState(room);
  }
}

// --- Actions from a seated (or spectating) client --------------------------

export function changeSeat(ws, seat) {
  if (seat === null) freeSeat(ws);
  else takeSeat(ws, seat);
  broadcastState(ws.room);
}

// `dir` must be one of the seat's directions (it may be left out when the seat has only one).
export function move(ws, dir) {
  const seat = seatOf(ws);
  if (!seat) return;
  dir ??= seat.dirs.length === 1 ? seat.dirs[0] : null;
  if (!seat.dirs.includes(dir)) return;
  const room = ws.room;
  const next = tryMove(room.game, dir, Date.now());
  broadcastEvent(room, { event: 'press', dir, ok: Boolean(next), name: ws.name });
  applyGame(room, next);
}

export function reset(ws) {
  const room = ws.room;
  const { game } = room;
  // A new challenge with 2 players also deals out a new split of the directions.
  if (room.playerCount === 2) reseat(room, 2, occupants(room));
  applyGame(room, createGame(game.round + 1, game.dogEveryMs));
}

// Switch between 2 and 4 players; only while the clock isn't running.
export function changePlayerCount(ws, count) {
  const room = ws.room;
  if (!PLAYER_COUNTS.includes(count) || count === room.playerCount || isRunning(room.game)) return;
  // Seated players keep playing first; spectators fill any extra seats.
  const spectators = [...room.clients].filter((c) => !c.seat);
  reseat(room, count, [...occupants(room), ...spectators]);
  broadcastState(room);
}

export function changeDogEvery(ws, ms) {
  applyGame(ws.room, setDogEvery(ws.room.game, ms));
}
