import { useCallback, useEffect, useRef, useState } from 'react';
import { gameServerUrl, playerId } from './gameServer.js';
import { deviceType } from './device.js';

// Connects to the game server for one room and keeps the latest shared state.
// Reconnects automatically and asks for the same seat back.
// `animal` (dog or cat) is what this player chases on their screen, for the server's log.
export function useRoom(room, name, animal) {
  const [state, setState] = useState(null);
  const [you, setYou] = useState(null);
  const [connected, setConnected] = useState(false);
  const [lastPress, setLastPress] = useState(null); // { dir, ok, name, at }
  const wsRef = useRef(null);
  const offsetRef = useRef(0); // serverTime - localTime
  const seatRef = useRef(null);
  const animalRef = useRef(animal);
  animalRef.current = animal;

  useEffect(() => {
    if (!room) return;
    let closed = false;
    let retry = 0;
    let timer;

    const connect = () => {
      const ws = new WebSocket(gameServerUrl());
      wsRef.current = ws;
      ws.onopen = () => {
        retry = 0;
        setConnected(true);
        ws.send(JSON.stringify({ type: 'join', room, name, seat: seatRef.current, player: playerId(), device: deviceType, animal: animalRef.current }));
      };
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === 'state') {
          offsetRef.current = msg.serverNow - Date.now();
          seatRef.current = msg.you;
          setYou(msg.you);
          setState(msg.state);
        } else if (msg.type === 'event' && msg.event === 'press') {
          setLastPress({ dir: msg.dir, ok: msg.ok, name: msg.name, at: Date.now() });
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (closed) return;
        timer = setTimeout(connect, Math.min(5000, 500 * 2 ** retry++));
      };
    };
    // Tell the server we're leaving (tab closed, page left, or Leave pressed) so the seat
    // frees at once: the proxy in front of the server may not pass the disconnect on.
    const leave = () => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'leave' }));
    };
    window.addEventListener('pagehide', leave);
    // "Still here" signal, so the server can drop players whose connection silently died.
    const hb = setInterval(() => {
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'hb' }));
    }, 10_000);
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      clearInterval(hb);
      window.removeEventListener('pagehide', leave);
      leave();
      wsRef.current?.close();
    };
  }, [room, name]);

  const send = useCallback((msg) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  // Tell the server when the player switches animal (the join message carries the first one).
  useEffect(() => send({ type: 'animal', animal }), [animal, send]);

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  return {
    state,
    you,
    connected,
    lastPress,
    serverNow,
    myDirs: state?.seats.find((s) => s.id === you)?.dirs ?? [],
    move: (dir) => send({ type: 'move', dir }), // the server checks it's one of your seat's
    reset: () => send({ type: 'reset' }),
    setDogEvery: (ms) => send({ type: 'dogEvery', ms }),
    setPlayerCount: (count) => send({ type: 'players', count }),
    takeSeat: (seat) => send({ type: 'seat', seat }),
  };
}
