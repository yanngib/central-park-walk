import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  WIDTH,
  HEIGHT,
  vertices,
  edges,
  DIRECTIONS,
  movesFrom,
  hopsFrom,
  polylineStr,
} from './graph.js';
import { positionOf, headingOf, DOG_LEVELS } from './engine.js';
import { useRoom } from './useRoom.js';
import { useLocalGame } from './useLocalGame.js';
import Dog from './Dog.jsx';
import Cat from './Cat.jsx';
import Runner from './Runner.jsx';
import { call, caughtSound, preloadSounds } from './sounds.js';

const edgeById = new Map(edges.map((e) => [e.id, e]));
const SEAT_ORDER = ['up', 'left', 'right', 'down'];

// Keys that trigger *your* direction: your arrow / WASD key, or Space / Enter.
const KEY_TO_DIR = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right',
};
const KEY_LABEL = { up: '↑', down: '↓', left: '←', right: '→' };
const PLAYER_COUNTS = [2, 4];

// Directions in pad order, each in its own colour.
function DirList({ dirs, names = false }) {
  return SEAT_ORDER.filter((d) => dirs.includes(d)).map((d, i) => (
    <span key={d}>
      {i > 0 && (names ? ' & ' : ' ')}
      <strong className={`dir-text dir-${d}`}>
        {DIRECTIONS[d].label}
        {names && ` ${DIRECTIONS[d].name}`}
      </strong>
    </span>
  ));
}

function loadName() {
  try {
    return localStorage.getItem('cp-name') ?? '';
  } catch {
    return '';
  }
}

function saveName(name) {
  try {
    localStorage.setItem('cp-name', name);
  } catch {
    /* storage unavailable */
  }
}

function loadSoundOn() {
  try {
    return localStorage.getItem('cp-sound') !== 'off';
  } catch {
    return true;
  }
}

function saveSoundOn(on) {
  try {
    localStorage.setItem('cp-sound', on ? 'on' : 'off');
  } catch {
    /* storage unavailable */
  }
}

// What runs away: each player picks for their own screen (and sounds).
const ANIMALS = {
  dog: { name: 'dog', emoji: '🐕', label: 'Dog' },
  cat: { name: 'cat', emoji: '🐈', label: 'Cat' },
};

function loadAnimal() {
  try {
    const kind = localStorage.getItem('cp-animal');
    return kind in ANIMALS ? kind : 'dog';
  } catch {
    return 'dog';
  }
}

function saveAnimal(kind) {
  try {
    localStorage.setItem('cp-animal', kind);
  } catch {
    /* storage unavailable */
  }
}

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export default function App() {
  const [session, setSession] = useState(null); // { room, name } online, or { solo: true, name }

  const join = (room, name) => {
    saveName(name);
    const url = new URL(location.href);
    url.searchParams.set('room', room);
    history.replaceState(null, '', url);
    setSession({ room, name });
  };

  if (!session) {
    const initialRoom = new URLSearchParams(location.search).get('room') ?? '';
    return (
      <Lobby
        initialRoom={initialRoom}
        initialName={loadName()}
        onJoin={join}
        onSolo={(name) => {
          if (name) saveName(name);
          setSession({ solo: true, name });
        }}
      />
    );
  }
  const leave = () => setSession(null);
  if (session.solo) return <SoloGame name={session.name} onLeave={leave} />;
  return <OnlineGame room={session.room} name={session.name} onLeave={leave} />;
}

// The animal this player chases, remembered between visits.
function useAnimal() {
  const [kind, setKind] = useState(loadAnimal);
  const change = useCallback((next) => {
    setKind(next);
    saveAnimal(next);
  }, []);
  return [kind, change];
}

function OnlineGame({ room, name, onLeave }) {
  const [animalKind, setAnimalKind] = useAnimal();
  const game = useRoom(room, name, animalKind);
  return <Game game={game} animalKind={animalKind} setAnimalKind={setAnimalKind} onLeave={onLeave} />;
}

function SoloGame({ name, onLeave }) {
  const [animalKind, setAnimalKind] = useAnimal();
  const game = useLocalGame(name, animalKind);
  return <Game game={game} animalKind={animalKind} setAnimalKind={setAnimalKind} solo onLeave={onLeave} />;
}

function Lobby({ initialRoom, initialName, onJoin, onSolo }) {
  const [name, setName] = useState(initialName);
  const [room, setRoom] = useState(initialRoom.toUpperCase());
  const cleanRoom = room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const canJoin = name.trim() && cleanRoom;

  return (
    <div className="lobby">
      <h1>Central Park Chase</h1>
      <p>
        A team game for 2 or 4 players. Each player controls <strong>only some directions</strong>: one each with 4
        players, two each with 2. Together, steer the walker to the runaway dog (or cat) as fast as you can.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canJoin) onJoin(cleanRoom, name.trim());
        }}
      >
        <label>
          Your name
          <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} autoFocus={!initialName} />
        </label>
        <label>
          Room code
          <div className="row">
            <input
              value={room}
              maxLength={8}
              onChange={(e) => setRoom(e.target.value.toUpperCase())}
              placeholder="e.g. PARK"
              autoFocus={!!initialName}
            />
            <button type="button" className="secondary" onClick={() => setRoom(randomCode())}>
              New room
            </button>
          </div>
        </label>
        <button type="submit" disabled={!canJoin}>
          Join game
        </button>
      </form>
      <p className="muted">Share the room code (or the page link once you're in) with your teammates.</p>
      <div className="divider">or</div>
      <button type="button" className="solo" onClick={() => onSolo(name.trim())}>
        Play solo
      </button>
      <p className="muted">Control all four directions yourself. No room or server needed.</p>
    </div>
  );
}

function Game({ game, animalKind, setAnimalKind, solo = false, onLeave }) {
  const { state, you, myDirs, connected, lastPress, serverNow, move, reset, takeSeat, setDogEvery, setPlayerCount } =
    game;
  const [showGraph, setShowGraph] = useState(false);
  const [soundOn, setSoundOn] = useState(loadSoundOn);
  const animal = ANIMALS[animalKind];
  const [callAt, setCallAt] = useState(0); // local time of the last bark/meow, for the speech bubble
  const [pressedLocal, setPressedLocal] = useState(null); // your direction whose key is held
  const [flash, setFlash] = useState(null);
  const [copied, setCopied] = useState(false);
  const [, setTick] = useState(0);
  // Runner and dog keep facing their last horizontal direction (e.g. on north-south paths).
  const facingRef = useRef('right');
  const dogFacingRef = useRef('right');

  const moving = state?.moving ?? null;
  const won = !!state?.caughtAt;
  const dogMoving = state?.dog?.moving ?? null;
  const running = !!state && state.startedAt !== null && state.finishedAt === null;
  const moves = useMemo(() => (!state || moving || won ? {} : movesFrom(state.current)), [state, moving, won]);
  // Paths between the runner and the dog (counting from where each is heading).
  const runnerNode = moving ? moving.to : state?.current;
  const dogNode = dogMoving ? dogMoving.to : state?.dog?.current;
  const dogDistance = useMemo(
    () => (runnerNode === undefined ? 0 : hopsFrom(runnerNode).get(dogNode) ?? 0),
    [runnerNode, dogNode]
  );

  useEffect(() => {
    preloadSounds();
  }, []);

  // The animal barks (or meows) every time it sets off on a new run.
  const dogRunId = dogMoving?.startedAt;
  useEffect(() => {
    if (dogRunId === undefined) return;
    setCallAt(Date.now());
    if (soundOn) call(animalKind);
  }, [dogRunId]); // eslint-disable-line react-hooks/exhaustive-deps -- once per run

  // A jingle when the animal gets caught (not when you join a room where it already was).
  const wonRef = useRef(null);
  useEffect(() => {
    if (!state) return;
    if (won && wonRef.current === false && soundOn) caughtSound(animalKind);
    wonRef.current = won;
  }, [state, won]); // eslint-disable-line react-hooks/exhaustive-deps -- play on the catch only

  // Re-render every frame while the walker moves or the clock runs.
  useEffect(() => {
    if (!moving && !running && !dogMoving) return;
    let raf;
    const loop = () => {
      setTick((t) => t + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [moving, running, dogMoving]);

  // Flash the button of whichever teammate just pressed.
  useEffect(() => {
    if (!lastPress) return;
    setFlash(lastPress);
    const t = setTimeout(() => setFlash(null), 350);
    return () => clearTimeout(t);
  }, [lastPress]);

  // Keyboard: only your own direction does anything.
  useEffect(() => {
    // Direction this key press stands for, if it's one of yours. Space/Enter = your only direction.
    const keyDir = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || myDirs.length === 0) return null;
      if (e.target instanceof HTMLInputElement) return null;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if ((key === ' ' || key === 'Enter') && myDirs.length === 1) return myDirs[0];
      const dir = KEY_TO_DIR[key];
      return myDirs.includes(dir) ? dir : null;
    };
    const down = (e) => {
      const dir = keyDir(e);
      if (!dir) return;
      e.preventDefault();
      setPressedLocal(dir);
      if (!e.repeat) move(dir);
    };
    const up = (e) => {
      const dir = keyDir(e);
      if (dir) setPressedLocal((p) => (p === dir ? null : p));
    };
    const blur = () => setPressedLocal(null);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [myDirs, move]);

  if (!state) {
    return (
      <div className="lobby">
        <p>{connected ? 'Joining room…' : 'Connecting to the game server…'}</p>
        {!connected && (
          <p className="muted">If nobody has played for a while the server is waking up, which can take up to a minute.</p>
        )}
        <button className="secondary" onClick={onLeave}>
          Back
        </button>
      </div>
    );
  }

  const now = serverNow();
  const pos = state.caughtAt?.walker ?? positionOf(state, now);
  const dogPos = state.caughtAt?.dog ?? positionOf(state.dog, now);
  const turn = (ref, dx) => {
    if (dx !== null && Math.abs(dx) > 0.3) ref.current = dx < 0 ? 'left' : 'right';
    return ref.current;
  };
  const facing = turn(facingRef, headingOf(state, now));
  const dogFacing = turn(dogFacingRef, headingOf(state.dog, now));
  const elapsed = state.startedAt === null ? 0 : (state.finishedAt ?? Math.max(now, state.startedAt)) - state.startedAt;
  const seatedCount = state.seats.filter((s) => s.name).length;
  const ownerOf = (dir) => state.seats.find((s) => s.dirs.includes(dir));
  // With 2 players you only see your own buttons (spectators still see all four).
  const padDirs = !solo && state.playerCount === 2 && you ? SEAT_ORDER.filter((d) => myDirs.includes(d)) : SEAT_ORDER;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className="app">
      <header>
        <div>
          <h1>Central Park Chase</h1>
          {solo ? (
            <p>Solo game: you control all four directions.</p>
          ) : (
            <p>
              Room <strong>{state.room}</strong> · {seatedCount}/{state.playerCount} players
              {!connected && <span className="offline"> · reconnecting…</span>}
            </p>
          )}
        </div>
        <div className="header-actions">
          {!solo && (
            <button className="secondary" onClick={copyLink}>
              {copied ? 'Link copied!' : 'Copy invite link'}
            </button>
          )}
          <button className="secondary" onClick={onLeave}>
            {solo ? 'Back' : 'Leave'}
          </button>
        </div>
      </header>

      <main>
        <div className="map" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
          <img src="/central-park.png" alt="Map of Central Park, New York City" />
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
            {showGraph &&
              edges.map((e) => <polyline key={e.id} className="edge" points={polylineStr(e.points)} />)}
            {state.trail.map((id) => (
              <polyline key={id} className="trail" points={polylineStr(edgeById.get(id).points)} />
            ))}
            {Object.entries(moves).map(([dir, m]) => (
              <polyline
                key={dir}
                className={`option dir-${dir} ${myDirs.includes(dir) ? 'mine' : ''}`}
                points={polylineStr(m.points)}
                onClick={myDirs.includes(dir) ? () => move(dir) : undefined}
              />
            ))}
            {showGraph &&
              vertices.map((v) => <circle key={v.id} className="vertex" cx={v.x} cy={v.y} r={3} />)}
            {animalKind === 'cat' ? (
              <Cat x={dogPos.x} y={dogPos.y} facing={dogFacing} caught={won} meowing={!won && Date.now() - callAt < 900} />
            ) : (
              <Dog x={dogPos.x} y={dogPos.y} facing={dogFacing} caught={won} barking={!won && Date.now() - callAt < 700} />
            )}
            <Runner x={pos.x} y={pos.y} facing={facing} running={!!moving} />
          </svg>
        </div>

        <aside>
          <div className={`timer ${running ? 'running' : ''}`}>
            ⏱ {formatTime(elapsed)}
            {state.startedAt === null && !won && <small>starts on the first move</small>}
          </div>
          <div className="you">
            {solo ? (
              <>
                Catch the runaway {animal.name} {animal.emoji}
              </>
            ) : you ? (
              <>
                You control <DirList dirs={myDirs} names />
              </>
            ) : (
              <>You're watching. Pick a free seat below to play.</>
            )}
          </div>

          <div className="pad">
            {padDirs.map((dir) => {
              const seat = ownerOf(dir);
              const mine = myDirs.includes(dir);
              const available = !!moves[dir];
              const flashing = flash?.dir === dir ? (flash.ok ? 'flash-ok' : 'flash-no') : '';
              const classes = [
                'btn', dir, `dir-${dir}`, mine ? 'mine' : 'theirs', available && 'available',
                pressedLocal === dir && 'pressed', flashing,
              ].filter(Boolean).join(' ');
              return (
                <button
                  key={dir}
                  className={classes}
                  disabled={!mine || !available}
                  onClick={mine ? () => move(dir) : undefined}
                  aria-label={`${DIRECTIONS[dir].name}${seat?.name ? ` (${seat.name})` : ' (free)'}`}
                >
                  <span className="arrow">{DIRECTIONS[dir].label}</span>
                  <span className="who">{solo ? DIRECTIONS[dir].name : mine ? 'You' : seat?.name ?? 'free'}</span>
                </button>
              );
            })}
          </div>
          {solo && (
            <p className="keys-hint">
              Use <kbd>↑</kbd> <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> or <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd>{' '}
              <kbd>D</kbd>. Lit buttons show where you can go.
            </p>
          )}
          {!solo && you && (
            <p className="keys-hint">
              {myDirs.length === 1 ? (
                <>
                  Press <kbd>{KEY_LABEL[myDirs[0]]}</kbd> or <kbd>Space</kbd> to go{' '}
                  {DIRECTIONS[myDirs[0]].name.toLowerCase()}.
                </>
              ) : (
                <>
                  Use{' '}
                  {SEAT_ORDER.filter((d) => myDirs.includes(d)).map((d) => (
                    <kbd key={d}>{KEY_LABEL[d]}</kbd>
                  ))}{' '}
                  to move.
                </>
              )}{' '}
              Lit buttons show who can move right now.
            </p>
          )}

          <div className={`goal ${won ? 'won' : ''}`}>
            {won ? (
              <>
                <strong>🎉 {solo ? 'You' : 'Team'} caught the {animal.name}!</strong>
                <span>
                  Time <strong className="time">{formatTime(elapsed)}</strong>
                </span>
                <span>
                  {state.steps} path{state.steps === 1 ? '' : 's'} walked
                </span>
              </>
            ) : (
              <>
                <strong>
                  Catch the {animal.name} {animal.emoji}
                </strong>
                <span>
                  {state.startedAt === null
                    ? `The ${animal.name} is ${dogDistance} paths away. It starts running when you move!`
                    : `The ${animal.name} is ${dogDistance} path${dogDistance === 1 ? '' : 's'} away`}
                </span>
              </>
            )}
          </div>

          <div className="info">
            Steps taken: <strong>{state.steps}</strong>
          </div>

          {!solo && (
          <div className="seats">
            <h2>Team</h2>
            {state.seats.map((seat) => {
              const mine = seat.id === you;
              return (
                <div key={seat.id} className="seat">
                  <span>
                    <DirList dirs={seat.dirs} names={seat.dirs.length === 1} />
                  </span>
                  <span className="seat-name">{seat.name ? (mine ? `${seat.name} (you)` : seat.name) : '—'}</span>
                  {!seat.name && (
                    <button className="link" onClick={() => takeSeat(seat.id)}>
                      {you ? 'Switch' : 'Take'}
                    </button>
                  )}
                  {mine && (
                    <button className="link" onClick={() => takeSeat(null)}>
                      Leave seat
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          )}

          {!solo && (
            <label className="setting" title={running ? 'Can be changed before the first move or after a catch' : undefined}>
              Players
              <select
                value={state.playerCount}
                disabled={running}
                onChange={(e) => setPlayerCount(Number(e.target.value))}
              >
                {PLAYER_COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n} players: {4 / n} direction{n === 4 ? '' : 's'} each
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="setting" title={running ? 'Can be changed before the first move or after a catch' : undefined}>
            Level
            <select
              value={state.dogEveryMs}
              disabled={running}
              onChange={(e) => setDogEvery(Number(e.target.value))}
            >
              {DOG_LEVELS.map(({ label, ms }) => (
                <option key={ms} value={ms}>
                  {label}: {animal.name} runs every {ms / 1000} s
                </option>
              ))}
            </select>
          </label>
          <label className="setting">
            Chase a
            <select
              value={animalKind}
              onChange={(e) => {
                setAnimalKind(e.target.value);
              }}
            >
              {Object.entries(ANIMALS).map(([kind, a]) => (
                <option key={kind} value={kind}>
                  {a.emoji} {a.label}
                </option>
              ))}
            </select>
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              checked={soundOn}
              onChange={(e) => {
                setSoundOn(e.target.checked);
                saveSoundOn(e.target.checked);
              }}
            />
            Sounds
          </label>
          <label className="toggle">
            <input type="checkbox" checked={showGraph} onChange={(e) => setShowGraph(e.target.checked)} />
            Show all paths
          </label>
          <button className="reset" onClick={reset}>
            {won ? 'New challenge' : solo ? 'Reset (new challenge)' : 'Reset (new challenge for everyone)'}
          </button>
        </aside>
      </main>
    </div>
  );
}

function formatTime(ms) {
  const totalTenths = Math.floor(ms / 100);
  const m = Math.floor(totalTenths / 600);
  const sec = Math.floor((totalTenths % 600) / 10);
  return `${m}:${String(sec).padStart(2, '0')}.${totalTenths % 10}`;
}
