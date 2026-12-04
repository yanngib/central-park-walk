// Game sounds (dog bark, catch jingle), synthesized with the Web Audio API (no sound files needed).
// Browsers only allow audio after a user gesture; the dog only runs after the first
// key press or click, so by then the audio context can start.
let ctx = null;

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
    const pitch = 0.9 + Math.random() * 0.25;
    const now = ac.currentTime + 0.01;
    woof(ac, now, pitch);
    if (Math.random() < 0.4) woof(ac, now + 0.2, pitch * 1.05);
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
    woof(ac, now + 0.55, 1.5);
  } catch {
    /* audio unavailable: stay silent */
  }
}
