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

function noise(length, freq, gain) {
  if (!audio) return;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = audio.createBufferSource(), filter = audio.createBiquadFilter(), vol = audio.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  vol.gain.value = gain;
  src.connect(filter).connect(vol).connect(audio.destination);
  src.start();
}

export const ready = () => { tone(660, 0.12); tone(990, 0.2, { delay: 0.12 }); };
export const strike = (power = 1) => { noise(0.09, 2400, 0.5 + power * 0.5); tone(190, 0.08, { type: 'triangle', gain: 0.4, slide: 0.5 }); };
export const land = () => noise(0.12, 300, 0.6);
export const splash = () => noise(0.5, 900, 0.6);
export const holed = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { delay: i * 0.12 }));
export const nope = () => tone(220, 0.2, { slide: 0.7 });
