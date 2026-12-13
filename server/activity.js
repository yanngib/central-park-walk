// User activity log: one JSON object per line, e.g.
//   {"t":"2026-12-13T10:00:00.000Z","app":"cpc","event":"join","session":"k3f9x2","room":"ABCD","name":"Ann","seat":"N"}
// Written to stdout (where hosts such as Render collect logs) and, if ACTIVITY_LOG_FILE is
// set, appended to that file too. Set ACTIVITY_LOG=off to turn it off.
// Players are identified only by a random per-connection session id and the name they chose.
import fs from 'node:fs';
import crypto from 'node:crypto';

const APP = 'cpc'; // app name, on every line
const enabled = process.env.ACTIVITY_LOG !== 'off';
const file = process.env.ACTIVITY_LOG_FILE
  ? fs.createWriteStream(process.env.ACTIVITY_LOG_FILE, { flags: 'a' })
  : null;
file?.on('error', (err) => console.error(`Activity log file: ${err.message}`));

export const newSessionId = () => crypto.randomBytes(4).toString('hex');

export function logActivity(event, fields = {}) {
  if (!enabled) return;
  const line = JSON.stringify({ t: new Date().toISOString(), app: APP, event, ...fields });
  console.log(line);
  file?.write(`${line}\n`);
}
