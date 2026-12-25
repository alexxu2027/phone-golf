// Screens and the shot loop: aim, swing, watch, result.
import { CLUBS, MAX_CLUBS, CARRY_LIMITS, clubById, fillYardages } from './clubs.js';
import { YARD, DEG } from './flight.js';
import { newRound, recordShot, standings, playShot, suggestClub, powerNeeded, formatMiss, makeHole, MAX_MISS } from './game.js';
import { load, save, newPlayer, forGame, PLAYER_COLORS } from './players.js';
import { Scene } from './render.js';
import { ThumbSwing, TOP } from './thumb.js';
import * as sound from './sound.js';
import { el, segmented } from './dom.js';
import { Motion } from './motion.js';
import { learnNormal, toShot, WARMUPS } from './swing.js';
import { phoneSwing, beforeYouSwing, swingLab, keepAwake } from './phone.js';

const ui = document.getElementById('ui');
const canvas = document.getElementById('scene');
const scene = new Scene(canvas);
const state = load();
const motion = new Motion();
let round = null;
let shotView = null; // { club, aim, need } while a player is setting up
let frame = null; // draws the current scene; called on every animation frame

// ---------- small helpers ----------

const show = (...nodes) => { ui.replaceChildren(...nodes); };
const seconds = () => performance.now() / 1000;

function loop() {
  if (frame) frame();
  requestAnimationFrame(loop);
}

window.addEventListener('resize', () => scene.resize());

// ---------- home ----------

function homeScreen() {
  round = null;
  motion.onsample = null;
  keepAwake(false);
  const hole = makeHole(11, [120, 135], 'breezy');
  scene.setHole(hole);
  frame = () => scene.draw({ camera: scene.teeCamera(Math.sin(seconds() / 9) * 0.03), ball: { x: 0, y: 0, z: 0 } });

  const start = el('button.big', { type: 'button', onclick: startRound }, 'Play closest to the pin');
  const refresh = () => { start.disabled = state.playing.length === 0; save(state); };
  const list = el('ul.players', {}, state.players.map((p) => el('li', {},
    el('label', {},
      el('input', {
        type: 'checkbox', checked: state.playing.includes(p.id),
        onchange: (e) => {
          state.playing = state.players.filter((q) => (q.id === p.id ? e.target.checked : state.playing.includes(q.id))).map((q) => q.id);
          refresh();
        },
      }),
      el('span', {}, p.name)),
    el('button.text', { type: 'button', onclick: () => bagScreen(p), 'aria-label': `Edit ${p.name}'s bag` }, 'Edit bag'))));

  const strict = el('div', { hidden: state.mode !== 'phone' });
  const option = (label, control) => el('div', {}, el('div.label', {}, label), control);
  show(el('div.page.home', {},
    el('header.home-head', {}, el('h1', {}, 'Phone Golf'), el('p', {}, 'Closest to the pin, wherever you have a minute.')),
    el('div.sheet', {},
      el('div.row.spread', {}, el('h2', {}, 'Who’s playing'),
        state.players.length < PLAYER_COLORS.length && el('button.text', { type: 'button', onclick: () => bagScreen(newPlayer(), true) }, 'Add player')),
      list,
      el('div.options', {},
        option('Swing with', segmented([['thumb', 'Thumb'], ['phone', 'Phone as club']], state.mode, (v) => { state.mode = v; strict.hidden = v !== 'phone'; refresh(); })),
        strict,
        option('Shots each', segmented([[3, '3'], [5, '5'], [9, '9']], state.holes, (v) => { state.holes = v; refresh(); })),
        option('Wind', segmented([['calm', 'Calm'], ['breezy', 'Breezy'], ['windy', 'Windy']], state.wind, (v) => { state.wind = v; refresh(); }))),
      start)));
  strict.append(option('How much a crooked swing costs you', segmented([['easy', 'A little'], ['normal', 'Some'], ['real', 'All of it']], state.forgiveness, (v) => { state.forgiveness = v; refresh(); })),
    el('button.text', { type: 'button', style: 'padding-left:0;margin-top:8px', onclick: openLab }, 'Test your swing'));
  refresh();
}

async function openLab() {
  sound.unlock();
  const access = await motion.start();
  frame = null;
  swingLab({ show, motion, access, players: state.players, back: () => { motion.onsample = null; homeScreen(); } });
}

// ---------- bag ----------

function bagScreen(player, isNew = false) {
  const draft = structuredClone(player);
  const page = el('div.page');
  const note = el('p.warn', { role: 'status' });
  const saveButton = el('button.big', { type: 'button', onclick: done }, isNew ? 'Add player' : 'Save bag');
  const inputs = new Map();

  function refresh() {
    const filled = fillYardages(draft.entered);
    for (const [id, input] of inputs) input.placeholder = filled[id];
    const n = draft.bag.length;
    note.textContent = n > MAX_CLUBS ? `That’s ${n} clubs. Take out ${n - MAX_CLUBS} to get to ${MAX_CLUBS}.` : n === 0 ? 'Pick at least one club.' : '';
    saveButton.disabled = n === 0 || n > MAX_CLUBS;
  }

  function done() {
    draft.name = draft.name.trim() || `Player ${state.players.length + (isNew ? 1 : 0)}`;
    if (isNew) { state.players.push(draft); state.playing.push(draft.id); } else { state.players = state.players.map((p) => (p.id === draft.id ? draft : p)); }
    save(state);
    homeScreen();
  }

  const rows = CLUBS.map((club) => {
    const input = el('input', {
      type: 'number', inputMode: 'numeric', min: CARRY_LIMITS[0], max: CARRY_LIMITS[1], value: draft.entered[club.id] ?? '',
      'aria-label': `${club.name} carry in yards`,
      oninput: () => {
        const v = Math.round(Number(input.value));
        if (v >= CARRY_LIMITS[0] && v <= CARRY_LIMITS[1]) draft.entered[club.id] = v; else delete draft.entered[club.id];
        refresh();
      },
      // Show what was really kept, so an impossible number doesn't look saved.
      onchange: () => { input.value = draft.entered[club.id] ?? ''; },
    });
    inputs.set(club.id, input);
    const row = el(draft.bag.includes(club.id) ? 'tr' : 'tr.out', {},
      el('td', {}, el('label', {}, el('input', {
        type: 'checkbox', checked: draft.bag.includes(club.id),
        onchange: (e) => {
          draft.bag = CLUBS.map((c) => c.id).filter((id) => (id === club.id ? e.target.checked : draft.bag.includes(id)));
          row.classList.toggle('out', !e.target.checked);
          refresh();
        },
      }), club.name)),
      el('td', {}, input, ' yd'));
    return row;
  });

  page.append(
    el('div.row.spread', {}, el('h1', {}, isNew ? 'New player' : 'Your bag'), el('button.text', { type: 'button', onclick: homeScreen }, 'Cancel')),
    el('h2', {}, 'Name'),
    el('input.field', { type: 'text', value: draft.name, maxLength: 20, placeholder: 'Name', 'aria-label': 'Name', autocomplete: 'off', oninput: (e) => { draft.name = e.target.value; } }),
    el('h2', {}, 'Swings'),
    segmented([['right', 'Right-handed'], ['left', 'Left-handed']], draft.hand, (v) => { draft.hand = v; }),
    el('h2', {}, 'Clubs and carry'),
    el('p', {}, `Pick up to ${MAX_CLUBS}. Enter how far each one usually flies in the air. Leave any blank and we’ll estimate it from the others.`),
    el('table.clubs', {}, el('tbody', {}, rows)),
    draft.swing && el('div', {}, el('h2', {}, 'Your normal swing'),
      el('p', {}, 'Learned from your warm-ups. Every phone shot is compared with it.'),
      el('button.plain', { type: 'button', style: 'margin-top:10px', onclick: (e) => { draft.swing = null; e.target.disabled = true; e.target.textContent = 'You’ll warm up next round'; } }, 'Warm up again next round')),
    !isNew && state.players.length > 1 && el('p', {}, el('button.text', {
      type: 'button',
      onclick: () => {
        if (!confirm(`Remove ${player.name}?`)) return;
        state.players = state.players.filter((p) => p.id !== player.id);
        state.playing = state.playing.filter((id) => id !== player.id);
        save(state);
        homeScreen();
      },
    }, 'Remove this player')),
    el('div.foot', {}, note, saveButton));
  show(page);
  refresh();
}

// ---------- a round ----------

async function startRound() {
  sound.unlock();
  let access = null;
  if (state.mode === 'phone') {
    access = await motion.start(); // iPhones only allow asking during a tap
    keepAwake(true);
  }
  const players = state.players.filter((p) => state.playing.includes(p.id)).map(forGame);
  round = newRound({ players, holes: state.holes, wind: state.wind });
  round.mode = state.mode;
  round.access = access;
  if (round.mode === 'phone' && !state.safetySeen) {
    frame = null;
    beforeYouSwing({ show, access, next: () => { state.safetySeen = true; save(state); nextTurn(); }, back: homeScreen });
    return;
  }
  nextTurn();
}

const marksOnHole = () => round.shots.flatMap((shots, i) => {
  const s = shots[round.hole];
  return s && s.lie !== 'water' ? [{ ...s.flight.rest, color: PLAYER_COLORS[i] }] : [];
});

function nextTurn() {
  if (round.done) return resultsScreen();
  const hole = round.holes[round.hole];
  scene.setHole(hole);
  shotView = { club: suggestClub(hole, round.players[round.turn]), aim: 0 };
  aimScreen();
}

function windArrow(wind) {
  const box = el('div.wind');
  const turn = wind.angle / DEG;
  box.innerHTML = wind.mph === 0 ? '' : `<svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true"><path transform="rotate(${turn})" d="M0-15 9 0H3.5V14h-7V0H-9z" fill="currentColor"/></svg>`;
  box.append(wind.mph === 0 ? 'No wind' : `${wind.mph} mph`);
  return box;
}

function hud() {
  const hole = round.holes[round.hole], player = round.players[round.turn];
  return el('div.hud', {},
    el('div', {},
      el('div.who', {}, `${round.players.length > 1 ? `${player.name}, shot` : 'Shot'} ${round.hole + 1} of ${round.holes.length}`),
      el('div.yards', {}, String(Math.round(hole.distance / YARD)), el('small', {}, 'yd'))),
    windArrow(hole.wind));
}

function aimScreen() {
  const hole = round.holes[round.hole], player = round.players[round.turn];
  const clubs = [...player.bag].sort((a, b) => player.yardages[b] - player.yardages[a]);
  const name = el('strong'), info = el('span');
  const longer = el('button.plain', { type: 'button', 'aria-label': 'Longer club', onclick: () => pick(-1) }, '‹');
  const shorter = el('button.plain', { type: 'button', 'aria-label': 'Shorter club', onclick: () => pick(1) }, '›');
  let reach = 0;

  function pick(step) {
    const i = Math.max(0, Math.min(clubs.length - 1, clubs.indexOf(shotView.club) + step));
    shotView.club = clubs[i];
    name.textContent = clubById(shotView.club).name;
    const need = powerNeeded(hole, player, shotView.club);
    shotView.need = need;
    info.textContent = `${player.yardages[shotView.club]} yd carry, ${need === null ? 'won’t reach' : `swing ${Math.round(need * 100)}%`}`;
    reach = Math.min(player.yardages[shotView.club] * YARD, hole.distance * 1.25);
    longer.disabled = i === 0;
    shorter.disabled = i === clubs.length - 1;
  }

  show(hud(), el('div.gap'),
    el('div.tray', {},
      el('div.club', {}, longer, el('div', { 'aria-live': 'polite' }, name, info), shorter),
      el('button.big', { type: 'button', onclick: () => { stopAiming(); sound.unlock(); if (round.mode === 'phone') phoneScreen(); else thumbScreen(); } }, 'Swing'),
      el('p.hint', {}, 'Drag across the hole to aim.')));
  pick(0);
  const marks = marksOnHole();
  frame = () => scene.draw({ camera: scene.teeCamera(shotView.aim), ball: { x: 0, y: 0, z: 0 }, aim: { angle: shotView.aim, reach }, marks });
  startAiming();
}

let dragFrom = null;
function startAiming() {
  canvas.onpointerdown = (e) => { dragFrom = { x: e.clientX, aim: shotView.aim }; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => {
    if (!dragFrom) return;
    // The scene follows the finger, as if you were turning your head.
    const perPixel = 1 / scene.teeCamera(0).f;
    shotView.aim = Math.max(-0.6, Math.min(0.6, dragFrom.aim - (e.clientX - dragFrom.x) * perPixel));
  };
  canvas.onpointerup = canvas.onpointercancel = () => { dragFrom = null; };
}
function stopAiming() {
  canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
  dragFrom = null;
}

// ---------- thumb swing ----------

function thumbScreen() {
  const player = round.players[round.turn];
  const swing = new ThumbSwing(player.hand);
  const ZERO = 0.16, SPAN = TOP + ZERO + 0.02;
  const at = (v) => `${((v + ZERO) / SPAN) * 100}%`;
  const mark = el('i.mark'), set = el('i.set', { hidden: true }), line = el('i.line');
  mark.style.left = at(0);
  line.style.left = at(0);
  line.style.marginLeft = '-2px';
  const parts = [line];
  if (shotView.need) {
    const need = el('i.need');
    need.style.left = at(shotView.need - 0.02);
    need.style.width = `${(0.04 / SPAN) * 100}%`;
    parts.push(need);
  }
  const button = el('button.big', { type: 'button' }, 'Start swing');
  const hint = el('p.hint', {}, 'Tap to start, tap for power, then tap as the marker crosses the white line.');
  const back = el('button.text', { type: 'button', onclick: () => { ui.onpointerdown = null; aimScreen(); } }, 'Change club or aim');
  const tray = el('div.tray', {}, el('div.meter', { 'aria-hidden': 'true' }, parts, set, mark), hint, button, el('div', { style: 'text-align:center' }, back));
  hint.style.margin = '10px auto 12px';
  show(hud(), el('div.gap'), tray);

  const camera = scene.teeCamera(shotView.aim), marks = marksOnHole();
  let finished = false;
  const finish = (result) => {
    if (!result || finished) return;
    finished = true;
    sound.strike(result.power);
    flyShot(result);
  };
  const tap = () => {
    const result = swing.tap(seconds());
    if (swing.phase === 'back') { button.textContent = 'Set power'; back.style.visibility = 'hidden'; }
    if (swing.phase === 'down') button.textContent = 'Strike';
    finish(result);
  };
  // Act on touch, not on release: timing matters here. Keyboard still works through click.
  button.onpointerdown = (e) => { e.preventDefault(); tap(); };
  button.onclick = (e) => { if (e.detail === 0) tap(); };
  frame = () => {
    const result = swing.update(seconds());
    mark.style.left = at(Math.max(-ZERO, swing.marker));
    if (swing.power !== null) { set.hidden = false; set.style.left = at(swing.power); button.textContent = 'Strike'; }
    scene.draw({ camera, ball: { x: 0, y: 0, z: 0 }, marks });
    finish(result);
  };
}

// ---------- phone swing ----------

function phoneScreen() {
  const player = round.players[round.turn];
  const common = {
    show, motion, access: round.access, hand: player.hand, back: aimScreen,
    thumb: () => { round.mode = 'thumb'; thumbScreen(); },
  };
  const swings = [];
  const camera = scene.teeCamera(shotView.aim), marks = marksOnHole();
  frame = () => scene.draw({ camera, ball: { x: 0, y: 0, z: 0 }, marks });

  const warmUp = () => phoneSwing({
    ...common,
    title: `Warm-up ${swings.length + 1} of ${WARMUPS}`,
    detail: 'Make a normal full swing. The game learns what 100% means for you.',
    onswing: (swing) => {
      swings.push(swing);
      if (swings.length < WARMUPS) return warmUp();
      player.swing = learnNormal(swings);
      // Sample swings only count for this round; they aren't how the player really swings.
      if (!swings.some((s) => s.fake)) {
        state.players.find((p) => p.id === player.id).swing = player.swing;
        save(state);
      }
      real();
    },
  });
  const real = () => phoneSwing({
    ...common,
    title: clubById(shotView.club).name,
    detail: shotView.need ? `Swing about ${Math.round(shotView.need * 100)}%.` : 'Give it everything.',
    waitForRaise: true,
    onswing: (swing) => flyShot(toShot(swing, player.swing, state.forgiveness)),
  });
  if (player.swing) real(); else warmUp();
}

// ---------- ball in the air ----------

function flyShot(swing) {
  const hole = round.holes[round.hole], player = round.players[round.turn];
  const shot = playShot(hole, player, shotView.club, swing, shotView.aim);
  shot.swing = swing;
  const points = shot.flight.points, total = points.at(-1).t;
  const marks = marksOnHole();
  const from = scene.teeCamera(shotView.aim);
  const smooth = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
  const began = seconds();
  let i = 0, landed = false, ended = false, eye = null;

  show(hud(), el('div.gap'));
  const skip = () => { i = points.length - 1; };
  setTimeout(() => { if (!ended) canvas.onpointerdown = skip; }, 600);

  frame = () => {
    const t = seconds() - began;
    while (i < points.length - 1 && points[i + 1].t <= t) i++;
    const ball = points[i];
    // The camera moves to the green over the second half of the flight.
    const k = smooth((ball.t / shot.flight.flightTime - 0.42) / 0.5);
    const target = scene.greenCamera(ball);
    eye = eye ? Scene.blend(eye, target, 0.12) : target;
    scene.draw({ camera: Scene.blend(from, eye, k), ball: shot.holed && i === points.length - 1 ? null : ball, trail: points.slice(0, i + 1).filter((_, n) => n % 3 === 0 || n === i), marks });
    if (!landed && ball.t >= shot.flight.flightTime) { landed = true; shot.lie === 'water' && total - ball.t < 0.05 ? sound.splash() : sound.land(); }
    if (!ended && i === points.length - 1) {
      ended = true;
      canvas.onpointerdown = null;
      if (shot.holed) sound.holed();
      shotResult(shot);
    }
  };
}

function describe(shot) {
  const hole = round.holes[round.hole];
  if (shot.holed) return 'Hole in one.';
  if (shot.lie === 'water') return `In the water, so it counts as ${formatMiss(MAX_MISS)}.`;
  const { rest } = shot.flight;
  const long = rest.y - hole.pin.y, side = rest.x;
  const parts = [];
  if (Math.abs(long) > 1) parts.push(`${formatMiss(Math.abs(long))} ${long > 0 ? 'long' : 'short'}`);
  if (Math.abs(side) > 1) parts.push(`${formatMiss(Math.abs(side))} ${side > 0 ? 'right' : 'left'}`);
  const where = { green: 'On the green', fringe: 'On the fringe', bunker: 'In the sand', rough: 'In the rough' }[shot.lie];
  const cap = shot.toPin > MAX_MISS ? ` Counts as ${formatMiss(MAX_MISS)}, the most a shot can cost.` : '';
  return `${where}${parts.length ? `, ${parts.join(' and ')}` : ''}.${cap}`;
}

function describeSwing({ power, face, path, tempo }) {
  const way = (v) => `${Math.round(Math.abs(v))}° ${v > 0 ? 'right' : 'left'}`;
  const parts = [`${Math.round(power * 100)}% swing`, `face ${Math.round(Math.abs(face)) === 0 ? 'square' : way(face)}`];
  if (Math.round(Math.abs(path)) > 0) parts.push(`path ${way(path)}`);
  if (tempo) parts.push(`tempo ${tempo.toFixed(1)} to 1`);
  return `${parts.join(', ')}.`;
}

function shotResult(shot) {
  // Describe the shot before recording it, because recording moves the round on to the next hole.
  const head = hud();
  const story = `${describe(shot)} ${describeSwing(shot.swing)}`;
  recordShot(round, shot);
  const next = round.done ? 'See results' : round.players.length > 1 ? `Pass to ${round.players[round.turn].name}` : 'Next shot';
  show(head, el('div.gap'),
    el('div.tray', { role: 'status' },
      el('div.result', {}, shot.holed ? 'Holed it!' : shot.lie === 'water' ? 'Splash' : formatMiss(shot.toPin)),
      el('p', {}, story),
      el('button.big', { type: 'button', onclick: nextTurn }, next)));
}

function resultsScreen() {
  const table = standings(round);
  const solo = table.length === 1;
  const tied = !solo && table[0].total === table[1].total;
  const average = table[0].total / round.holes.length;
  const heading = solo ? `${formatMiss(average)} average` : tied ? 'It’s a tie' : `${table[0].player.name} wins`;
  const cell = (s) => (s.holed ? 'Holed' : formatMiss(s.miss));
  show(el('div.page', {},
    el('h1', {}, heading),
    el('p', {}, solo ? `Closest: ${formatMiss(table[0].best)}. Lower is better.` : 'Lowest total distance from the pin wins.'),
    el('div.scroll', {}, el('table.card', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Shot'), el('th', {}, 'Yards'), table.map((r) => el('th', {}, r.player.name)))),
      el('tbody', {}, round.holes.map((hole, i) => el('tr', {},
        el('td', {}, String(i + 1)), el('td', {}, String(Math.round(hole.distance / YARD))),
        table.map((r) => el('td', {}, cell(round.shots[r.index][i])))))),
      el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), el('td'), table.map((r) => el('td', {}, formatMiss(r.total))))))),
    el('div', { style: 'display:grid;gap:12px;margin-top:26px' },
      el('button.big', { type: 'button', onclick: startRound }, 'Play again'),
      el('button.plain', { type: 'button', onclick: homeScreen }, 'Change players or settings'))));
  frame = null;
}

homeScreen();
loop();
