// Multiplayer game server: serves the client over HTTP and syncs rooms over WebSocket (/ws).
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { changeAnimal, changeDogEvery, changePlayerCount, changeSeat, joinRoom, leaveRoom, move, reset, roomCount, send } from './rooms.js';
import { staticHandler } from './static.js';
import { cleanAnimal, cleanPlayerId, clientIp, logActivity, newSessionId } from './activity.js';
import { handleSoloActivity } from './soloActivity.js';
import { browserAndOs, cleanDeviceType } from './device.js';

const PORT = Number(process.env.PORT) || 3001;
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const MAX_NAME = 20;
// Comma-separated list of sites allowed to connect, e.g. https://my-game.vercel.app
// Unset = allow any origin (fine for local dev).
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

// Heartbeat: some proxies (e.g. Render's) don't pass a browser's disconnect on to us,
// and may even answer pings for a vanished client. So: drop clients that miss a ping,
// and also clients that sent nothing for CLIENT_TIMEOUT_MS (the page sends 'hb' every 10s;
// the long window allows for browsers throttling timers in background tabs).
const HEARTBEAT_MS = 10_000;
const CLIENT_TIMEOUT_MS = Number(process.env.CLIENT_TIMEOUT_MS) || 90_000;

function originAllowed(origin) {
  if (ALLOWED_ORIGINS.length === 0) return true;
  return ALLOWED_ORIGINS.some((allowed) =>
    allowed.startsWith('*.') ? origin?.endsWith(allowed.slice(1)) : origin === allowed
  );
}

const cleanName = (name) => String(name ?? '').trim().slice(0, MAX_NAME) || 'Player';
const cleanRoomCode = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

// Messages that need the client to be in a room.
const roomHandlers = {
  seat: (ws, msg) => changeSeat(ws, msg.seat),
  move: (ws, msg) => move(ws, msg.dir),
  reset: (ws) => reset(ws),
  dogEvery: (ws, msg) => changeDogEvery(ws, msg.ms),
  players: (ws, msg) => changePlayerCount(ws, msg.count),
  animal: (ws, msg) => changeAnimal(ws, cleanAnimal(msg.animal)),
};

function handleMessage(ws, msg) {
  switch (msg.type) {
    case 'join': {
      const code = cleanRoomCode(msg.room);
      if (!code) return send(ws, { type: 'error', message: 'Invalid room code' });
      ws.player = cleanPlayerId(msg.player) ?? ws.player;
      ws.deviceType = cleanDeviceType(msg.device) ?? ws.deviceType;
      ws.animal = cleanAnimal(msg.animal) ?? ws.animal;
      joinRoom(ws, code, cleanName(msg.name), msg.seat);
      return;
    }
    case 'leave':
      ws.endReason = 'left';
      leaveRoom(ws);
      ws.close();
      return;
    default:
      if (ws.room && Object.hasOwn(roomHandlers, msg.type)) roomHandlers[msg.type](ws, msg);
  }
}

const serveStatic = staticHandler(DIST, { health: () => `ok ${roomCount()} rooms` });
const server = http.createServer((req, res) => {
  if (!handleSoloActivity(req, res, originAllowed)) serveStatic(req, res);
});

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 4096,
  verifyClient: ({ origin }) => originAllowed(origin),
});

const heartbeat = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    if (!ws.isAlive || now - ws.lastSeen > CLIENT_TIMEOUT_MS) {
      ws.endReason = 'timeout';
      leaveRoom(ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);
wss.on('close', () => clearInterval(heartbeat));

wss.on('connection', (ws, req) => {
  Object.assign(ws, {
    isAlive: true,
    lastSeen: Date.now(),
    room: null,
    seat: null,
    name: null, // sent with 'join'
    animal: null, // dog or cat: sent with 'join', and 'animal' when it changes
    session: newSessionId(),
    player: null, // the browser's id, sent with 'join'
    ip: clientIp(req),
    deviceType: null, // phone, tablet or desktop: sent with 'join'
    ...browserAndOs(req), // browser, os
    connectedAt: Date.now(),
    moves: 0, // accepted moves this connection
    blocked: 0, // moves refused (no path that way, or runner still moving)
  });
  // Not sent to PostHog: the player's id only arrives with 'join', just after.
  logActivity('connect', { session: ws.session, origin: req.headers.origin ?? null }, ws, { posthog: false });
  ws.on('pong', () => {
    ws.isAlive = true;
  });
  ws.on('message', (data) => {
    ws.lastSeen = Date.now();
    let msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg && typeof msg === 'object') handleMessage(ws, msg);
  });
  ws.on('close', () => {
    leaveRoom(ws);
    logActivity('disconnect', {
      session: ws.session,
      reason: ws.endReason ?? 'closed',
      durationMs: Date.now() - ws.connectedAt,
      moves: ws.moves,
      blocked: ws.blocked,
    }, ws);
  });
});

server.listen(PORT, () => {
  console.log(`Game server listening on http://localhost:${PORT} (WebSocket at /ws)`);
});
