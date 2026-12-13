// User activity log: one JSON object per line, e.g.
//   {"t":"2026-12-13T10:00:00.000Z","app":"cpc","event":"join","mode":"online","name":"Ann","animal":"cat",
//    "room":"ABCD","playerCount":4,"seated":2,"dogEveryMs":2000,"level":"Intermediate","session":"k3f9x2","seat":"up",...}
// Every line says, when known, the player's name, the animal they chase (each player picks
// dog or cat for their own screen), the room, the game's player count (2 or 4; 1 solo),
// how many seats are taken and the level: how often the dog moves (dogEveryMs) and its name.
// Written to stdout (where hosts such as Render collect logs) and, if ACTIVITY_LOG_FILE is
// set, appended to that file too. Set ACTIVITY_LOG=off to turn it off.
//
// Also sent to PostHog when POSTHOG_KEY is set, as Dicoloco and Fotoloco do (same project:
// events are told apart by `app`). PostHog's person is the player's browser (`player`, an id the
// page keeps in localStorage), or the connection when the page didn't send one. The player's IP
// is on the log lines (`ip`) and goes to PostHog as `$ip`, so PostHog can locate them.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { DOG_LEVELS } from '../src/engine.js';

const APP = 'cpc'; // app name, on every event
const enabled = process.env.ACTIVITY_LOG !== 'off';
const file = process.env.ACTIVITY_LOG_FILE
  ? fs.createWriteStream(process.env.ACTIVITY_LOG_FILE, { flags: 'a' })
  : null;
file?.on('error', (err) => console.error(`Activity log file: ${err.message}`));

const POSTHOG_KEY = process.env.POSTHOG_KEY ?? '';
const POSTHOG_HOST = (process.env.POSTHOG_HOST || 'https://us.i.posthog.com').replace(/\/$/, '');

export const newSessionId = () => crypto.randomBytes(4).toString('hex');

// The browser's own anonymous id (kept in localStorage), for telling returning players apart.
export const cleanPlayerId = (id) => (/^[A-Za-z0-9-]{8,64}$/.test(id ?? '') ? id : null);

// The client's own IP, past the proxy in front of the server (Render's).
export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || null;
}

// `uuid`, when given, lets PostHog drop a second copy of the same event.
function sendToPostHog(event, distinctId, timestamp, uuid, properties) {
  fetch(`${POSTHOG_HOST}/capture/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: POSTHOG_KEY, event, distinct_id: distinctId, timestamp, ...known({ uuid }), properties }),
    signal: AbortSignal.timeout(5000),
  })
    .then((res) => {
      if (!res.ok) console.error(`PostHog capture failed: HTTP ${res.status}`);
    })
    .catch((err) => console.error(`PostHog capture failed: ${err.message}`));
}

export const ANIMALS = ['dog', 'cat'];
export const cleanAnimal = (kind) => (ANIMALS.includes(kind) ? kind : null);

// One of the game's levels (how often the dog moves, in ms), or null.
export const cleanDogEvery = (ms) => (DOG_LEVELS.some((l) => l.ms === ms) ? ms : null);
const levelName = (ms) => DOG_LEVELS.find((l) => l.ms === ms)?.label;

// Drops the keys whose value is null or undefined.
const known = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v != null));

// `who` is the client the event is about (or that caused it): its player id, session, IP and
// device (device_type, browser, os), name, animal, room (online) and level (dogEveryMs, solo). `posthog: false` keeps the event to the log lines.
// `at` is when it happened, if earlier than now (solo events kept while offline), and `id` the
// event's own id, so a copy sent twice counts once in PostHog.
export function logActivity(event, eventFields = {}, who = null, { posthog = true, at = null, id = null } = {}) {
  const t = new Date(at ?? Date.now()).toISOString();
  const room = who?.room;
  const context = known({
    name: who?.name,
    animal: who?.animal,
    room: room?.code,
    playerCount: room?.playerCount,
    seated: room?.seats.filter((s) => s.ws).length,
    dogEveryMs: who?.dogEveryMs ?? room?.game?.dogEveryMs,
  });
  // Solo games' events say mode "solo"; the event's own fields win over the context.
  const fields = { mode: 'online', ...context, ...eventFields };
  fields.level = levelName(fields.dogEveryMs) ?? fields.level; // e.g. "Hard", next to its dogEveryMs
  const device = known({ device_type: who?.deviceType, browser: who?.browser, os: who?.os });
  if (enabled) {
    const line = JSON.stringify({ t, app: APP, event, ...fields, ...device, ...known({ ip: who?.ip, id }) });
    console.log(line);
    file?.write(`${line}\n`);
  }
  if (POSTHOG_KEY && who && posthog) {
    const { session: _, ...rest } = fields; // sent as session_id, as Dicoloco and Fotoloco do
    sendToPostHog(event, who.player ?? who.session, t, id, {
      app: APP,
      ...rest,
      ...device,
      session_id: who.session,
      ...(who.ip ? { $ip: who.ip } : {}),
    });
  }
}
