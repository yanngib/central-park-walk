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

// Report something that happened in a solo game (online games are reported by the server
// itself). sendBeacon still delivers while the page is closing; failures are ignored.
export function reportSolo(session, event, properties = {}) {
  const body = JSON.stringify({ event, player: playerId(), device: deviceType, session, properties });
  try {
    navigator.sendBeacon?.(activityUrl(), body);
  } catch {
    /* analytics must never break the game */
  }
}
