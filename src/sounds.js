// Game sounds: real dog barks (recordings in public/sounds, see CREDITS.txt) and a catch
// jingle synthesized with the Web Audio API. Until the recordings load (or if they can't),
// a synthesized bark stands in.
// Browsers only allow audio after a user gesture; the dog only runs after the first
// key press or click, so by then the audio context can start.
let ctx = null;

const BARK_URLS = [1, 2, 3, 4].map((n) => `/sounds/bark-${n}.wav`);
let barks = []; // decoded AudioBuffers
let preloading = null;

// Fetch and decode the bark recordings. Decoding uses an offline context, so it can run
// before any user gesture; the buffers then play in the real context.
export function preloadSounds() {
  if (preloading) return preloading;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Offline) return (preloading = Promise.resolve());
  const decoder = new Offline(1, 1, 44100);
  preloading = Promise.all(
    BARK_URLS.map((url) =>
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(url))))
        .then((data) => decoder.decodeAudioData(data))
    )
  )
    .then((buffers) => {
      barks = buffers;
    })
    .catch(() => {
      /* keep the synthesized bark */
    });
  return preloading;
}

// Play a recorded bark at time `at`; `rate` > 1 makes it higher and shorter.
function playRecorded(ac, buffer, at, rate, volume = 0.8) {
  const src = ac.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const gain = ac.createGain();
  gain.gain.value = volume;
  src.connect(gain).connect(ac.destination);
  src.start(at);
}

const randomBark = (except) => {
  const pool = barks.length > 1 ? barks.filter((b) => b !== except) : barks;
  return pool[Math.floor(Math.random() * pool.length)];
};

function audio() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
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

// "Woof!" (sometimes "woof-woof!"), with a little random pitch so it doesn't sound canned.
export function bark() {
  try {
    const ac = audio();
    if (!ac) return;
    const pitch = 0.92 + Math.random() * 0.18;
    const now = ac.currentTime + 0.01;
    const double = Math.random() < 0.4;
    if (barks.length) {
      const first = randomBark();
      playRecorded(ac, first, now, pitch);
      if (double) playRecorded(ac, randomBark(first), now + 0.26 / pitch, pitch * 1.04);
      return;
    }
    woof(ac, now, pitch);
    if (double) woof(ac, now + 0.2, pitch * 1.05);
  } catch {
    /* audio unavailable: stay silent */
  }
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

// Caught! A quick rising arpeggio, then a happy high "yip" from the dog.
export function caughtSound() {
  try {
    const ac = audio();
    if (!ac) return;
    const now = ac.currentTime + 0.01;
    [523.25, 659.25, 783.99].forEach((f, i) => note(ac, now + i * 0.09, f, 0.14)); // C5 E5 G5
    note(ac, now + 0.27, 1046.5, 0.45); // C6, held
    // The dog's happy yip: a real bark sped up, or the synthesized one.
    if (barks.length) playRecorded(ac, randomBark(), now + 0.55, 1.4, 0.7);
    else woof(ac, now + 0.55, 1.5);
  } catch {
    /* audio unavailable: stay silent */
  }
}
