// Where the game server is, and who this browser is to it.
import { deviceType } from './device.js';

// Game server address: VITE_WS_URL when the app is hosted apart from the server
// (e.g. app on Vercel, server on Render), otherwise the same host under /ws.
export function gameServerUrl() {
  const configured = import.meta.env.VITE_WS_URL;
  if (configured) return configured;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

// The game server's HTTP address for activity events (wss://host/ws -> https://host/activity).
function activityUrl() {
  const url = new URL(gameServerUrl());
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
  url.pathname = '/activity';
  return url.href;
}

// This browser's anonymous id, so the game server's analytics can tell returning players apart.
export function playerId() {
  try {
    let id = localStorage.getItem('cp-player-id');
    if (!id) {
      // randomUUID needs https (or localhost): opened over plain http on a LAN, fall back.
      id = crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem('cp-player-id', id);
    }
    return id;
  } catch {
    return null; // storage unavailable: the server falls back to the session
  }
}

// --- Solo games' events ----------------------------------------------------
// Solo games run in the browser, so the page reports their events (online games are reported
// by the server itself). They wait in a queue kept in localStorage until the server has them:
// events made offline are sent once the connection is back, even on a later visit. Each has
// its own id, so if one is ever sent twice, PostHog counts it once. Failures never reach the game.

const QUEUE_KEY = 'cp-solo-events';
const MAX_QUEUED = 500; // the oldest go first past this
const BATCH = 100; // events per request (the server's limit)

function loadQueue() {
  try {
    const queue = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]');
    return Array.isArray(queue) ? queue : [];
  } catch {
    return [];
  }
}

function saveQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUED)));
  } catch {
    /* storage full or unavailable: these events are lost */
  }
}

const removeSent = (ids) => saveQueue(loadQueue().filter((e) => !ids.has(e.id)));

// A UUID (PostHog takes it as the event's id); randomUUID needs https, so a fallback.
function eventId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const batchBody = (events) => JSON.stringify({ player: playerId(), device: deviceType, events });

let sending = false;

// Send what's waiting, a batch at a time. An event leaves the queue once the server answered
// (a refusal too: it would never be taken); offline or a server error, it stays for later.
export async function sendQueuedSolo() {
  if (sending || !navigator.onLine) return;
  sending = true;
  try {
    for (;;) {
      const batch = loadQueue().slice(0, BATCH);
      if (!batch.length) return;
      const res = await fetch(activityUrl(), { method: 'POST', body: batchBody(batch), keepalive: true });
      if (res.status >= 500) return;
      removeSent(new Set(batch.map((e) => e.id)));
    }
  } catch {
    /* offline, or the server is unreachable: try again later */
  } finally {
    sending = false;
  }
}

// The page is closing: hand what's waiting to the browser, which sends it even after the page
// is gone (but can't say if it arrived: if it didn't, those events are lost).
function sendQueuedOnLeave() {
  const queue = loadQueue();
  if (!queue.length || !navigator.onLine || !navigator.sendBeacon) return;
  const batch = queue.slice(0, BATCH);
  try {
    if (navigator.sendBeacon(activityUrl(), batchBody(batch))) removeSent(new Set(batch.map((e) => e.id)));
  } catch {
    /* keep them for the next visit */
  }
}

// `who` is the player's name (if they gave one), the animal they chase and the level (dogEveryMs).
export function reportSolo(session, event, properties = {}, { leaving = false, who = {} } = {}) {
  const item = { id: eventId(), at: Date.now(), session, event, properties, ...who };
  saveQueue([...loadQueue(), item]);
  if (leaving) sendQueuedOnLeave();
  else sendQueuedSolo();
}

// Send what earlier visits left (opening the page) and what waited for the connection.
if (typeof window !== 'undefined') {
  window.addEventListener('online', sendQueuedSolo);
  sendQueuedSolo();
}
