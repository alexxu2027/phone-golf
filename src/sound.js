// Short synthesized sounds. unlock() must run inside a tap, or phones stay silent.
let audio = null;

export function unlock() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state !== 'running') audio.resume();
}

function tone(freq, length, { type = 'sine', gain = 0.25, delay = 0, slide = 1 } = {}) {
  if (!audio) return;
  const t = audio.currentTime + delay;
  const osc = audio.createOscillator(), vol = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
  vol.gain.setValueAtTime(gain, t);
  vol.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(vol).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length);
}

function noise(length, freq, gain, { type = 'bandpass', delay = 0 } = {}) {
  if (!audio) return;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = audio.createBufferSource(), filter = audio.createBiquadFilter(), vol = audio.createGain();
  src.buffer = buffer;
  filter.type = type;
  filter.frequency.value = freq;
  vol.gain.value = gain;
  src.connect(filter).connect(vol).connect(audio.destination);
  src.start(audio.currentTime + delay);
}

export const ready = () => { tone(660, 0.12); tone(990, 0.2, { delay: 0.12 }); };

/** The crack of the ball leaving the club. */
export function contact(power = 1) {
  const hard = Math.min(1.2, power);
  noise(0.07, 2300, 0.35 + hard * 0.65);
  tone(190, 0.09, { type: 'triangle', gain: 0.5 * hard, slide: 0.45 });
}
/** What follows it: a clean strike rings, a poor one is a dull knock. loft in degrees: drivers ring higher than wedges. */
export function ring(quality = 1, loft = 20) {
  if (quality > 0.6) tone(3400 - loft * 40, 0.25 * quality, { gain: 0.09 * quality, slide: 0.97 });
  else { noise(0.14, 260, 0.6, { type: 'lowpass' }); tone(120, 0.12, { type: 'triangle', gain: 0.3, slide: 0.6 }); }
}
export const putt = () => { tone(1150, 0.05, { type: 'triangle', gain: 0.22, slide: 0.7 }); noise(0.025, 1800, 0.3); };

export function land(lie = 'green') {
  if (lie === 'bunker') return noise(0.22, 1500, 0.35, { type: 'lowpass' });
  if (lie === 'rough') { noise(0.1, 240, 0.5); return noise(0.16, 2600, 0.12); }
  tone(95, 0.1, { gain: 0.35, slide: 0.6 });
  return noise(0.1, 300, 0.5);
}
/** The ball rattling into the cup. */
export const drop = () => [0, 0.07, 0.12, 0.16].forEach((delay, i) => { tone(520 - i * 40, 0.06, { type: 'triangle', gain: 0.32 - i * 0.06, delay, slide: 0.8 }); noise(0.03, 1200, 0.3 - i * 0.05, { delay }); });
/** Close, but no. */
export const missed = () => tone(330, 0.35, { gain: 0.12, slide: 0.75 });
export const splash = () => noise(0.5, 900, 0.6);
export const holed = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { delay: 0.3 + i * 0.12 }));
export const nope = () => tone(220, 0.2, { slide: 0.7 });
