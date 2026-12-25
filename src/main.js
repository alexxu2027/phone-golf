// Screens and the shot loop: aim, swing, watch, result.
import { CLUBS, MAX_CLUBS, CARRY_LIMITS, PUTTER, clubById, fillYardages } from './clubs.js';
import { YARD, DEG, puttSpeed } from './flight.js';
import { newRound, recordShot, standings, playShot, suggestClub, powerNeeded, formatMiss, makeHole, surfaceOf, MAX_MISS } from './game.js';
import { newCourseRound, planShot, takeShot, leaderboard, formatToPar, scoreName, packRound, unpackRound } from './course.js';
import { dailyPlan, today } from './daily.js';
import { noteRound, noteClosest, noteDaily, streakOn } from './records.js';
import { load, save, newPlayer, forGame, PLAYER_COLORS } from './players.js';
import { Scene } from './render.js';
import { makeMap, drawMap } from './map.js';
import { ThumbSwing, TOP } from './thumb.js';
import * as sound from './sound.js';
import { strikeQuality, explain, formatLeft, repeatability } from './coach.js';
import { el, segmented } from './dom.js';
import { Motion } from './motion.js';
import { learnNormal, toShot, toPutt, WARMUPS, PUTT_SETTINGS, PUTT_PACE, CHIP_SETTINGS, CHIP_POWER } from './swing.js';
import { phoneSwing, beforeYouSwing, swingLab, swingArc, keepAwake, randomFake } from './phone.js';

const ui = document.getElementById('ui');
const canvas = document.getElementById('scene');
const scene = new Scene(canvas);
const state = load();
const motion = new Motion();
let round = null;
let shotView = null; // the shot being set up: { hole (as seen from the ball), club, aim, need, attack }
let frame = null; // draws the current scene; called on every animation frame

// ---------- small helpers ----------

const show = (...nodes) => { ui.replaceChildren(...nodes); };
const seconds = () => performance.now() / 1000;
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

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

  const start = el('button.big', { type: 'button', onclick: () => startRound() }, 'Play');
  const refresh = () => { start.disabled = state.playing.length === 0; describeGame(); save(state); };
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
  const count = el('div'), wind = el('div'), about = el('p.fine', { style: 'margin-top:8px' });
  const describeGame = () => {
    count.hidden = state.game !== 'pin';
    wind.hidden = state.game === 'daily';
    about.textContent = aboutGame();
  };
  const saved = unpackRound(state.saved);
  const option = (label, control) => el('div', {}, el('div.label', {}, label), control);
  show(el('div.page.home', {},
    el('header.home-head', {}, el('h1', {}, 'Phone Golf'), el('p', {}, 'A few shots, wherever you have a minute.')),
    el('div.sheet', {},
      el('div.row.spread', {}, el('h2', {}, 'Who’s playing'),
        state.players.length < PLAYER_COLORS.length && el('button.text', { type: 'button', onclick: () => bagScreen(newPlayer(), true) }, 'Add player')),
      list,
      el('div.options', {},
        option('Game', Object.assign(segmented([['pin', 'Closest to the pin'], ['daily', 'Daily hole'], ['course', 'Three holes'], ['nine', 'Nine holes']], state.game, (v) => { state.game = v; refresh(); }), { className: 'seg two' })), about,
        option('Swing with', segmented([['thumb', 'Thumb'], ['phone', 'Phone as club']], state.mode, (v) => { state.mode = v; strict.hidden = v !== 'phone'; refresh(); })),
        strict,
        count,
        wind),
      start,
      saved && el('button.plain', { type: 'button', style: 'width:100%;margin-top:12px', onclick: () => startRound(saved) }, `Carry on with ${saved.date ? 'the daily hole' : `hole ${saved.hole + 1} of ${saved.holes.length}`}`),
      el('button.text', { type: 'button', style: 'display:block;margin:10px auto 0', onclick: bestsScreen }, 'Best rounds and shots'))));
  wind.append(option('Wind', segmented([['calm', 'Calm'], ['breezy', 'Breezy'], ['windy', 'Windy']], state.wind, (v) => { state.wind = v; refresh(); })));
  count.append(option('Shots each', segmented([[3, '3'], [5, '5'], [9, '9']], state.holes, (v) => { state.holes = v; refresh(); })));
  strict.append(option('How much a crooked swing costs you', segmented([['easy', 'A little'], ['normal', 'Some'], ['real', 'All of it']], state.forgiveness, (v) => { state.forgiveness = v; refresh(); })),
    el('button.text', { type: 'button', style: 'padding-left:0;margin-top:8px', onclick: openLab }, 'Test your swing'));
  refresh();
}

const recordOf = (id) => (state.records[id] ??= {});
const niceDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const inARow = (n) => (n > 1 ? `${n} days in a row` : '');

function aboutGame() {
  if (state.game === 'pin') return 'One shot at each green. Lowest total distance wins.';
  if (state.game === 'course') return 'A par 4, a par 3 and a par 5, putting included.';
  if (state.game === 'nine') return 'The full nine, par 36. You can leave and carry on later.';
  const date = today(), plan = dailyPlan(date), me = state.playing.length === 1 ? state.records[state.playing[0]] : null;
  if (me?.daily?.date === date) return `You took ${me.daily.strokes} on today’s par ${me.daily.par}. ${[inARow(me.daily.streak), 'another go is just practice'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())}.`;
  const streak = streakOn(me, date);
  return `${niceDate(date)}: ${plan.name}, par ${plan.par}. Everyone gets the same hole, sized to their own clubs. Your first finish counts.${streak ? ` Play today to make it ${streak + 1} days in a row.` : ''}`;
}

function bestsScreen() {
  const rows = (p) => {
    const r = state.records[p.id] ?? {}, list = [];
    if (r.closest) list.push(['Closest tee shot', r.closest.left === 0 ? `Hole in one, ${r.closest.yards} yd` : `${formatMiss(r.closest.left)} from ${r.closest.yards} yd, ${clubById(r.closest.club).name}`]);
    for (const n of [3, 5, 9]) if (r[`pin${n}`] !== undefined) list.push([`Closest to the pin, ${n} shots`, `${formatMiss(r[`pin${n}`])} average`]);
    if (r.course !== undefined) list.push(['Three holes', `${r.course} (${formatToPar(r.course - 12)})`]);
    if (r.nine !== undefined) list.push(['Nine holes', `${r.nine} (${formatToPar(r.nine - 36)})`]);
    if (r.daily) list.push([`Daily hole, ${niceDate(r.daily.date)}`, [scoreName(r.daily.strokes, r.daily.par), inARow(streakOn(r, today()))].filter(Boolean).join(', ')]);
    return list;
  };
  show(el('div.page', {},
    el('div.row.spread', {}, el('h1', {}, 'Your bests'), el('button.text', { type: 'button', onclick: homeScreen }, 'Done')),
    el('p', {}, 'Kept on this phone only. Clearing your browser’s data removes them. Sample swings don’t count.'),
    state.players.map((p) => el('section', {}, el('h2', {}, p.name),
      rows(p).length ? el('table.card.bests', {}, el('tbody', {}, rows(p).map(([a, b]) => el('tr', {}, el('td', {}, a), el('td', {}, b))))) : el('p', {}, 'Nothing yet. Finish a round and it shows up here.')))));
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
    el('p', {}, `Pick up to ${MAX_CLUBS}; your putter makes 14. Enter how far each one usually flies in the air. Leave any blank and we’ll estimate it from the others.`),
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

/** Starts the chosen game, or picks up the round given. */
async function startRound(resumed = null) {
  sound.unlock();
  let access = null;
  const mode = resumed?.mode ?? state.mode;
  if (mode === 'phone') {
    access = await motion.start(); // iPhones only allow asking during a tap
    keepAwake(true);
  }
  const players = state.players.filter((p) => state.playing.includes(p.id)).map(forGame);
  round = resumed ?? {
    pin: () => newRound({ players, holes: state.holes, wind: state.wind }),
    course: () => newCourseRound({ players, wind: state.wind }),
    nine: () => newCourseRound({ players, wind: state.wind, count: 9 }),
    daily: () => newCourseRound({ players, date: today() }),
  }[state.game]();
  round.mode = mode;
  round.access = access;
  if (round.mode === 'phone' && !state.safetySeen) {
    frame = null;
    beforeYouSwing({ show, access, next: () => { state.safetySeen = true; save(state); nextTurn(); }, back: homeScreen });
    return;
  }
  nextTurn();
}

/** Where the other players finished, in closest to the pin. */
const marksOnHole = () => (round.course ? [] : round.shots).flatMap((shots, i) => {
  const s = shots[round.hole];
  return s && s.lie !== 'water' ? [{ ...s.flight.rest, color: PLAYER_COLORS[i] }] : [];
});

/** Keeps a round on a course safe in case the page closes. */
function keepRound() {
  if (!round.course) return;
  state.saved = round.done ? null : packRound(round);
  save(state);
}

function leaveRound() {
  if (!round.course && !confirm('Leave this round? It won’t be saved.')) return;
  stopAiming();
  homeScreen();
}

function nextTurn() {
  if (round.done) return resultsScreen();
  const hole = round.holes[round.hole], player = round.players[round.turn];
  if (round.course) {
    const { view, club, attack } = planShot(hole, player, round.ball, round.lie);
    shotView = { hole: view, club, attack, aim: 0 };
  } else {
    shotView = { hole, club: suggestClub(hole, player), attack: true, aim: 0 };
  }
  scene.setHole(shotView.hole);
  aimScreen();
}

const putting = () => shotView.club === PUTTER.id;
const cameraBehind = (aim) => (putting() ? scene.puttCamera(aim) : scene.teeCamera(aim));

function windArrow(wind) {
  const box = el('div.wind');
  const turn = wind.angle / DEG;
  box.innerHTML = wind.mph === 0 ? '' : `<svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true"><path transform="rotate(${turn})" d="M0-15 9 0H3.5V14h-7V0H-9z" fill="currentColor"/></svg>`;
  box.append(wind.mph === 0 ? 'No wind' : `${wind.mph} mph`);
  return box;
}

/** map: the overhead map, while aiming. */
function hud(map = null) {
  const { hole } = shotView, player = round.players[round.turn];
  const several = round.players.length > 1;
  const [number, unit] = formatLeft(Math.hypot(hole.pin.x, hole.pin.y)).split(' ');
  const { par, name } = round.holes[round.hole];
  return el('div.hud', {},
    el('div', {},
      el('div.who', {}, round.course
        ? `${several ? `${player.name}, ` : ''}${round.date ? name : `${several ? 'hole' : 'Hole'} ${round.hole + 1}`}, par ${par}`
        : `${several ? `${player.name}, shot` : 'Shot'} ${round.hole + 1} of ${round.holes.length}`),
      el('div.yards', {}, number, el('small', {}, unit)),
      round.course && el('div.who', {}, `${LIE_NAMES[round.lie]}, stroke ${round.strokes + 1}`)),
    putting() ? null : el('div.side', {}, windArrow(hole.wind), map));
}

const LIE_NAMES = { tee: 'Tee', fairway: 'Fairway', rough: 'Rough', bunker: 'Sand', green: 'Green', fringe: 'Fringe', water: 'Water' };

/** "Uphill, breaks left" for the putt ahead. */
function readGreen({ slope }) {
  const parts = [];
  if (Math.abs(slope?.y ?? 0) > 0.004) parts.push(slope.y > 0 ? 'uphill' : 'downhill');
  if (Math.abs(slope?.x ?? 0) > 0.004) parts.push(`breaks ${slope.x > 0 ? 'left' : 'right'}`);
  return parts.length ? parts.join(', ') : 'flat';
}

function aimScreen() {
  const { hole } = shotView, player = round.players[round.turn];
  const lie = round.course ? round.lie : 'tee';
  const clubs = lie === 'green' ? [] : [...player.bag].sort((a, b) => player.yardages[b] - player.yardages[a]);
  if (lie === 'green' || lie === 'fringe') clubs.push(PUTTER.id);
  const name = el('strong'), info = el('span');
  const longer = el('button.plain', { type: 'button', 'aria-label': 'Longer club', onclick: () => pick(-1) }, '‹');
  const shorter = el('button.plain', { type: 'button', 'aria-label': 'Shorter club', onclick: () => pick(1) }, '›');
  const map = makeMap();
  let reach = 0, drawn = '';

  function pick(step) {
    const i = Math.max(0, Math.min(clubs.length - 1, clubs.indexOf(shotView.club) + step));
    shotView.club = clubs[i];
    name.textContent = clubById(shotView.club).name;
    const need = shotView.attack ? powerNeeded(hole, player, shotView.club) : 1;
    shotView.need = need;
    if (putting()) {
      info.textContent = `${formatLeft(hole.distance)}, ${readGreen(hole)}`;
      reach = hole.distance;
    } else {
      info.textContent = `${player.yardages[shotView.club]} yd carry, ${need === null ? 'won’t reach' : `swing ${Math.round(need * 100)}%`}`;
      reach = Math.min(player.yardages[shotView.club] * YARD, hole.distance * 1.25);
    }
    longer.disabled = i === 0;
    shorter.disabled = i === clubs.length - 1;
    map.hidden = putting();
  }

  show(hud(map), el('div.gap'),
    el('div.tray', {},
      el('div.club', {}, longer, el('div', { 'aria-live': 'polite' }, name, info), shorter),
      el('button.big', { type: 'button', onclick: () => { stopAiming(); sound.unlock(); if (round.mode === 'phone') phoneScreen(); else thumbScreen(); } }, putting() ? 'Putt' : 'Swing'),
      el('div.row.spread.under', {}, el('p.hint', {}, putting() ? 'Drag to aim. The dashes drift downhill.' : 'Drag across the hole to aim.'), el('button.text', { type: 'button', onclick: leaveRound }, 'Leave'))));
  pick(0);
  const marks = marksOnHole();
  frame = () => {
    const aim = { angle: shotView.aim, reach };
    scene.draw({ camera: cameraBehind(shotView.aim), ball: { x: 0, y: 0, z: 0 }, aim, marks, putting: putting() });
    if (!map.hidden && drawn !== `${aim.angle} ${reach}`) { drawMap(map, hole, aim); drawn = `${aim.angle} ${reach}`; }
  };
  startAiming();
}

let dragFrom = null;
function startAiming() {
  canvas.onpointerdown = (e) => { dragFrom = { x: e.clientX, aim: shotView.aim }; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => {
    if (!dragFrom) return;
    // The scene follows the finger, as if you were turning your head.
    const perPixel = 1 / cameraBehind(0).f;
    const most = round.course ? 1.2 : 0.6;
    shotView.aim = Math.max(-most, Math.min(most, dragFrom.aim - (e.clientX - dragFrom.x) * perPixel));
  };
  canvas.onpointerup = canvas.onpointercancel = () => { dragFrom = null; };
}
function stopAiming() {
  canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
  dragFrom = null;
}

// ---------- thumb swing ----------

const PUTT_FACE = 0.35;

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

  const camera = cameraBehind(shotView.aim), marks = marksOnHole();
  let finished = false;
  const finish = (result) => {
    if (!result || finished) return;
    finished = true;
    // A putter face barely twists, so the same miss costs far less on the green.
    if (putting()) result.face *= PUTT_FACE;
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
    scene.draw({ camera, ball: { x: 0, y: 0, z: 0 }, marks, putting: putting() });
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
  const camera = cameraBehind(shotView.aim), marks = marksOnHole();
  frame = () => scene.draw({ camera, ball: { x: 0, y: 0, z: 0 }, marks, putting: putting() });

  const warmUp = () => phoneSwing({
    ...common,
    title: `Warm-up ${swings.length + 1} of ${WARMUPS}`,
    detail: 'Make a normal full swing. The game learns what 100% means for you.',
    onswing: (swing) => {
      round.sample ||= swing.fake;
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
    settings: shotView.need && shotView.need < CHIP_POWER ? CHIP_SETTINGS : {},
    sample: () => randomFake(player.hand, Math.max(0.1, Math.min(1, shotView.need || 1))),
    waitForRaise: true,
    onmeasured: (swing) => ringFor(toShot(swing, player.swing, state.forgiveness)),
    onswing: (swing) => { round.sample ||= swing.fake; flyShot(toShot(swing, player.swing, state.forgiveness)); },
  });
  const stroke = () => phoneSwing({
    ...common,
    title: 'Putter',
    detail: `${formatLeft(shotView.hole.distance)}, ${readGreen(shotView.hole)}. Make the stroke you’d make for real.`,
    settings: PUTT_SETTINGS,
    onimpact: () => sound.putt(),
    sample: () => samplePutt(player.hand, shotView.hole.distance),
    waitForRaise: true,
    onswing: (swing) => { round.sample ||= swing.fake; flyShot(toPutt(swing, state.forgiveness)); },
  });
  if (putting()) stroke(); else if (player.swing) real(); else warmUp();
}

/** A made-up stroke of about the right pace for this putt. */
function samplePutt(hand, distance) {
  const turn = (puttSpeed(distance * 1.1) / PUTT_PACE) * (0.93 + Math.random() * 0.14);
  const down = 0.35;
  return { hand, down, back: 0.7, length: ((turn * down) / 2) / DEG, roll: 0, face: (Math.random() - 0.5) * 3, noise: 0.02, seed: Math.floor(Math.random() * 1e5) };
}

// ---------- ball in the air ----------

const ringFor = (swing) => sound.ring(strikeQuality(swing), clubById(shotView.club).launch);

function flyShot(swing) {
  const { hole } = shotView, player = round.players[round.turn];
  const isPutt = putting();
  const shot = playShot(hole, player, shotView.club, swing, shotView.aim);
  shot.swing = swing;
  const points = shot.flight.points, total = points.at(-1).t;
  const marks = marksOnHole();
  const from = cameraBehind(shotView.aim);
  const smooth = (k) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
  const toCup = (p) => Math.hypot(p.x - hole.pin.x, p.y - hole.pin.y);
  // A ball that goes in, or nearly does, gets a close-up in slow motion.
  const drama = shot.holed || points.some((p) => p.z < 0.05 && toCup(p) < 0.4);
  let i = 0, landed = isPutt, ended = false, eye = null;
  let clock = 0, last = seconds(), slowLeft = 1.8, close = 0, closeUp = null, fell = null;

  // Phone swings already made their sounds, at the moment of impact.
  if (swing.source !== 'phone') { if (isPutt) sound.putt(); else { sound.contact(swing.power); ringFor(swing); } }

  show(hud(), el('div.gap'));
  const skip = () => { i = points.length - 1; };
  setTimeout(() => { if (!ended) canvas.onpointerdown = skip; }, 600);

  frame = () => {
    const now = seconds(), dt = Math.min(0.1, now - last);
    last = now;
    const near = drama && points[i].z < 0.05 && toCup(points[i]) < 1.6 && points[i].t > 0;
    const slow = near && slowLeft > 0 && i < points.length - 1;
    if (slow) slowLeft -= dt;
    clock += dt * (slow ? 0.4 : 1);
    while (i < points.length - 1 && points[i + 1].t <= clock) i++;
    const ball = points[i], stopped = i === points.length - 1;
    // The camera moves to the green over the second half of the flight.
    const k = isPutt ? 0 : smooth((ball.t / shot.flight.flightTime - 0.42) / 0.5);
    const target = scene.greenCamera(ball);
    eye = eye ? Scene.blend(eye, target, 0.12) : target;
    if (near && !calmMotion.matches) closeUp ??= scene.cupCamera(ball);
    if (closeUp) close = Math.min(1, close + dt / 0.7);
    if (stopped && shot.holed) { if (fell === null) { fell = 0; sound.drop(); } else fell += dt; }
    const camera = Scene.blend(from, eye, k);
    scene.draw({ camera: closeUp ? Scene.blend(camera, closeUp, smooth(close)) : camera, ball: fell === null ? ball : null, drop: fell === null ? null : Math.min(1, fell / 0.4), trail: points.slice(0, i + 1).filter((_, n) => n % 3 === 0 || n === i), marks, putting: isPutt });
    if (!landed && ball.t >= shot.flight.flightTime) { landed = true; shot.lie === 'water' && total - ball.t < 0.05 ? sound.splash() : sound.land(surfaceOf(hole)(ball.x, ball.y)); }
    if (!ended && stopped && (fell === null || fell > 0.8)) {
      ended = true;
      canvas.onpointerdown = null;
      if (shot.holed) sound.holed(); else if (drama) sound.missed();
      shotResult(shot);
    }
  };
}

function describe(shot) {
  const { hole } = shotView;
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

function describeSwing({ clubId, launch, swing: { power, face, path, tempo } }) {
  const way = (v) => `${Math.round(Math.abs(v))}° ${v > 0 ? 'right' : 'left'}`;
  if (clubId === PUTTER.id) {
    const off = Math.abs(face) < 0.25 ? 'square' : `${Math.abs(face).toFixed(1)}° ${face > 0 ? 'right' : 'left'}`;
    return `Pace for ${formatLeft((launch.speed ** 2 / puttSpeed(1) ** 2))} on the flat, face ${off}.`;
  }
  const parts = [`${Math.round(power * 100)}% swing`, `face ${Math.round(Math.abs(face)) === 0 ? 'square' : way(face)}`];
  if (Math.round(Math.abs(path)) > 0) parts.push(`path ${way(path)}`);
  if (tempo) parts.push(`tempo ${tempo.toFixed(1)} to 1`);
  return `${parts.join(', ')}.`;
}

function shotResult(shot) {
  // Describe the shot before recording it, because recording moves the round on.
  const head = hud(), player = round.players[round.turn];
  const coach = explain({ ...shotView, player, swing: shot.swing, shot });
  // Full phone swings this round, newest last, so each one can be compared with those before it.
  const swings = ((round.swings ??= {})[player.id] ??= []);
  const earlier = swings.slice(-3);
  if (shot.swing.arc) swings.push(shot.swing);
  const record = recordOf(player.id), fromTee = shotView.attack && (!round.course || round.lie === 'tee');
  const closest = fromTee && !round.sample && (shot.holed || shot.lie === 'green')
    && noteClosest(record, { left: shot.holed ? 0 : shot.toPin, yards: Math.round(shotView.hole.distance / YARD), club: shotView.club });
  let title, story, next;
  if (round.course) {
    [title, story, next] = courseResult(shot);
  } else {
    title = shot.holed ? 'Holed it!' : shot.lie === 'water' ? 'Splash' : formatMiss(shot.toPin);
    story = describe(shot);
    recordShot(round, shot);
    next = round.done ? 'See results' : round.players.length > 1 ? `Pass to ${round.players[round.turn].name}` : 'Next shot';
  }
  keepRound();
  save(state);
  show(head, el('div.gap'),
    el('div.tray', { role: 'status' },
      closest && el('div.best', {}, 'Your closest tee shot yet'),
      el('div.row', { style: 'align-items:flex-start' },
        el('div', { style: 'flex:1' }, el('div.result', {}, title), el('p', {}, `${story} ${coach.text}`), el('p.fine', {}, describeSwing(shot))),
        shot.swing.arc && el('div.arcs', {}, swingArc(shot.swing.arc, player.hand, earlier.map((s) => s.arc)), el('div.fine', {}, repeatability(swings.slice(-4))))),
      el('button.big', { type: 'button', onclick: nextTurn }, next)));
}

/** Counts the stroke and returns [title, story, button]. */
function courseResult(shot) {
  const hole = round.holes[round.hole], player = round.players[round.turn];
  const out = takeShot(round, shotView.hole, shot);
  const several = round.players.length > 1;
  if (!out.finished) {
    if (out.penalty) return ['Splash', `One penalty stroke. You drop ${formatLeft(out.left)} from the pin.`, 'Next shot'];
    const where = { fairway: 'On the fairway', green: 'On the green', fringe: 'On the fringe', bunker: 'In the sand', rough: 'In the rough', tee: 'Still on the tee' }[shot.lie];
    return [`${formatLeft(out.left)} left`, `${where}.`, shot.lie === 'green' ? 'Putt' : 'Next shot'];
  }
  const next = round.done ? 'See scorecard' : several ? `Pass to ${round.players[round.turn].name}` : 'Next hole';
  const who = several ? `${player.name} takes` : 'That’s';
  const story = out.pickedUp ? `${who} ${out.strokes}, the most a hole can cost.` : `${out.gimme ? 'Close enough to pick up. ' : ''}${who} ${out.strokes} on a par ${hole.par}.`;
  return [out.pickedUp ? 'Picked up' : scoreName(out.strokes, hole.par), story, next];
}

function courseScreen() {
  const table = leaderboard(round);
  const solo = table.length === 1, tied = !solo && table[0].total === table[1].total;
  const heading = solo ? `${table[0].total}, ${formatToPar(table[0].toPar)}` : tied ? 'It’s a tie' : `${table[0].player.name} wins`;
  const par = round.holes.reduce((a, h) => a + h.par, 0);
  show(el('div.page', {},
    el('h1', {}, heading),
    el('p', {}, solo ? `Par is ${par}.` : `Fewest strokes wins. Par is ${par}.`),
    round.date ? dailyNews(table) : bestNews(table.map((r) => [r.player, round.count === 9 ? 'nine' : 'course', r.total]), String),
    el('div.scroll', {}, el('table.card', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Hole'), el('th', {}, 'Yards'), el('th', {}, 'Par'), table.map((r) => el('th', {}, r.player.name)))),
      el('tbody', {}, round.holes.map((hole, i) => el('tr', {},
        el('td', {}, hole.name), el('td', {}, String(Math.round(hole.length / YARD))), el('td', {}, String(hole.par)),
        table.map((r) => el('td', {}, String(r.strokes[i])))))),
      el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), el('td'), el('td', {}, String(par)), table.map((r) => el('td', {}, `${r.total}`)))))),
    againButtons()));
  frame = null;
}

/** Saves each player's score and says so when it is their best. rows: [player, kind, score] */
function bestNews(rows, say) {
  if (round.sample) return el('p.fine', {}, 'Sample swings don’t count toward your bests.');
  const lines = rows.map(([player, kind, score]) => {
    const { best, isNew, isFirst } = noteRound(recordOf(player.id), kind, score);
    const who = rows.length > 1 ? `${player.name}: ` : '';
    return isNew ? el('p.warn', {}, `${who}Your best yet.`) : isFirst ? null : el('p', {}, `${who}Best so far is ${say(best)}.`);
  });
  save(state);
  return lines;
}

function dailyNews(table) {
  const { name, par } = round.holes[0];
  if (round.sample) return el('p.fine', {}, 'Sample swings don’t count for the daily hole.');
  const lines = table.map(({ player, total }) => {
    const record = recordOf(player.id), counted = noteDaily(record, { date: round.date, name, strokes: total, par });
    const who = table.length > 1 ? `${player.name}: ` : '';
    return el('p', {}, counted ? `${who}Counted for ${niceDate(round.date)}. ${inARow(record.daily.streak)}` : `${who}Practice. Your ${record.daily.strokes} from earlier is the one that counts.`);
  });
  save(state);
  if (table.length > 1) return lines;
  const mine = recordOf(table[0].player.id).daily;
  const text = `Phone Golf, ${niceDate(round.date)}\n${name}, par ${par}: ${mine.strokes} (${scoreName(mine.strokes, par).toLowerCase()})\n${location.href.split(/[?#]/)[0]}`;
  const button = el('button.plain', { type: 'button', style: 'margin-top:14px', onclick: async () => {
    try {
      if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; }
    } catch { /* the player closed the share sheet */ }
  } }, 'Share your score');
  return [...lines, button];
}

const againButtons = () => el('div', { style: 'display:grid;gap:12px;margin-top:26px' },
  el('button.big', { type: 'button', onclick: () => startRound() }, 'Play again'),
  el('button.plain', { type: 'button', onclick: homeScreen }, 'Change players or settings'));

function resultsScreen() {
  if (round.course) return courseScreen();
  const table = standings(round);
  const solo = table.length === 1;
  const tied = !solo && table[0].total === table[1].total;
  const average = table[0].total / round.holes.length;
  const heading = solo ? `${formatMiss(average)} average` : tied ? 'It’s a tie' : `${table[0].player.name} wins`;
  const cell = (s) => (s.holed ? 'Holed' : formatMiss(s.miss));
  show(el('div.page', {},
    el('h1', {}, heading),
    el('p', {}, solo ? `Closest: ${formatMiss(table[0].best)}. Lower is better.` : 'Lowest total distance from the pin wins.'),
    bestNews(table.map((r) => [r.player, `pin${round.holes.length}`, r.total / round.holes.length]), (v) => `a ${formatMiss(v)} average`),
    el('div.scroll', {}, el('table.card', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Shot'), el('th', {}, 'Yards'), table.map((r) => el('th', {}, r.player.name)))),
      el('tbody', {}, round.holes.map((hole, i) => el('tr', {},
        el('td', {}, String(i + 1)), el('td', {}, String(Math.round(hole.distance / YARD))),
        table.map((r) => el('td', {}, cell(round.shots[r.index][i])))))),
      el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), el('td'), table.map((r) => el('td', {}, formatMiss(r.total))))))),
    againButtons()));
  frame = null;
}

homeScreen();
loop();
