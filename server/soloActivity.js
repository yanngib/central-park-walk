// POST /activity: solo games run entirely in the browser, so the page reports their events
// here and they're logged like the online ones (with mode "solo"). Anyone can post, so only
// known events with known, sane properties get through.
import { clientIp, cleanPlayerId, logActivity } from './activity.js';
import { browserAndOs, cleanDeviceType } from './device.js';

const MAX_BODY = 2048;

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
};

function cleanProperties(spec, properties) {
  const out = {};
  for (const [key, check] of Object.entries(spec)) {
    const value = check(properties?.[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function record(body, req) {
  let msg;
  try {
    msg = JSON.parse(body);
  } catch {
    return false;
  }
  const spec = Object.hasOwn(EVENTS, msg?.event) ? EVENTS[msg.event] : null;
  const session = /^[a-z0-9]{1,16}$/.test(msg?.session ?? '') ? msg.session : null;
  if (!spec || !session) return false;
  logActivity(msg.event, { mode: 'solo', session, ...cleanProperties(spec, msg.properties) }, {
    player: cleanPlayerId(msg.player),
    session,
    ip: clientIp(req),
    deviceType: cleanDeviceType(msg.device),
    ...browserAndOs(req),
  });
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
