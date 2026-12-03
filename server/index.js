// Multiplayer game server: one authoritative game per room, synced over WebSocket.
// Each of the 4 seats (up/down/left/right) may only move the walker in its own direction.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { DIRECTIONS } from '../src/graph.js';
import { createGame, setDogEvery, tick, tryMove, TICK_MS } from '../src/engine.js';

const PORT = Number(process.env.PORT) || 3001;
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const SEATS = Object.keys(DIRECTIONS);
const MAX_NAME = 20;
// Comma-separated list of sites allowed to connect, e.g. https://my-game.vercel.app
// Unset = allow any origin (fine for local dev).
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

function originAllowed(origin) {
  if (ALLOWED_ORIGINS.length === 0) return true;
  return ALLOWED_ORIGINS.some((allowed) =>
    allowed.startsWith('*.') ? origin?.endsWith(allowed.slice(1)) : origin === allowed
  );
}

const rooms = new Map();

function getRoom(code) {
  let room = rooms.get(code);
  if (!room) {
    room = {
      code,
      clients: new Set(),
      seats: Object.fromEntries(SEATS.map((s) => [s, null])), // seat -> ws
      game: createGame(1),
      ticker: null,
    };
    // Advance moves and the dog; tell everyone whenever something happens.
    room.ticker = setInterval(() => {
      const next = tick(room.game, Date.now());
      if (next !== room.game) {
        room.game = next;
        broadcastState(room);
      }
    }, TICK_MS);
    rooms.set(code, room);
  }
  return room;
}

function snapshot(room) {
  return {
    room: room.code,
    ...room.game,
    seats: Object.fromEntries(SEATS.map((s) => [s, room.seats[s] ? { name: room.seats[s].name } : null])),
    players: room.clients.size,
  };
}

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function broadcastState(room) {
  const state = snapshot(room);
  for (const ws of room.clients) send(ws, { type: 'state', serverNow: Date.now(), you: ws.seat, state });
}

function broadcastEvent(room, event) {
  for (const ws of room.clients) send(ws, { type: 'event', ...event });
}

function handleMove(room, ws) {
  const dir = ws.seat;
  if (!dir) return;
  const next = tryMove(room.game, dir, Date.now());
  broadcastEvent(room, { event: 'press', dir, ok: Boolean(next), name: ws.name });
  if (!next) return;
  room.game = next;
  broadcastState(room);
}

function handleReset(room) {
  room.game = createGame(room.game.round + 1, room.game.dogEveryMs);
  broadcastState(room);
}

function handleDogEvery(room, ms) {
  const next = setDogEvery(room.game, ms);
  if (!next) return;
  room.game = next;
  broadcastState(room);
}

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

function leaveRoom(ws) {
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

function cleanName(name) {
  return String(name ?? '').trim().slice(0, MAX_NAME) || 'Player';
}

function cleanRoomCode(code) {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

// --- HTTP: serve the built client (npm start); in dev, Vite serves it and proxies /ws here.
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end(`ok ${rooms.size} rooms`);
    return;
  }
  let file = path.normalize(path.join(DIST, urlPath));
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end();
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not built yet: run `npm run build`, or use `npm run dev`.');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' }).end(data);
  });
});

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 4096,
  verifyClient: ({ origin }) => originAllowed(origin),
});

// Heartbeat: some proxies (e.g. Render's) don't pass a browser's disconnect on to us,
// and may even answer pings for a vanished client. So: drop clients that miss a ping,
// and also clients that sent nothing for CLIENT_TIMEOUT_MS (the page sends 'hb' every 10s;
// the long window allows for browsers throttling timers in background tabs).
const HEARTBEAT_MS = 10_000;
const CLIENT_TIMEOUT_MS = Number(process.env.CLIENT_TIMEOUT_MS) || 90_000;
const heartbeat = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    if (!ws.isAlive || now - ws.lastSeen > CLIENT_TIMEOUT_MS) {
      leaveRoom(ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);
wss.on('close', () => clearInterval(heartbeat));

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.lastSeen = Date.now();
  ws.on('pong', () => {
    ws.isAlive = true;
  });
  ws.room = null;
  ws.seat = null;
  ws.name = 'Player';

  ws.on('message', (data) => {
    ws.lastSeen = Date.now();
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg.type === 'join') {
      const code = cleanRoomCode(msg.room);
      if (!code) return send(ws, { type: 'error', message: 'Invalid room code' });
      leaveRoom(ws);
      ws.name = cleanName(msg.name);
      ws.room = getRoom(code);
      ws.room.clients.add(ws);
      // Take the requested seat, else the first free one (or stay a spectator if full).
      if (!takeSeat(ws, msg.seat)) {
        const free = SEATS.find((s) => !ws.room.seats[s]);
        if (free) takeSeat(ws, free);
      }
      broadcastState(ws.room);
      return;
    }
    if (msg.type === 'leave') {
      leaveRoom(ws);
      ws.close();
      return;
    }
    const room = ws.room;
    if (!room) return;
    switch (msg.type) {
      case 'seat':
        if (msg.seat === null) freeSeat(ws);
        else takeSeat(ws, msg.seat);
        broadcastState(room);
        break;
      case 'move':
        handleMove(room, ws);
        break;
      case 'reset':
        handleReset(room);
        break;
      case 'dogEvery':
        handleDogEvery(room, msg.ms);
        break;
    }
  });

  ws.on('close', () => leaveRoom(ws));
});

server.listen(PORT, () => {
  console.log(`Game server listening on http://localhost:${PORT} (WebSocket at /ws)`);
});
