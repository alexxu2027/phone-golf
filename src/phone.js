// Screens for swinging the phone: the safety note, the locked swing screen, and the swing test.
import { el } from './dom.js';
import { SwingReader } from './swing.js';
import { rotate, conjugate, rateBetween, length } from './quat.js';
import { LOG_COLUMNS } from './motion.js';
import * as sound from './sound.js';

let lock = null, wantLock = false;
/** Keeps the screen on during a round, where the browser allows it. */
export async function keepAwake(on) {
  wantLock = on;
  try {
    if (on && !lock) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); }
    if (!wantLock && lock) await lock.release();
  } catch { /* not allowed right now: the phone's own timer applies */ }
}
document.addEventListener('visibilitychange', () => { if (wantLock && document.visibilityState === 'visible') keepAwake(true); });

const crack = ({ speed }) => sound.contact(Math.min(1, speed / 25));

/** A made-up swing. Less power means a shorter, slower one. */
export const randomFake = (hand, power = 1) => ({
  hand, length: 190 * Math.sqrt(power), down: (0.27 / Math.sqrt(power)) * (0.95 + Math.random() * 0.12), back: 0.75 + Math.random() * 0.15,
  face: (Math.random() - 0.5) * 12, path: (Math.random() - 0.5) * 6, noise: 0.1, seed: Math.floor(Math.random() * 1e5),
});

const problem = (access) => (access === 'denied'
  ? 'Motion access is off. Close this page, open it again, and tap Allow when asked.'
  : 'This device isn’t sending motion readings. Phones only share them with a secure (https) page.');

export function beforeYouSwing({ show, next, back }) {
  show(el('div.page', {},
    el('h1', {}, 'Before you swing'),
    el('ul.tips', {},
      el('li', {}, el('strong', {}, 'Use a wrist strap or grip case.'), ' A full swing can throw a phone hard.'),
      el('li', {}, el('strong', {}, 'Clear the space around you.'), ' Check behind you and above you.'),
      el('li', {}, el('strong', {}, 'Hold the bottom of the phone'), ' in both hands, with the top pointing down at the ball and leaning away from you, like a club.'),
      el('li', {}, el('strong', {}, 'Turn on rotation lock and turn off silent mode'), ' so the screen stays put and you can hear the tone.')),
    el('div', { style: 'display:grid;gap:12px;margin-top:26px' },
      el('button.big', { type: 'button', onclick: next }, 'I’m strapped in'),
      el('button.plain', { type: 'button', onclick: back }, 'Back'))));
}

/**
 * Locks the screen and waits for one swing. Only the Cancel button at the top edge, away from the
 * grip, does anything. onswing gets the measured swing.
 */
export function phoneSwing({ show, motion, access, hand, title, detail, onswing, back, thumb, waitForRaise = false, settings = {}, sample = () => randomFake(hand), onimpact = crack, onmeasured = () => {} }) {
  const reader = new SwingReader({ hand, settings });
  const status = el('div.status', { role: 'status' }, reader.hint);
  const extra = el('div.extra');
  const page = el('div.swing', {},
    el('button.plain', { type: 'button', onclick: () => leave(back) }, 'Cancel'),
    el('div.gap'),
    el('h2', {}, title), status, el('p', {}, detail), extra,
    el('div.gap'));
  show(page);

  let measured = null, raisedFor = 0, previous = null, lastPose = null;
  let check = setTimeout(offerHelp, 1200);

  /** Without sensors, offer a made-up swing or the thumb swing instead. */
  function offerHelp() {
    if (measured || (motion.live && access === 'granted')) return;
    extra.replaceChildren(
      el('p', {}, problem(access)),
      el('button.big', { type: 'button', onclick: () => { extra.replaceChildren(); motion.playFake(sample()); check = setTimeout(offerHelp, 5000); } }, 'Use a sample swing'),
      el('button.plain', { type: 'button', onclick: () => leave(thumb) }, 'Swing with your thumb'));
  }

  function leave(then) {
    clearTimeout(check);
    motion.onsample = null;
    motion.stopFake();
    then();
  }

  const say = (text, mood = '') => { if (status.textContent !== text) status.textContent = text; page.dataset.mood = mood; };

  motion.onsample = (sample) => {
    if (measured) {
      const dt = previous === null ? 0 : sample.t - previous;
      previous = sample.t;
      const topUp = rotate(conjugate(sample.q), [0, 0, 1])[1] > 0.25;
      const raised = topUp && dt > 0 && length(rateBetween(lastPose, sample.q, dt)) < 1.5;
      lastPose = sample.q;
      raisedFor = raised ? raisedFor + dt : 0;
      if (raisedFor > 0.35) leave(() => onswing(measured));
      return;
    }
    const event = reader.process(sample);
    if (event?.type === 'set') sound.ready();
    if (event?.type === 'impact') { onimpact(event); say('Struck', 'hit'); return; }
    if (event?.type === 'swing') {
      if (event.swing.issues.includes('gap')) {
        reader.reset();
        sound.nope();
        say('Lost the signal mid-swing. Set up again.');
        return;
      }
      measured = { ...event.swing, fake: motion.faking };
      onmeasured(measured);
      say(waitForRaise ? 'Bring the phone up to watch' : 'Got it. Bring the phone up', 'hit');
      extra.replaceChildren();
      // In case the phone never reads as raised, a tap works too, once the swing is clearly over.
      setTimeout(() => { page.onclick = (e) => { if (e.target.tagName !== 'BUTTON') leave(() => onswing(measured)); }; }, 1500);
      return;
    }
    if (reader.state === 'set') say('Swing', 'set');
    else if (reader.state === 'waiting') say(reader.hint);
  };
}

/** The shape of the swing, seen face-on. Turning only: the phone can't tell where the hands went. */
export function swingArc({ back, down, through }, hand, earlier = []) {
  const flip = hand === 'left' ? -1 : 1;
  const line = (points) => points.map(([x, y]) => `${(x * flip * 50).toFixed(1)},${(-y * 50).toFixed(1)}`).join(' ');
  const box = el('div.arc');
  const [hx, hy] = line([through[0]]).split(',');
  box.innerHTML = `<svg viewBox="-56 -56 112 112" role="img" aria-label="Your swing seen face-on: backswing in grey, downswing in yellow, earlier swings faint behind">
    <g fill="none" stroke-linejoin="round" stroke-linecap="round">
      ${earlier.map((a) => `<polyline points="${line([...a.back, ...a.down])}" stroke="#ffd23f" stroke-opacity=".22" stroke-width="2"/>`).join('')}
      <polyline points="${line(through)}" stroke="#35564a" stroke-width="2.5"/>
      <polyline points="${line(back)}" stroke="#8aa396" stroke-width="2.5"/>
      <polyline points="${line(down)}" stroke="#ffd23f" stroke-width="3.5"/>
      <line x1="0" y1="0" x2="${hx}" y2="${hy}" stroke="#fffdf3" stroke-width="1.5"/>
    </g><circle cx="${hx}" cy="${hy}" r="3.5" fill="#fffdf3"/></svg>`;
  return box;
}

/** Swing test: live numbers, how repeatable swings are, and recordings to save for tuning. */
export function swingLab({ show, motion, access, players, back }) {
  const swings = [], logs = [];
  const hand = players[0]?.hand ?? 'right';
  const reader = new SwingReader({ hand });
  const status = el('p.warn', { role: 'status' }), rate = el('p');
  const table = el('tbody'), foot = el('tfoot');
  const saveButton = el('button.plain', { type: 'button', disabled: true, onclick: saveLogs }, 'Save recordings');
  const DEG = 180 / Math.PI;
  const angle = (v) => (Math.abs(v) < 0.5 ? '0°' : `${Math.abs(v).toFixed(0)}° ${v > 0 ? 'R' : 'L'}`);

  show(el('div.page', {},
    el('div.row.spread', {}, el('h1', {}, 'Swing test'), el('button.text', { type: 'button', onclick: () => { motion.stopFake(); back(); } }, 'Done')),
    el('p', {}, `Make the same swing five times, ${hand}-handed. The closer the numbers in each column, the more the game can trust them.`),
    status, rate,
    el('div.scroll', {}, el('table.card', {},
      el('thead', {}, el('tr', {}, ['Swing', 'Speed', 'Face', 'Path', 'Tempo'].map((t) => el('th', {}, t)))), table, foot)),
    el('p', {}, 'Speed is how fast the phone turns through the ball, in degrees per second. R and L are right and left of target.'),
    el('div', { style: 'display:grid;gap:12px;margin-top:22px' },
      el('button.plain', { type: 'button', onclick: () => { reader.reset(); motion.playFake(randomFake(hand)); } }, 'Try a sample swing'), saveButton)));
  setTimeout(() => { if (!motion.live) rate.textContent = problem(access); }, 1200);

  function addSwing(s) {
    swings.push(s);
    table.append(el('tr', {},
      el('td', {}, `${swings.length}${s.fake ? ' sample' : ''}`), el('td', {}, (s.speed * DEG).toFixed(0)), el('td', {}, angle(s.face)), el('td', {}, angle(s.path)), el('td', {}, `${s.tempo.toFixed(1)} : 1`)));
    if (swings.length < 2) return;
    const spread = (pick) => { const v = swings.map(pick); return Math.max(...v) - Math.min(...v); };
    foot.replaceChildren(el('tr', {}, el('td', {}, 'Spread'),
      el('td', {}, (spread((x) => x.speed) * DEG).toFixed(0)), el('td', {}, `${spread((x) => x.face).toFixed(0)}°`), el('td', {}, `${spread((x) => x.path).toFixed(0)}°`), el('td', {}, spread((x) => x.tempo).toFixed(1))));
  }

  motion.onsample = (sample) => {
    if (motion.live) rate.textContent = `${motion.rate.toFixed(0)} readings a second.`;
    const event = reader.process(sample);
    if (event?.type === 'set') sound.ready();
    if (event?.type === 'impact') crack(event);
    if (event?.type === 'swing') {
      addSwing({ ...event.swing, fake: motion.faking });
      if (!motion.faking) {
        const { swing } = event, index = swings.length;
        // Wait for the follow-through, then keep the raw readings around the swing.
        setTimeout(() => {
          const end = swing.impactTime + 1;
          logs.push({ index, swing, rows: motion.log.filter((r) => r[2] > swing.impactTime - swing.downswing - swing.backswing - 1.5 && r[2] < end) });
          saveButton.disabled = false;
        }, 1100);
      }
      setTimeout(() => reader.reset(), 1500);
    }
    status.textContent = { set: 'Swing', swinging: 'Swinging', done: 'Got it' }[reader.state] ?? reader.hint;
  };

  async function saveLogs() {
    const lines = ['# app=phone-golf', `# hand=${hand}`, `# device=${navigator.userAgent}`, '# kind o: orientation in degrees. kind m: rotation rate in degrees/s, acceleration in m/s^2', `swing,${LOG_COLUMNS}`];
    for (const { index, swing, rows } of logs) {
      lines.push(`# swing ${index}: ${JSON.stringify({ ...swing, arc: undefined })}`);
      for (const row of rows) lines.push([index, ...row.map((v) => (typeof v === 'number' ? Number(v.toFixed(5)) : v ?? ''))].join(','));
    }
    const name = `phone-golf-swings-${new Date().toISOString().slice(0, 19).replace(/\D/g, '')}.csv`;
    const file = new File([lines.join('\n')], name, { type: 'text/csv' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    el('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
