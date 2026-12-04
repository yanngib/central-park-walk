// Game sounds: real dog barks and cat meows (recordings in public/sounds, see CREDITS.txt)
// and a catch jingle synthesized with the Web Audio API. Until the recordings load (or if
// they can't), a synthesized woof or mew stands in.
// Browsers only allow audio after a user gesture; the animal only runs after the first
// key press or click, so by then the audio context can start.
let ctx = null;

// For each animal: its recordings, and how it sounds off.
const ANIMALS = {
  // Sometimes "woof-woof!"; barks are short, so the second follows quickly.
  dog: { urls: [1, 2, 3, 4].map((n) => `/sounds/bark-${n}.wav`), doubleChance: 0.4, synth: woof },
  // Meows are long, so a second one is rare.
  cat: { urls: [1, 2, 3].map((n) => `/sounds/meow-${n}.wav`), doubleChance: 0.1, synth: mew },
};
const recordings = { dog: [], cat: [] }; // decoded AudioBuffers
let preloading = null;

// Fetch and decode the recordings. Decoding uses an offline context, so it can run
// before any user gesture; the buffers then play in the real context.
export function preloadSounds() {
  if (preloading) return preloading;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Offline) return (preloading = Promise.resolve());
  const decoder = new Offline(1, 1, 44100);
  const load = (url) =>
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(url))))
      .then((data) => decoder.decodeAudioData(data));
  preloading = Promise.all(
    Object.entries(ANIMALS).map(([kind, { urls }]) =>
      Promise.all(urls.map(load))
        .then((buffers) => {
          recordings[kind] = buffers;
        })
        .catch(() => {
          /* keep the synthesized sound for this animal */
        })
    )
  );
  return preloading;
}

function audio() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Play a recording at time `at`; `rate` > 1 makes it higher and shorter. Returns when it ends.
function playRecorded(ac, buffer, at, rate, volume = 0.8) {
  const src = ac.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const gain = ac.createGain();
  gain.gain.value = volume;
  src.connect(gain).connect(ac.destination);
  src.start(at);
  return at + buffer.duration / rate;
}

function pick(list, except) {
  const pool = list.length > 1 ? list.filter((b) => b !== except) : list;
  return pool[Math.floor(Math.random() * pool.length)];
}

// One "woof": a pitch-dropping buzzy tone plus a puff of noise, shaped by a quick envelope.
function woof(ac, at, pitch) {
  const out = ac.createGain();
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(0.35, at + 0.012);
  out.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);

  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1400 * pitch, at);
  filter.Q.value = 1.2;
  filter.connect(out);
  out.connect(ac.destination);

  const osc = ac.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(820 * pitch, at);
  osc.frequency.exponentialRampToValueAtTime(380 * pitch, at + 0.13);
  osc.connect(filter);
  osc.start(at);
  osc.stop(at + 0.17);

  const noise = ac.createBufferSource();
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.08), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  noise.buffer = buf;
  const noiseGain = ac.createGain();
  noiseGain.gain.value = 0.5;
  noise.connect(noiseGain).connect(filter);
  noise.start(at);
}

// One synthesized "mew": a soft tone that rises then falls, with a little vibrato.
function mew(ac, at, pitch) {
  const out = ac.createGain();
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(0.25, at + 0.05);
  out.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
  out.connect(ac.destination);
  const osc = ac.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(600 * pitch, at);
  osc.frequency.exponentialRampToValueAtTime(950 * pitch, at + 0.15);
  osc.frequency.exponentialRampToValueAtTime(520 * pitch, at + 0.48);
  const vibrato = ac.createOscillator();
  const depth = ac.createGain();
  vibrato.frequency.value = 7;
  depth.gain.value = 12 * pitch;
  vibrato.connect(depth).connect(osc.frequency);
  osc.connect(out);
  osc.start(at);
  vibrato.start(at);
  osc.stop(at + 0.52);
  vibrato.stop(at + 0.52);
}

// One soft chiptune note.
function note(ac, at, freq, length) {
  const out = ac.createGain();
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(0.18, at + 0.01);
  out.gain.exponentialRampToValueAtTime(0.0001, at + length);
  out.connect(ac.destination);
  const osc = ac.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, at);
  osc.connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

// The animal sounds off (dog: "Woof!", cat: "Meow!"), sometimes twice, with a little
// random pitch so it doesn't sound canned.
export function call(kind = 'dog') {
  try {
    const ac = audio();
    const animal = ANIMALS[kind];
    if (!ac || !animal) return;
    const pitch = 0.92 + Math.random() * 0.18;
    const now = ac.currentTime + 0.01;
    const twice = Math.random() < animal.doubleChance;
    const clips = recordings[kind];
    if (clips.length) {
      const first = pick(clips);
      const end = playRecorded(ac, first, now, pitch);
      if (twice) playRecorded(ac, pick(clips, first), end - 0.06, pitch * 1.04);
      return;
    }
    animal.synth(ac, now, pitch);
    if (twice) animal.synth(ac, now + (kind === 'cat' ? 0.55 : 0.2), pitch * 1.05);
  } catch {
    /* audio unavailable: stay silent */
  }
}

// Caught! A quick rising arpeggio, then a happy high call from the animal.
export function caughtSound(kind = 'dog') {
  try {
    const ac = audio();
    if (!ac) return;
    const now = ac.currentTime + 0.01;
    [523.25, 659.25, 783.99].forEach((f, i) => note(ac, now + i * 0.09, f, 0.14)); // C5 E5 G5
    note(ac, now + 0.27, 1046.5, 0.45); // C6, held
    const clips = recordings[kind] ?? [];
    if (clips.length) playRecorded(ac, pick(clips), now + 0.55, kind === 'cat' ? 1.25 : 1.4, 0.7);
    else (ANIMALS[kind]?.synth ?? woof)(ac, now + 0.55, 1.5);
  } catch {
    /* audio unavailable: stay silent */
  }
}
