// Rooms: one authoritative game per room code, plus who sits in each of the 4 seats.
// Each seat (up/down/left/right) may only move the walker in its own direction.
import { DIRECTIONS } from '../src/graph.js';
import { createGame, setDogEvery, tick, tryMove, TICK_MS } from '../src/engine.js';

export const SEATS = Object.keys(DIRECTIONS);

const rooms = new Map();

export const roomCount = () => rooms.size;

export function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function snapshot(room) {
  return {
    room: room.code,
    ...room.game,
    seats: Object.fromEntries(SEATS.map((s) => [s, room.seats[s] ? { name: room.seats[s].name } : null])),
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
    seats: Object.fromEntries(SEATS.map((s) => [s, null])), // seat -> ws
    game: createGame(1),
    ticker: null,
  };
  // Advance moves and the dog; tell everyone whenever something happens.
  room.ticker = setInterval(() => applyGame(room, tick(room.game, Date.now())), TICK_MS);
  rooms.set(code, room);
  return room;
}

// --- Seats -----------------------------------------------------------------

function freeSeat(ws) {
  const room = ws.room;
  if (room && ws.seat && room.seats[ws.seat] === ws) room.seats[ws.seat] = null;
  ws.seat = null;
}

function takeSeat(ws, seat) {
  const room = ws.room;
  if (!SEATS.includes(seat) || (room.seats[seat] && room.seats[seat] !== ws)) return false;
  freeSeat(ws);
  room.seats[seat] = ws;
  ws.seat = seat;
  return true;
}

// --- Joining and leaving ---------------------------------------------------

// Take the requested seat, else the first free one (or stay a spectator if full).
export function joinRoom(ws, code, name, seat) {
  leaveRoom(ws);
  ws.name = name;
  ws.room = getRoom(code);
  ws.room.clients.add(ws);
  if (!takeSeat(ws, seat)) {
    const free = SEATS.find((s) => !ws.room.seats[s]);
    if (free) takeSeat(ws, free);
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

export function move(ws) {
  const dir = ws.seat;
  if (!dir) return;
  const room = ws.room;
  const next = tryMove(room.game, dir, Date.now());
  broadcastEvent(room, { event: 'press', dir, ok: Boolean(next), name: ws.name });
  applyGame(room, next);
}

export function reset(ws) {
  const { game } = ws.room;
  applyGame(ws.room, createGame(game.round + 1, game.dogEveryMs));
}

export function changeDogEvery(ws, ms) {
  applyGame(ws.room, setDogEvery(ws.room.game, ms));
}
