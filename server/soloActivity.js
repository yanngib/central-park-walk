// POST /activity: solo games run entirely in the browser, so the page reports their events
// here and they're logged like the online ones (with mode "solo"). Anyone can post, so only
// known events with known, sane properties get through.
// The page keeps the events it couldn't send (offline) and sends them later, in batches:
//   { player, device, events: [{ id, at, session, event, properties, name, animal, dogEveryMs }] }
// Each keeps its own time (`at`) and id (so PostHog counts a copy sent twice once). Pages from
// before batches send one event: { event, player, device, session, properties }.
import { clientIp, cleanAnimal, cleanDogEvery, cleanPlayerId, logActivity } from './activity.js';
import { browserAndOs, cleanDeviceType } from './device.js';

const MAX_BODY = 64 * 1024;
const MAX_EVENTS = 100; // per request
const MAX_AGE_MS = 30 * 24 * 3600 * 1000; // older kept events are dropped
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_NAME = 20;
const cleanName = (name) => (typeof name === 'string' ? name.trim().slice(0, MAX_NAME) || null : null);

const count = (v) => (Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v) : undefined);
const flag = (v) => (typeof v === 'boolean' ? v : undefined);

// Each event's allowed properties, and how to check them.
const EVENTS = {
  solo_start: { dogEveryMs: count },
  solo_end: { durationMs: count, rounds: count, caught: count },
  round_start: { round: count, dogEveryMs: count },
  caught: { round: count, dogEveryMs: count, steps: count, durationMs: count },
  new_round: { round: count, abandoned: flag },
  level: { dogEveryMs: count },
  animal: {}, // the player switched between dog and cat
};

function cleanProperties(spec, properties) {
  const out = {};
  for (const [key, check] of Object.entries(spec)) {
    const value = check(properties?.[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// When the event happened: its `at` if it's a sane past time, else now.
function eventTime(at, now) {
  return Number.isFinite(at) && at <= now && at > now - MAX_AGE_MS ? at : null;
}

// Logs one event if it's valid; returns whether it was.
function recordEvent(item, client, now) {
  const spec = Object.hasOwn(EVENTS, item?.event) ? EVENTS[item.event] : null;
  const session = /^[a-z0-9]{1,16}$/.test(item?.session ?? '') ? item.session : null;
  if (!spec || !session) return false;
  if (item.at !== undefined && eventTime(item.at, now) === null) return false; // too old, or from the future
  const at = eventTime(item.at, now);
  const fields = { mode: 'solo', session, playerCount: 1, ...cleanProperties(spec, item.properties) };
  if (at !== null && now - at > 60_000) fields.delayedMs = now - at; // kept while offline
  const who = {
    ...client,
    session,
    name: cleanName(item.name),
    animal: cleanAnimal(item.animal),
    dogEveryMs: cleanDogEvery(item.dogEveryMs), // the level when it happened
  };
  logActivity(item.event, fields, who, { at, id: UUID.test(item.id ?? '') ? item.id : null });
  return true;
}

function record(body, req) {
  let msg;
  try {
    msg = JSON.parse(body);
  } catch {
    return false;
  }
  if (!msg || typeof msg !== 'object') return false;
  const client = {
    player: cleanPlayerId(msg.player),
    ip: clientIp(req),
    deviceType: cleanDeviceType(msg.device),
    ...browserAndOs(req),
  };
  const now = Date.now();
  if (!Array.isArray(msg.events)) return recordEvent(msg, client, now);
  // A batch is taken even if some of its events aren't valid: those could never be.
  for (const item of msg.events.slice(0, MAX_EVENTS)) recordEvent(item, client, now);
  return true;
}

// Handles the request if it's for /activity (returns true), else leaves it alone.
export function handleSoloActivity(req, res, originAllowed) {
  if (new URL(req.url, 'http://x').pathname !== '/activity') return false;
  const origin = req.headers.origin;
  const cors = origin && originAllowed(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' }).end();
    return true;
  }
  if (req.method !== 'POST' || (origin && !originAllowed(origin))) {
    res.writeHead(403, cors).end();
    return true;
  }
  let body = '';
  let tooBig = false;
  req.setEncoding('utf8');
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > MAX_BODY) {
      tooBig = true;
      req.destroy();
    }
  });
  req.on('end', () => {
    if (tooBig) return;
    res.writeHead(record(body, req) ? 204 : 400, cors).end();
  });
  return true;
}
