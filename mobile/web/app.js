// The app on every phone: menus, connection to the game (host.js), and the game screen (camera, HUD, spectating).
import { FLAG, AREA, AREA_TEAMS, isArea, hasTeams, THEME_RANDOM, SLOTS, MANY, C, MAPS, CUSTOM, mapCells, VIEW_W, VIEW_H, viewCenter, aimView, START_BORDER, K_MISSILE, snipes, viewOf, tankType, TANK_COUNT, TANK_SNIPER, TANK_MORTAR, PW_INVIS } from './engine/settings.js';
import { modeView } from './engine/mortar.js';
import { RULES, ruleOf, applyRules, cleanRules } from './engine/rules.js';
import { generate, buildWalls, Rng } from './engine/maze.js';
import { normAngle } from './engine/physics.js';
import * as R from './render.js';
import { drawStickAt, drawDemo, restartDemo } from './demo.js';
import { touch, current, initInput, release, setLayout } from './input.js';
import { PARTS, SIZE_MIN, SIZE_MAX, place, moved, resized, sizeOf, bandPath, overlapping } from './controls.js';
import { changes } from './changes.js';
import { THEMES } from './ground.js';
import { stormName } from './storm.js';
import { stormSound, setSound, unlockSound, silence, play, vibrate } from './sound.js';
import { CUP1, CUP2, isCup, cupSize, matchTime } from './engine/cup.js';
import { treeHtml, rankHtml, drawLines, stageName, entrantName } from './bracket.js';
import { T, esc, lang, setLang, prefs } from './i18n.js';

const $ = (id) => document.getElementById(id);
const LT = window.LT; // the Android side (MainActivity.Bridge); missing when the page is opened in a browser
const VERSION = LT ? LT.version() : 'dev';
const DEFAULT_PORT = 8480;

// ---------------------------------------------------------------- small UI helpers
let screen = 'menu', roomTimer = 0;
function show(s) {
  if (screen === 'join' && s !== 'join') { clearInterval(roomTimer); if (LT) LT.search(false); }
  if (s !== screen) example = null; // another example every time
  screen = s;
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.id === s);
  document.body.classList.toggle('playing', s === 'game');
  if (s !== 'game') document.body.classList.remove('dead', 'full');
  if (s === 'game') { $('result').classList.remove('on'); resize(); } else { release(); closePanels(); }
}
const handlers = {}; // data-act name -> function(value, element)
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) handlers[b.dataset.act](b.dataset.v, b);
});
/** A row with "< value >"; options: [value, text]. `act` gets the new value as JSON. */
function stepper(label, act, options, value, enabled = true) {
  let i = options.findIndex(o => o[0] === value);
  if (i < 0) i = 0;
  const n = options.length, btn = (k, s) => enabled ? `<button data-act="${act}" data-v='${JSON.stringify(options[(k + n) % n][0])}'>${s}</button>` : '';
  return `<div class="row"><span>${esc(label)}</span><div class="step">${btn(i - 1, '&#9664;')}<b>${esc(options[i][1])}</b>${btn(i + 1, '&#9654;')}</div></div>`;
}
const named = (names) => names.map((n, i) => [i, n]);

// ---------------------------------------------------------------- map size and its preview
let example = null; // { key, walls } of the example maze
/** Draws an example maze of the chosen size, with a tank and the frame of what the screen shows, all to scale. */
function drawPreview(box, opt) {
  const look = THEMES[feel.themes ? opt.theme : 0] || THEMES[0], cv = box.querySelector('canvas');
  const [mc, mr] = mapCells(opt), W = mc * C.cell_size, H = mr * C.cell_size, s = Math.min((box.clientWidth - 4) / W, 160 / H), d = Math.min(3, devicePixelRatio || 1);
  const key = [mc, mr, C.cell_size, C.wall_t, C.braid_chance].join();
  if (!example || example.key !== key) example = { key, walls: buildWalls(generate(mc, mr, Math.floor(Math.random() * 5), C.braid_chance, new Rng()), C.cell_size, C.wall_t) };
  cv.style.width = W * s + 'px'; cv.style.height = H * s + 'px';
  cv.width = Math.round(W * s * d); cv.height = Math.round(H * s * d);
  const c = cv.getContext('2d');
  c.scale(s * d, s * d);
  c.fillStyle = look.floor; c.fillRect(0, 0, W, H);
  c.fillStyle = look === THEMES[4] ? look.edge : look.top; for (const [x, y, w, h] of example.walls) c.fillRect(x, y, w, h);
  const x = (Math.floor(mc / 2) + 0.5) * C.cell_size, y = (Math.floor(mr / 2) + 0.5) * C.cell_size;
  const type = tankType(opt, myTank), k = viewOf(type), [w, h] = viewSize(k), [vx, vy] = viewCenter(x, y, W, H, w, h, k);
  c.strokeStyle = '#2f7fd6'; c.fillStyle = 'rgba(47,127,214,.15)'; c.lineWidth = 1.6 / s;
  c.fillRect(vx - w / 2, vy - h / 2, w, h); c.strokeRect(vx - w / 2, vy - h / 2, w, h);
  c.translate(x, y); c.scale(C.tank_r / 15, C.tank_r / 15);
  R.drawTankBody(c, '#e6194b', '#8f1030', 0, true, '', type);
}
/** act: turns an option's name into the name of its handler. */
function mapPicker(act, opt, enabled = true) {
  const [cols, rows] = mapCells(opt), range = (a, b, d) => Array.from({ length: (b - a) / d + 1 }, (_, i) => [a + i * d, String(a + i * d)]), [least, most] = [MAPS[0], MAPS[CUSTOM - 1]];
  return `<h3>${T('map')}</h3><div class="sizes">` + T('maps').map((name, i) =>
    `<button data-act="${act('map')}" data-v="${i}" class="${i === opt.map ? 'sel' : ''}"${enabled ? '' : ' disabled'}>${name}<small>${i === CUSTOM ? `${opt.cols}×${opt.rows}` : MAPS[i].join('×')}</small></button>`).join('') + '</div>' +
    (opt.map === CUSTOM ? stepper(T('width'), act('cols'), range(least[0], most[0], 2), opt.cols, enabled) + stepper(T('height'), act('rows'), range(least[1], most[1], 1), opt.rows, enabled) : '') +
    `<div class="maps"><canvas></canvas></div><div class="note">${T('crossing', Math.round(Math.max(cols, rows) * C.cell_size / C.tank_speed))} ${T('mapNote')}</div>`;
}

// ---------------------------------------------------------------- menu and settings
let myTank = Math.min(TANK_COUNT - 1, prefs.get('tank', 0)); // the type that the player of this phone has chosen
const savedSingle = { start: START_BORDER, tanks: 0, snipers: 0, mortars: 0, cols: 36, rows: 22, flagGoal: 3, flagTime: 300, flagHome: true, areaGoal: 100, areaTime: 300, areaMove: 60, areaArrow: true, gift: 0, giftTime: 10, giftChance: 50, groundItems: true, shift: 0, shiftTime: 30, team: 3, ff: false, mode: 0, size: 8, wins: 3, bots: 1, level: 1, map: 0, target: 5, time: 90, theme: THEME_RANDOM, weather: false, ...prefs.get('single', {}) };
const savedRoom = { theme: THEME_RANDOM, ...prefs.get('roomOpt', {}) };
const saved = { rules: cleanRules(prefs.get('rules', {})) }; // the rules of this phone
applyRules(saved.rules);
let layout = { swap: false, k: 1, float: false, place: {}, tank: false, back: true, full: true, ...prefs.get('layout', {}) };
let feel = { volume: 2, vibrate: true, flash: true, trail: true, sparks: true, shake: true, tracks: true, marks: true, glow: true, themes: true, depth: 2, slides: true, arrow: 2, ...prefs.get('feel', {}) };
const EFFECTS = ['flash', 'trail', 'sparks', 'shake', 'tracks', 'marks', 'glow'];
function applyFeel() { setSound(feel.volume, feel.vibrate); R.setEffects(feel); }
const myName = () => $('name').value.trim() || T('player');

function applyTexts() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = T(el.dataset.t);
  $('name').placeholder = T('name');
  $('ver').textContent = 'v' + VERSION;
  $('tiles').innerHTML = ['single', 'host', 'join', 'tank', 'tutorial', 'settings'].map(k =>
    `<button data-act="go" data-v="${k}"${k === 'single' ? ' class="go"' : ''}>${T(k)}${k === 'settings' ? '' : `<small>${T(k + 'Sub', T('tanks')[myTank])}</small>`}</button>`).join('');
}
/** The own tank in the game, or on the screen that moves the buttons the chosen one, is a mortar: there is one more button. */
let arrangeMortar = false;
const isMortar = () => (screen === 'arrange' ? arrangeMortar : screen === 'game' && joined && typeOf(myId) === TANK_MORTAR);
const lay = () => ({ ...layout, mortar: isMortar() });
function applyLayout() {
  setLayout(layout, usable()); arrangeControls();
}
/** The screen between the camera hole and the like. */
const usable = () => { const b = $('safe').getBoundingClientRect(); return { l: b.left, r: b.right, w: innerWidth, h: innerHeight }; };
/** Four feet around a mortar with a raised barrel; 46 x 46. */
const MODE_ICON = '<g fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"><path d="M15 15L7 7M31 15l8-8M15 31l-8 8M31 31l8 8"/><rect x="14" y="14" width="18" height="18" rx="4"/></g><circle cx="23" cy="23" r="4.6" fill="#fff"/>';
$('mode').innerHTML = `<svg viewBox="0 0 46 46">${MODE_ICON}</svg>`;
let spots = null, spotsAt = null; // where everything is; for which place of the thumb
const turnSvg = (p, dir) => `<path class="hit" d="${bandPath(p, 14)}"/><path class="shape" d="${bandPath(p)}"/><text class="glyph" font-size="${Math.round((p.r1 - p.r0) * 0.72)}">${dir < 0 ? '&#8634;' : '&#8635;'}</text>`;
/** Puts the buttons of the game screen where they belong; also whenever the joystick came under the thumb. */
function arrangeControls() {
  spots = place(lay(), usable(), touch.at); spotsAt = touch.at;
  const { fire, swap, mode } = spots, css = (id, o) => Object.assign($(id).style, o), px = (v) => Math.round(v * 10) / 10 + 'px';
  for (const [id, dir] of [['turnL', -1], ['turnR', 1]]) {
    const p = spots[id], svg = `<svg viewBox="-150 -150 300 300">${turnSvg(p, dir)}</svg>`;
    css(id, { left: px(p.x), top: px(p.y) });
    if ($(id).dataset.shape !== svg) { $(id).dataset.shape = svg; $(id).innerHTML = svg; }
  }
  css('fire', { left: px(fire.x), top: px(fire.y), width: px(2 * fire.r), height: px(2 * fire.r) });
  css('swap', { left: px(swap.x), top: px(swap.y) }); $('swap').style.setProperty('--k', swap.k);
  if (mode) css('mode', { left: px(mode.x), top: px(mode.y), width: px(2 * mode.r), height: px(2 * mode.r) });
  const right = fire.x > innerWidth / 2; // the passive power-up: beside the fire button, towards the middle
  css('passive', { left: right ? 'auto' : px(fire.x + fire.r + 20), right: right ? px(innerWidth - fire.x + fire.r + 20) : 'auto', bottom: px(innerHeight - fire.y - fire.r + 4) });
}
$('name').value = prefs.get('playerName', '');
$('name').onchange = () => prefs.set('playerName', $('name').value.trim());

handlers.go = (v) => {
  $('menuWarn').textContent = '';
  if (link) return;
  if (v === 'single') { show('single'); drawSingle(); }
  else if (v === 'host') openRoom();
  else if (v === 'join') { $('joinWarn').textContent = ''; show('join'); if (LT) LT.search(true); listRooms(); roomTimer = setInterval(listRooms, 500); }
  else if (v === 'tank') { show('tank'); drawTanks(); }
  else if (v === 'tutorial') startTutorial();
  else { settingsFrom = 'menu'; show('settings'); drawSettings(); }
};
// ---- the tank menu: the types with their picture and what they can do
function drawTanks() {
  $('tankList').innerHTML = T('tanks').map((name, i) => { const { text, plus, minus } = T('tankInfo')[i]; return `<div class="tk${i === myTank ? ' sel' : ''}"><canvas data-type="${i}"></canvas><div><h3>${name}</h3><p>${text}</p>` +
    `<ul>${plus.map(s => `<li class="plus">${s}</li>`).join('')}${minus.map(s => `<li class="minus">${s}</li>`).join('')}</ul></div><button data-act="tank" data-v="${i}" class="${i === myTank ? '' : 'go'}"${i === myTank ? ' disabled' : ''}>${T(i === myTank ? 'tankMine' : 'tankTake')}</button></div>`; }).join('') + `<div class="note">${T('tankNote')}</div>`;
  for (const cv of document.querySelectorAll('#tankList canvas')) {
    const d = Math.min(3, devicePixelRatio || 1), c = cv.getContext('2d');
    cv.width = 132 * d; cv.height = 100 * d; c.scale(d, d); c.translate(56, 50); c.scale(2.3, 2.3); c.rotate(-0.35);
    R.drawTankBody(c, '#e6194b', '#8f1030', 0, true, '', +cv.dataset.type);
  }
}
function chooseTank(type) { myTank = +type; prefs.set('tank', myTank); applyTexts(); }
handlers.tank = (v) => { chooseTank(v); play('pick', 0.6); drawTanks(); };
// The tutorial is a single player game with its own rules (engine/tutorial.js). It is offered once, at the first start.
let special = ''; // 'tutorial' or 'practice' (test area) while one of them runs
function startTutorial() {
  prefs.set('tutorialSeen', true);
  startWorker({ tutorial: { target: T('tutTarget'), bot: 'Bot' } }, 'single');
  special = 'tutorial';
}
handlers.tutYes = startTutorial;
handlers.tutNo = () => { prefs.set('tutorialSeen', true); show('menu'); };
handlers.tutSkip = () => link.send({ t: 'skip' });
handlers.tutPlay = () => { leave(); show('single'); drawSingle(); };
// The test area (engine/practice.js), opened from the settings and going back to them.
const savedPractice = { theme: 0, weather: false, ...prefs.get('practice', {}) };
let settingsAt = 0; // scroll position of the settings
handlers.practice = () => {
  settingsAt = $('settingsBody').scrollTop;
  startWorker({ practice: T('tutTarget'), opt: { mode: 0, time: 0, target: 0, map: 0, rules: saved.rules, ...savedPractice } }, 'single');
  special = 'practice';
};
const setPractice = (key, v) => { savedPractice[key] = v; prefs.set('practice', savedPractice); look(); };
const look = () => link.send({ t: 'look', tank: myTank, ...savedPractice });
handlers.pTank = () => { chooseTank((myTank + 1) % TANK_COUNT); look(); };
handlers.pTheme = () => setPractice('theme', (savedPractice.theme + 1) % THEME_RANDOM);
handlers.pStorm = () => setPractice('weather', !savedPractice.weather);
handlers.pMaze = () => link.send({ t: 'newmaze' });
const practiceBar = () => `<div class="bar"><button data-act="pTheme"${feel.themes ? '' : ' disabled'}>${feel.themes ? T('theme') + ': ' + T('themes')[savedPractice.theme] : T('themesOff')}</button>` +
  `<button data-act="pStorm">${T('storm')}: ${T(savedPractice.weather ? 'on' : 'off')}</button><button data-act="pMaze">${T('newMaze')}</button><button data-act="pTank">${T('tanks')[myTank]}</button><button data-act="leaveGame" class="go">${T('settings')}</button></div>`;
const onOff = (key) => stepper(T('feel')[key], 'feel_' + key, [[false, T('off')], [true, T('on')]], feel[key]);
let openCat = '', settingsFrom = 'menu'; // the open category; the screen that opened the settings (menu, single, room)
/** The settings in categories, of which one is open. From the setup of a match only the rules are shown. */
function drawSettings() {
  const cat = (id, title, body, changed = 0) => `<button class="cat${id === openCat ? ' open' : ''}" data-act="cat" data-v="${id}"><b>${title}</b><i data-n="${id}">${changed ? T('nChanged', changed) : ''}</i></button>` + (id === openCat ? `<div class="catBody">${body()}</div>` : '');
  const phone = () => `<h3>${T('phoneHead')}</h3>` + cat('control', T('controlHead'), () => stepper(T('control'), 'layoutTank', [[false, T('controls')[0]], [true, T('controls')[1]]], layout.tank) +
    (layout.tank ? '' : stepper(T('backLabel'), 'layoutBack', [[true, T('backs')[0]], [false, T('backs')[1]]], layout.back) +
      stepper(T('speedLabel'), 'layoutFull', [[true, T('speeds')[0]], [false, T('speeds')[1]]], layout.full)) +
    stepper(T('swap'), 'layoutSwap', [[false, T('right')], [true, T('left')]], layout.swap) +
    stepper(T('stickPlace'), 'layoutFloat', [[false, T('stickPlaces')[0]], [true, T('stickPlaces')[1]]], layout.float) + `<div class="note">${T('stickPlaceNotes')[+layout.float]}</div>` +
    `<button data-act="arrange">${T('arrange')}</button>` + stepper(T('size'), 'layoutK', [0.8, 1, 1.25].map((k, i) => [k, T('sizes')[i]]), layout.k)) +
    cat('sound', T('soundHead'), () => stepper(T('volume'), 'feel_volume', named(T('volumes')), feel.volume) + onOff('vibrate')) +
    cat('look', T('lookHead'), () => onOff('themes') + stepper(T('depth'), 'feel_depth', named(T('depths')), feel.depth) + onOff('slides') +
      stepper(T('arrow'), 'feel_arrow', named(T('arrows')), feel.arrow) + `<div class="note"><canvas class="arrowShow" id="arrowShow"></canvas>${T('arrowNote')}</div>`) +
    cat('stats', T('statsHead'), statsTable) + cat('effects', T('effectsHead'), () => EFFECTS.map(onOff).join('') + `<div class="note">${T('effectsNote')}</div>`);
  const some = Object.keys(saved.rules).length;
  $('settingsBody').innerHTML = (settingsFrom === 'menu' ? stepper(T('language'), 'lang', [['en', 'English'], ['tr', 'Türkçe']], lang) + phone() : '') +
    `<h3>${T('rulesHead')}</h3><div class="note">${T('rulesNote')}</div>` + (some ? `<button data-act="rulesReset">${T('rulesReset')} · ${T('nChanged', some)}</button>` : '') +
    Object.keys(RULES).map(id => cat(id, T('cats')[id], () => RULES[id].map(([key]) => ruleRow(key)).join(''), RULES[id].filter(([key]) => key in saved.rules).length)).join('');
  if ($('arrowShow')) showArrow();
  $('settings').classList.toggle('rules', openCat in RULES || settingsFrom !== 'menu'); // more room for their explanations
  document.querySelector('#settings h2').textContent = T(settingsFrom === 'menu' ? 'settings' : 'rulesHead');
  $('bTry').style.display = settingsFrom === 'room' ? 'none' : '';
  const notes = [T('controlNotes')[+layout.tank], T('turnNote')];
  if (!layout.tank) notes.push(T('backNotes')[+!layout.back], T('speedNotes')[+!layout.full]);
  $('powers').innerHTML = (openCat === 'control' ? `<h3>${T('howTo')}</h3><canvas id="demo"></canvas><ul class="note">${notes.map(n => `<li>${n}</li>`).join('')}</ul>` : '') + `<h3>${T('powers')}</h3>` + T('pw').slice(1).map((n, i) =>
    `<div class="pw"><img src="${R.iconUrl(i + 1)}" alt=""><div>${n}<br><small>${T('pwDesc')[i + 1]}</small></div></div>`).join('');
}
handlers.cat = (id) => {
  openCat = openCat === id ? '' : id;
  drawSettings(); restartDemo();
  const head = document.querySelector('.cat.open');
  if (head) $('settingsBody').scrollTop += head.getBoundingClientRect().top - $('settingsBody').getBoundingClientRect().top;
};

// ---------------------------------------------------------------- game rules (engine/rules.js)
const ruleValue = (key, rules = saved.rules) => key in rules ? rules[key] : ruleOf(key).normal;
const weightOf = (key) => /^pw\d+$/.test(key) ? +key.slice(2) : 0;
const ruleText = (key) => weightOf(key) ? [T('pw')[weightOf(key)], ''] : T('rules')[key];
function showValue(key, v) {
  const unit = ruleText(key)[1], num = (n) => n.toLocaleString(lang, { maximumFractionDigits: 2 });
  if (unit === 'on') return T(v ? 'on' : 'off');
  if (v === 0 && (weightOf(key) || key === 'bot_hint' || key === 'item_max')) return T('off');
  if (unit === '%') return lang === 'tr' ? '%' + num(v * 100) : num(v * 100) + '%';
  return num(v) + (T('units')[unit] || '');
}
function ruleRow(key) {
  const [name, , note = ''] = ruleText(key), w = weightOf(key);
  return `<div class="row rule${key in saved.rules ? ' changed' : ''}" data-rule="${key}"><span>${w ? `<img src="${R.iconUrl(w)}" alt=""> ` : ''}${name}${note ? `<small>${note}</small>` : ''}</span>` +
    `<div class="step"><button data-step="-1">&#9664;</button><b>${showValue(key, ruleValue(key))}</b><button data-step="1">&#9654;</button></div></div>`;
}
function setRules(rules) {
  saved.rules = rules; prefs.set('rules', rules); applyRules(rules);
  if (settingsFrom === 'room' && isHost()) link.send({ t: 'settings', v: { rules } });
}
/** Steps a rule; the row is changed in place, so that a button can be held down. */
function stepRule(row, by) {
  const key = row.dataset.rule, { min, max, step, normal } = ruleOf(key), rules = { ...saved.rules };
  const v = by ? Math.min(max, Math.max(min, min + (Math.round((ruleValue(key) - min) / step) + by) * step)) : normal;
  if (Math.abs(v - normal) < step / 100) delete rules[key]; else rules[key] = Math.round(v * 1000) / 1000;
  setRules(rules);
  row.querySelector('b').textContent = showValue(key, ruleValue(key));
  row.classList.toggle('changed', key in rules);
  const n = RULES[openCat].filter(([k]) => k in rules).length;
  document.querySelector(`[data-n="${openCat}"]`).textContent = n ? T('nChanged', n) : '';
}
let hold = 0, held = false;
const holdEnd = () => { clearTimeout(hold); hold = 0; };
$('settingsBody').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-step]');
  holdEnd(); held = false;
  if (!b) return;
  const again = () => { held = true; stepRule(b.closest('.rule'), +b.dataset.step); hold = setTimeout(again, 70); };
  hold = setTimeout(again, 450);
});
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, holdEnd); // scrolling the list cancels the touch
$('settingsBody').addEventListener('click', (e) => {
  const row = e.target.closest('.rule');
  if (!row || held) { held = false; return; }
  if (e.target.dataset.step) stepRule(row, +e.target.dataset.step); else if (e.target.tagName === 'B') stepRule(row, 0);
});
handlers.rulesReset = () => { setRules({}); drawSettings(); };
handlers.rules = () => { settingsFrom = screen; if (!RULES[openCat]) openCat = ''; show('settings'); drawSettings(); $('settingsBody').scrollTop = 0; };
const rulesButton = () => { const n = Object.keys(saved.rules).length; return `<button data-act="rules">${T('rulesHead')}${n ? ' · ' + T('nChanged', n) : ''}</button>`; };
/** For guests: what the host changed. */
const rulesList = (rules) => { const keys = Object.keys(rules); return keys.length ? `<div class="note">${T('rulesInRoom')}: ${keys.map(k => esc(`${T('cats')[Object.keys(RULES).find(c => RULES[c].some(([x]) => x === k))]} – ${ruleText(k)[0]}: ${showValue(k, rules[k])}`)).join(' · ')}</div>` : ''; };
/** The arrow in its real size, beside its setting. */
function showArrow() {
  const cv = $('arrowShow'), d = Math.min(3, devicePixelRatio || 1), c = cv.getContext('2d');
  cv.width = 60 * d; cv.height = 40 * d; c.scale(d, d);
  if (feel.arrow) R.drawArrow(c, 30, 20, -0.5, ARROW[feel.arrow], R.FLAG_COLOR[1], ARROW_ALPHA);
}
for (const key of ['volume', 'vibrate', 'themes', 'depth', 'slides', 'arrow', ...EFFECTS]) {
  handlers['feel_' + key] = (v) => {
    feel[key] = JSON.parse(v); prefs.set('feel', feel); applyFeel(); drawSettings();
    if (key === 'volume') { unlockSound(); play('shot', 0.8); }
    if (key === 'vibrate') vibrate(60);
  };
}
handlers.lang = (v) => { setLang(JSON.parse(v)); applyTexts(); drawSettings(); };
const setLay = (k) => (v) => { layout[k] = JSON.parse(v); prefs.set('layout', layout); applyLayout(); restartDemo(); drawSettings(); };
handlers.layoutFloat = setLay('float');
// ---- the screen on which the player moves the controls and changes their size
let chosen = 'stick', dragging = null;
function setPlace(v) { layout.place = v; prefs.set('layout', layout); applyLayout(); drawArrange(); }
function drawArrange() {
  const p = place(lay(), usable()), bad = overlapping(p), { l, r } = usable();
  const g = (id, inner) => `<g data-part="${id}" class="${id === chosen ? 'sel' : ''}${bad.has(id) ? ' bad' : ''}" transform="translate(${p[id].x.toFixed(1)} ${p[id].y.toFixed(1)})">${inner}</g>`;
  const { stick, turnL, turnR, fire, swap: w } = p, icon = (kind, d) => `<image href="${R.iconUrl(kind)}" x="${-d / 2}" y="${-d / 2}" width="${d}" height="${d}"/>`;
  $('parts').innerHTML = `<rect class="ghost" x="${l}" y="8" width="135" height="68" rx="4"/><rect class="ghost" x="${r - 96}" y="8" width="96" height="44" rx="10"/>` +
    g('stick', `<circle class="shape" r="${stick.r}"/><circle class="shape knob" r="${stick.r * 0.42}"/>`) + g('turnL', turnSvg(turnL, -1).replace('class="hit"', 'fill="transparent"')) + g('turnR', turnSvg(turnR, 1).replace('class="hit"', 'fill="transparent"')) +
    g('fire', `<circle class="shape fire" r="${fire.r}"/>`) + g('swap', `<rect class="shape swap" x="${-46 * w.k}" y="${-27 * w.k}" width="${92 * w.k}" height="${54 * w.k}" rx="${27 * w.k}"/><text class="glyph" x="${-18 * w.k}" font-size="${24 * w.k}">&#8644;</text><g transform="translate(${16 * w.k} 0)">${icon(1, 34 * w.k)}</g>`) +
    (p.mode ? g('mode', `<circle class="shape mode" r="${p.mode.r}"/><g transform="scale(${p.mode.r / 31}) translate(-23 -23)">${MODE_ICON}</g>`) : '');
  const s = sizeOf(lay(), chosen);
  $('partBar').innerHTML = `<div><button data-act="partSize" data-v="-1"${s <= SIZE_MIN ? ' disabled' : ''}>&#8722;</button><b>${T('parts')[PARTS.indexOf(chosen)]}<br><i>${T('percent', Math.round(s * 100))}</i></b><button data-act="partSize" data-v="1"${s >= SIZE_MAX ? ' disabled' : ''}>+</button>` +
    `<button data-act="partMortar">${T('tank')}: ${T('tanks')[arrangeMortar ? TANK_MORTAR : 0]}</button><button data-act="partReset">${T('partReset')}</button><button class="go" data-act="back">${T('done')}</button></div>` + (bad.size ? `<div class="warn">${T('partOverlap')}</div>` : `<div class="note">${T('partNote')}</div>`);
}
handlers.partMortar = () => { arrangeMortar = !arrangeMortar; if (chosen === 'mode') chosen = 'swap'; drawArrange(); };
handlers.arrange = () => { chosen = 'stick'; arrangeMortar = myTank === TANK_MORTAR; show('arrange'); drawArrange(); };
handlers.partSize = (v) => setPlace(resized(lay(), chosen, sizeOf(lay(), chosen) + 0.1 * v));
handlers.partReset = () => setPlace({});
$('parts').addEventListener('pointerdown', (e) => {
  const g = e.target.closest('[data-part]');
  if (!g || dragging) return;
  chosen = g.dataset.part;
  const p = place(lay(), usable())[chosen];
  dragging = { id: e.pointerId, dx: p.x - e.clientX, dy: p.y - e.clientY, far: false, x: e.clientX, y: e.clientY };
  $('parts').setPointerCapture(e.pointerId); drawArrange();
});
$('parts').addEventListener('pointermove', (e) => {
  if (!dragging || e.pointerId !== dragging.id) return;
  if (!dragging.far && Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) < 5) return; // only a tap to choose it
  dragging.far = true; setPlace(moved(lay(), usable(), chosen, e.clientX + dragging.dx, e.clientY + dragging.dy));
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('parts').addEventListener(type, (e) => { if (dragging && e.pointerId === dragging.id) dragging = null; });
handlers.layoutSwap = setLay('swap'); handlers.layoutK = setLay('k'); handlers.layoutTank = setLay('tank'); handlers.layoutBack = setLay('back'); handlers.layoutFull = setLay('full');

const TARGETS = [3, 5, 10, 20, 50, 0];
const TIME_OPTIONS = () => [60, 90, 120, 180, 300, 600, 0].map(n => [n, n ? T('secs', n) : T('unlimited')]);
const targetText = (n, rounds) => n ? T(rounds ? 'nRounds' : 'nPoints', n) : T('unlimited');

/** Only information: any number up to SLOTS can be played on every map. */
const manyWarning = (n, opt) => n > MANY ? `<div class="warn">${T('many', MANY)}${opt && mapCells(opt)[0] * mapCells(opt)[1] < 16 * n ? ' ' + T('manySmall') : ''}</div>` : '';

const themeStepper = (act, v, enabled) => stepper(T('theme'), act, named(T('themes')), v, enabled);
const weatherStepper = (act, v, enabled) => stepper(T('weather'), act, [[false, T('off')], [true, T('on')]], v, enabled) + (v ? `<div class="note">${T('weatherNote')}</div>` : '');
/** Power-ups that come by themselves, and those on the ground. */
const giftRows = (act, o, enabled) => stepper(T('gift'), act('gift'), named(T('gifts')), o.gift, enabled) +
  (o.gift ? stepper(T('giftTime'), act('giftTime'), [5, 10, 15, 20, 30, 45, 60].map(n => [n, T('secs', n)]), o.giftTime, enabled) : '') +
  (o.gift === 2 ? stepper(T('giftChance'), act('giftChance'), [10, 25, 50, 75, 90].map(n => [n, T('percent', n)]), o.giftChance, enabled) : '') +
  stepper(T('groundItems'), act('groundItems'), [[false, T('off')], [true, T('on')]], o.groundItems, enabled) + (o.gift ? `<div class="note">${T('giftNote', o.gift, o.giftTime, o.giftChance)}</div>` : '');

/** Where the teams start; not in capture the flag, which has its bases. */
const startRow = (act, o, enabled) => (hasTeams(o.mode) || o.mode === CUP2) && o.mode !== FLAG ? stepper(T('teamStart'), act('start'), named(T('starts')), o.start, enabled) + `<div class="note">${T('startNotes')[o.start]}</div>` : '';

/** The maze changes during the match. */
const shiftRows = (act, o, enabled) => stepper(T('shift'), act('shift'), named(T('shifts')), o.shift, enabled) +
  (o.shift ? stepper(T('shiftTime')[o.shift - 1], act('shiftTime'), [10, 15, 20, 30, 45, 60, 90, 120].map(n => [n, T('secs', n)]), o.shiftTime, enabled) + `<div class="note">${T('shiftNote')}</div>` : '');

/** Which types of tanks the match allows; what that means. */
const tankRows = (act, o, enabled) => stepper(T('tankOpt'), act('tanks'), named(T('tankOpts')), o.tanks, enabled) + `<div class="note">${T('tankOptNotes')[o.tanks]}</div>`;

const WINS = () => [1, 2, 3, 5].map(n => [n, T('nRounds', n)]);
const cupNote = (wins) => `<div class="note">${T('cupNote', wins, matchTime(wins))}</div>`;

/** The settings of the modes without rounds and what they are about. */
const MINUTES = () => [180, 300, 480, 900, 1800].map(n => [n, T('mins', n / 60)]);
const endlessRows = (act, o, enabled = true) => isArea(o.mode) ? stepper(T('areaGoal'), act('areaGoal'), [30, 50, 100, 200, 300, 500].map(n => [n, T('nPoints', n)]), o.areaGoal, enabled) +
  stepper(T('flagTime'), act('areaTime'), MINUTES(), o.areaTime, enabled) + stepper(T('areaMove'), act('areaMove'), [30, 45, 60, 90, 120, 0].map(n => [n, n ? T('secs', n) : T('never')]), o.areaMove, enabled) +
  stepper(T('areaArrow'), act('areaArrow'), [[false, T('off')], [true, T('on')]], o.areaArrow, enabled) : flagRows(act, o, enabled);
const endlessNote = (mode) => `<div class="note">${isArea(mode) ? T('areaNote') + ' ' + T(mode === AREA ? 'areaAlone' : 'areaTeams') : T('flagNote')}</div>`;
const endless = (mode) => mode === FLAG || isArea(mode);
const flagRows = (act, o, enabled) => stepper(T('flagGoal'), act('flagGoal'), [1, 3, 5].map(n => [n, T('nFlags', n)]), o.flagGoal, enabled) +
  stepper(T('flagTime'), act('flagTime'), MINUTES(), o.flagTime, enabled) +
  stepper(T('flagRule'), act('flagHome'), [[true, T('flagRules').true], [false, T('flagRules').false]], o.flagHome, enabled);

// ---------------------------------------------------------------- single player
const botCount = (o) => hasTeams(o.mode) ? o.team * 2 - 1 : isCup(o.mode) ? o.size - 1 : o.bots;
handlers.sMyTank = (v) => { chooseTank(v); drawSingle(); };
function drawSingle() {
  const o = savedSingle, kind = stepper(T('kind'), 'sMode', [0, 1, FLAG, AREA_TEAMS, AREA, CUP1, CUP2].map(n => [n, T('kinds')[n]]), o.mode);
  const act = (k) => 's' + k[0].toUpperCase() + k.slice(1), extras = themeStepper('sTheme', o.theme) + weatherStepper('sWeather', o.weather) + giftRows(act, o) + shiftRows(act, o), twoTeams = hasTeams(o.mode), bots = stepper('Bot', 'sBots', Array.from({ length: SLOTS - 1 }, (_, i) => [i + 1, String(i + 1)]), o.bots) + manyWarning(o.bots + 1, o);
  const count = botCount(o), types = tankRows(act, o) + (o.tanks ? '' : stepper(T('tankYours'), 'sMyTank', named(T('tanks')), myTank) +
    stepper(T('sniperBots'), 'sSnipers', Array.from({ length: count + 1 }, (_, i) => [i, `${i} / ${count}`]), Math.min(count, o.snipers)) +
    stepper(T('mortarBots'), 'sMortars', Array.from({ length: count + 1 }, (_, i) => [i, `${i} / ${count}`]), Math.min(count - Math.min(count, o.snipers), o.mortars)));
  const level = stepper(T('levelLabel'), 'sLevel', named(T('levels')), o.level) + types + startRow(act, o), ff = stepper(T('ff'), 'sFf', [[false, T('off')], [true, T('on')]], o.ff);
  const size = twoTeams ? stepper(T('teamSize'), 'sTeam', Array.from({ length: SLOTS / 2 }, (_, i) => [i + 1, `${i + 1}v${i + 1}`]), o.team) + manyWarning(o.team * 2, o) : bots;
  const own = endless(o.mode) ? size + level + endlessRows(act, o) + (twoTeams ? ff : '') + extras + endlessNote(o.mode)
    : isCup(o.mode) ? stepper(T('entrants'), 'sSize', [4, 8, 16, 32].map(n => [n, String(n)]), o.size) + manyWarning(o.size) + level + stepper(T('winsLabel'), 'sWins', WINS(), o.wins) + cupNote(o.wins) + extras
      : size + level + (twoTeams ? ff : '') + stepper(T('target'), 'sTarget', TARGETS.map(n => [n, targetText(n, twoTeams || o.bots === 1)]), o.target) + stepper(T('time'), 'sTime', TIME_OPTIONS(), o.time) + extras;
  $('singleBody').innerHTML = `<div class="cols"><div>` + kind + own + `</div><div class="wide">` + mapPicker(act, o) + rulesButton() + '</div></div>';
  drawPreview($('singleBody').querySelector('.maps'), o);
}
for (const [act, key] of [['sStart', 'start'], ['sTanks', 'tanks'], ['sSnipers', 'snipers'], ['sMortars', 'mortars'], ['sMode', 'mode'], ['sTeam', 'team'], ['sFlagGoal', 'flagGoal'], ['sFlagTime', 'flagTime'], ['sFlagHome', 'flagHome'], ['sAreaGoal', 'areaGoal'], ['sAreaTime', 'areaTime'], ['sAreaMove', 'areaMove'], ['sAreaArrow', 'areaArrow'], ['sFf', 'ff'], ['sSize', 'size'], ['sWins', 'wins'], ['sBots', 'bots'], ['sLevel', 'level'], ['sTarget', 'target'], ['sMap', 'map'], ['sCols', 'cols'], ['sRows', 'rows'], ['sTime', 'time'], ['sTheme', 'theme'], ['sWeather', 'weather'], ['sGift', 'gift'], ['sGiftTime', 'giftTime'], ['sGiftChance', 'giftChance'], ['sGroundItems', 'groundItems'], ['sShift', 'shift'], ['sShiftTime', 'shiftTime']]) {
  handlers[act] = (v) => {
    const o = savedSingle, n = o[key] = JSON.parse(v); if (key === 'snipers') o.mortars = Math.min(o.mortars, botCount(o) - n); else if (key === 'mortars') o.snipers = Math.min(o.snipers, botCount(o) - n); // both together not more than there are bots
    prefs.set('single', savedSingle); drawSingle(); };
}
handlers.startSingle = () => {
  const o = savedSingle;
  startWorker({ bots: Array.from({ length: botCount(o) }, (_, i) => [o.level, i < o.snipers ? TANK_SNIPER : i < o.snipers + o.mortars ? TANK_MORTAR : 0]), opt: { mode: o.mode, start: o.start, tanks: o.tanks, wins: o.wins, level: o.level, ff: hasTeams(o.mode) && o.ff, flagGoal: o.flagGoal, flagTime: o.flagTime, flagHome: o.flagHome, areaGoal: o.areaGoal, areaTime: o.areaTime, areaMove: o.areaMove, areaArrow: o.areaArrow, time: o.time, target: o.target, map: o.map, cols: o.cols, rows: o.rows, rules: saved.rules, theme: o.theme, weather: o.weather, gift: o.gift, giftTime: o.giftTime, giftChance: o.giftChance, groundItems: o.groundItems, shift: o.shift, shiftTime: o.shiftTime } }, 'single');
};

// ---------------------------------------------------------------- rooms: open, find, connect
let link = null; // { kind: 'single' | 'host' | 'guest', send, close, port }
let joined = false, connectTimer = 0;

function startWorker(msg, kind, port) {
  leave();
  const w = new Worker('host.js', { type: 'module' });
  link = { kind, port, send: (m) => w.postMessage(m), close: () => { w.onmessage = w.onerror = null; w.terminate(); if (kind === 'host' && LT) LT.closeRoom(); } };
  w.onmessage = (e) => receive(e.data);
  w.onerror = (e) => { leave(); $('menuWarn').textContent = T('startFail') + (e.message || '?'); };
  w.postMessage({ cmd: 'open', version: VERSION, name: myName(), tank: myTank, ...msg });
}
function openRoom() {
  if (!LT) { $('menuWarn').textContent = T('openFail') + '-'; return; }
  const r = JSON.parse(LT.openRoom(myName()));
  if (r.error) { $('menuWarn').textContent = T('openFail') + r.error; return; }
  startWorker({ url: `ws://127.0.0.1:${r.port}/host?k=${r.token}`, opt: { ...savedRoom, rules: saved.rules } }, 'host', r.port);
}
let lastRooms = null;
function listRooms() {
  const json = LT ? LT.rooms() : '[]';
  if (json + lang === lastRooms) return;
  lastRooms = json + lang;
  $('rooms').innerHTML = JSON.parse(json).map(r =>
    `<button data-act="room" data-v="${esc(r.addr)}">${esc(r.name)}<small>${esc(r.addr)}${r.v !== VERSION ? ' · ' + T('other') : ''}</small></button>`).join('') || `<div class="note">${T('noRooms')}</div>`;
}
$('addr').value = prefs.get('address', '');
handlers.room = (addr) => connect(addr);
handlers.connect = () => {
  let a = $('addr').value.trim().replace(/^\w+:\/\//, '').replace(/\/.*$/, '').replace(/,/g, '.');
  if (/^\d+(\.\d+){3}$/.test(a)) a += ':' + DEFAULT_PORT;
  if (!/^\d+(\.\d+){3}:\d{1,5}$/.test(a)) { $('joinWarn').textContent = T('badAddr'); return; }
  prefs.set('address', a);
  connect(a);
};
function connect(addr) {
  if (link) link.close();
  link = null; joined = false; clearTimeout(connectTimer);
  let ws;
  const fail = (why) => { clearTimeout(connectTimer); if (link) link.close(); link = null; joined = false; $('joinWarn').textContent = T(why); };
  try { ws = new WebSocket('ws://' + addr + '/join'); } catch (_) { fail('failed'); return; }
  $('joinWarn').textContent = T('connecting');
  link = { kind: 'guest', send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, close: () => { ws.onclose = ws.onmessage = null; ws.close(); } };
  connectTimer = setTimeout(() => fail('failed'), 6000);
  ws.onopen = () => link.send({ t: 'hello', v: VERSION, name: myName(), k: myTank });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'version' || m.t === 'full') fail(m.t); else receive(m);
  };
  ws.onclose = () => { if (joined) leave('closed'); else fail('failed'); };
}
/** Ends whatever is running and goes back to the menu (single player: to its setup screen). */
function leave(why) {
  clearTimeout(connectTimer);
  const kind = special || (link && link.kind);
  special = '';
  if (link) link.close();
  link = null; joined = false; roster = null; snaps = []; paused = false; setCup(null); applyRules(saved.rules);
  if (kind === 'single' && !why) { show('single'); drawSingle(); } else if (kind === 'practice' && !why) { show('settings'); drawSettings(); $('settingsBody').scrollTop = settingsAt; } else show('menu');
  $('menuWarn').textContent = why ? T(why) : '';
}

// ---------------------------------------------------------------- messages from the game
let myId = -1, roster = null, bySlot = {}, lastFx = -1, lastSent = '', ping = 0, paused = false;
function receive(m) {
  if (m.t === 'welcome') {
    clearTimeout(connectTimer);
    joined = true; myId = m.id; lastFx = -1; lastSent = ''; tookPart = false; ping = 0; watching = -1; fullMap = false; focus = null; applyLayout(); $('feed').textContent = '';
    resetClock();
    if (link.kind === 'single') { link.send({ t: 'start' }); }
  } else if (m.t === 'closed') leave('lost');
  else if (!joined) return;
  else if (m.t === 'cup') { countCup(m); setCup(m); }
  else if (m.t === 'maze') { newMaze = m.id; if (m.shift) { $('notice').classList.remove('on'); play('shift', 0.8); vibrate(40); } else if (cup) { lastFx = -1; watching = -1; } applyRules(m.rules); R.setMaze(m); resetClock(); focus = null; }
  else if (m.t === 'state') { if (m.phase === 'playing' && m.part[myId]) tookPart = true; onState(m); }
  else if (m.t === 'pong') { const d = performance.now() - m.c; ping = ping ? ping * 0.8 + d * 0.2 : d; }
  else if (m.t === 'roster') onRoster(m);
  else if (m.t === 'result') { countResult(m); showResult(m); }
}
setInterval(() => { if (joined) link.send({ t: 'ping', c: performance.now() }); }, 1000);

const typeOf = (i) => bySlot[i] ? tankType(roster.opt, bySlot[i].ty) : 0;
function onRoster(m) {
  if (!m.inMatch) applyRules(m.opt.rules); // during a match they come with the maze
  const was = roster && roster.inMatch;
  roster = m;
  if (!m.inMatch) setCup(null);
  bySlot = Object.fromEntries(m.players.map(p => [p.s, p]));
  R.setPlayers(bySlot, myId, hasTeams(m.opt.mode), typeOf);
  if (m.inMatch) { if (screen !== 'game') show('game'); if ($('list').classList.contains('on')) drawList(); }
  else if (link.kind === 'single') { if (was) leave(); }
  else if (!(screen === 'settings' && settingsFrom === 'room')) { if (screen !== 'room') show('room'); drawRoom(); }
}

// ---------------------------------------------------------------- room screen
const isHost = () => roster && roster.host === myId;
let listed = []; // slots in the list, to show whoever is new
function drawRoom() {
  const { opt, players } = roster, host = isHost(), teams = hasTeams(opt.mode), cupOn = isCup(opt.mode), pairs = opt.mode === CUP2;
  let info = '';
  if (link.kind === 'host') {
    const ips = (LT.ips() || '').split(',').filter(Boolean);
    info = ips.length ? T('address') + ': <b>' + ips.map(ip => esc(ip + ':' + link.port)).join(' · ') + '</b>' : T('noNet');
  }
  const why = roster.cannotStart, hostName = (bySlot[roster.host] || { n: '' }).n;
  $('roomInfo').innerHTML = [info, cupOn ? T('cupFill', cupSize(players.length), cupSize(players.length) - players.length) : '', why ? T(why) : host ? '' : esc(T('waitHost', hostName))].filter(Boolean).join('<br>');
  $('bStart').style.display = host ? '' : 'none';
  $('bStart').disabled = !!why;
  const bots = players.filter(p => p.bot >= 0).length, step = (n) => `<button data-act="addBots" data-v="${n}"${(n < 0 ? bots : players.length < SLOTS) ? '' : ' disabled'}>${n < 0 ? '&minus;' : '+'}${Math.abs(n) > 1 ? Math.abs(n) : ''}</button>`;
  // the row for the bots stays at the top while the list scrolls
  $('roomPlayers').innerHTML = `<div class="top"><h3>${T('players')} ${players.length}/${SLOTS}</h3>` + (host ? `<div class="bots"><span>${T('bots')}</span>${step(-5)}${step(-1)}<b>${bots}</b>${step(1)}${step(5)}</div>` : '') + '</div>' +
    manyWarning(players.length, cupOn ? null : opt) + players.map(p => {
    const bot = p.bot >= 0, tag = p.s === myId ? T('you') : p.s === roster.host ? T('hostTag') : '';
    const canTeam = teams && opt.pick === 0 && (host || p.s === myId);
    return `<div class="pl" data-slot="${p.s}"><i style="background:${esc(p.c)}"></i><span>${esc(p.n)} <small>${tag}</small></span>` +
      (pairs ? `<button data-act="cupTeam" data-v="${p.s}"${host ? '' : ' disabled'}>${T('cupTeam', p.ct)}</button>` : '') +
      (canTeam ? `<button data-act="team" data-v="${p.s}">&#8644;</button>` : '') +
      (opt.tanks ? '' : `<button data-act="slotTank" data-v="${p.s}"${p.s === myId || (bot && host) ? '' : ' disabled'}>${T('tanks')[p.ty]}</button>`) +
      (bot ? `<button data-act="botLevel" data-v="${p.s}"${host ? '' : ' disabled'}>${T('levels')[p.bot]}</button>` : '') +
      (bot && host ? `<button data-act="rmBot" data-v="${p.s}">&#10005;</button>` : '') + '</div>';
  }).join('') + (host && pairs && players.some(p => p.ct) ? `<button data-act="allLots">${T('allLots')}</button>` : '');
  const slots = players.map(p => p.s), added = slots.filter(s => !listed.includes(s));
  if (listed.length && added.length) document.querySelector(`.pl[data-slot="${added[added.length - 1]}"]`).scrollIntoView({ block: 'nearest' });
  listed = slots;
  const st = (label, key, options) => stepper(T(label), 'opt_' + key, options, opt[key], host);
  $('roomOpts').innerHTML = st('kind', 'mode', named(T('kinds'))) + mapPicker((k) => 'opt_' + k, opt, host) + tankRows((k) => 'opt_' + k, opt, host) + themeStepper('opt_theme', opt.theme, host) + weatherStepper('opt_weather', opt.weather, host) + giftRows((k) => 'opt_' + k, opt, host) + shiftRows((k) => 'opt_' + k, opt, host) +
    (teams ? st('split', 'pick', [[0, T('splitPick')], [1, T('splitAuto')]]) : '') + startRow((k) => 'opt_' + k, opt, host) + (teams || pairs ? st('ff', 'ff', [[false, T('off')], [true, T('on')]]) : '') +
    (endless(opt.mode) ? endlessRows((k) => 'opt_' + k, opt, host) + endlessNote(opt.mode) : cupOn ? st('winsLabel', 'wins', WINS()) + st('fillLevel', 'level', named(T('levels'))) + (opt.tanks ? '' : st('fillTank', 'fillTank', named([...T('tanks'), T('mixed')]))) + cupNote(opt.wins) : st('time', 'time', TIME_OPTIONS()) +
    st('target', 'target', TARGETS.map(n => [n, targetText(n, teams || players.length === 2)])));
  $('roomOpts').insertAdjacentHTML('beforeend', host ? rulesButton() : rulesList(opt.rules));
  drawPreview($('roomOpts').querySelector('.maps'), opt);
}
for (const key of ['map', 'cols', 'rows', 'theme', 'weather', 'mode', 'pick', 'ff', 'time', 'target', 'wins', 'level', 'flagGoal', 'flagTime', 'flagHome', 'areaGoal', 'areaTime', 'areaMove', 'areaArrow', 'gift', 'giftTime', 'giftChance', 'groundItems', 'shift', 'shiftTime', 'tanks', 'start', 'fillTank']) {
  handlers['opt_' + key] = (v) => {
    const value = { [key]: JSON.parse(v) };
    prefs.set('roomOpt', Object.assign(savedRoom, value));
    link.send({ t: 'settings', v: value });
  };
}
handlers.slotTank = (s) => {
  const v = (bySlot[s].ty + 1) % TANK_COUNT;
  if (+s === myId) { chooseTank(v); link.send({ t: 'tank', v }); } else { addTank = v; link.send({ t: 'tank', s: +s, v }); }
};
let addTank = 0, addLevel = 1; // a new bot gets the level and the type that were set last
handlers.addBots = (v) => { // more, or the last ones away
  if (+v > 0) for (let k = 0; k < +v; k++) link.send({ t: 'addbot', v: addLevel, k: addTank }); // the game ignores what does not fit
  else for (const p of roster.players.filter(p => p.bot >= 0).slice(+v)) link.send({ t: 'rmbot', s: p.s });
};
handlers.rmBot = (s) => link.send({ t: 'rmbot', s: +s });
handlers.botLevel = (s) => { addLevel = (bySlot[s].bot + 1) % 4; link.send({ t: 'botlevel', s: +s, v: addLevel }); };
handlers.team = (s) => { const v = 1 - bySlot[s].tm; link.send(+s === myId ? { t: 'team', v } : { t: 'setteam', s: +s, v }); };
handlers.cupTeam = (s) => { // the next team that still has a place; 0: by lot
  const ps = roster.players, n = cupSize(ps.length) / 2, free = (v) => v === 0 || ps.filter(p => p.s !== +s && p.ct === v).length < 2;
  let v = bySlot[s].ct;
  do v = (v + 1) % (n + 1); while (!free(v));
  link.send({ t: 'cupteam', s: +s, v });
};
handlers.allLots = () => link.send({ t: 'cuplots' });

// ---------------------------------------------------------------- tournament (engine/cup.js, bracket.js)
let cup = null, cupAt = 0, cupShown = '', goldenSeen = false;
function setCup(m) {
  const was = cup && cup.phase;
  cup = m; cupAt = performance.now();
  if (!m) { cupSeen = null; $('cup').classList.remove('on'); $('cup').innerHTML = ''; cupShown = ''; return; }
  if (m.phase !== was) {
    $('cup').classList.toggle('on', m.phase !== 'play');
    if (m.phase !== 'play') { release(); if (paused) closePanels(); }
    if (m.phase === 'end') play('win');
  }
  if ($('cup').classList.contains('on')) { drawCup(); if (m.phase !== was) showMine(); }
}
/** The tree for 32 is bigger than the screen: moves to your last match. */
function showMine() { const l = document.querySelectorAll('.s32 .mine'); if (l.length) l[l.length - 1].scrollIntoView({ block: 'center', inline: 'center' }); }
function drawCup() {
  const wait = cup.phase === 'draw' || cup.phase === 'break', end = cup.phase === 'end', left = Math.max(0, Math.ceil(cup.left - (performance.now() - cupAt) / 1000));
  const title = end ? T('cupEnd') : wait ? (cup.phase === 'draw' ? T('cupDraw') + ' · ' : '') + T('cupNext', stageName(cup, cup.ms[cup.leg[0]]), left) : T('cupNow');
  const b = (act, t, cls = '') => `<button data-act="${act}" class="${cls}">${T(t)}</button>`;
  const buttons = (end && isHost() ? b('toLobby', 'cupDone', 'go') : '') + (wait && isHost() ? b('cupNow', 'startNow', 'go') : '') + (cup.phase === 'play' ? b('list', 'close', 'go') : b('menu', 'menu'));
  const small = end ? '' : cup.phase === 'play' ? `${T('net')}: ${ping.toFixed(0)} ms · ${T('fps')}: ${fps.toFixed(0)}` : `${T('winsLabel')}: ${T('nRounds', cup.wins)}`;
  const seen = shownState && shownState.cup && cup.phase === 'play' ? shownState.cup.m : -1, body = end ? rankHtml(cup, myId) : treeHtml(cup, myId, seen);
  if (!$('cupBody')) $('cup').innerHTML = '<header></header><div id="cupBody"></div>';
  const head = $('cup').firstChild, html = `<h2>${title}<small>${small}</small></h2>${buttons}`;
  if (head.html !== html) { head.html = html; head.innerHTML = html; }
  if (cupShown !== body) { cupShown = body; $('cupBody').innerHTML = body; if (!end) drawLines($('cupBody'), cup); }
}
setInterval(() => { if (paused) cupAt += 250; if (cup && $('cup').classList.contains('on')) drawCup(); }, 250);
handlers.cupNow = () => link.send({ t: 'next' });
handlers.nextMatch = () => link.send({ t: 'watch' });
handlers.fast = () => link.send({ t: 'fast' });
/** Message at the end of a match: what the result means for you, or who won. */
function cupResult(st) {
  const m = cup.ms[st.cup.m], won = st.cup.w ? m.b : m.a, mine = cup.ents.findIndex(e => e.s.includes(myId)), end = Math.max(...cup.ms.map(x => x.st));
  const note = st.cup.lot ? `<small>${T('lotWon')}</small>` : '';
  if (mine !== m.a && mine !== m.b) return T('goesOn', entrantName(cup.ents[won])) + note;
  const win = mine === won;
  return (m.st === end ? T('placed')[(m.third ? 3 : 1) + !win] : win ? T('through') : m.st === end - 1 && cup.ms.length > 1 ? T('forThird') : T('out')) + note;
}
handlers.startMatch = () => link.send({ t: 'start' });

// ---------------------------------------------------------------- state buffer and interpolation
// States are shown slightly in the past, so there is normally a newer one to move towards. The delay adapts to
// how unevenly the messages arrive.
let newMaze = 0; // id of a maze that has come, until it is drawn: during a match the game waits for that
let snaps = [], shownState = null, base = null, jitter = 0, delay = 20, shownT = 0;
function resetClock() { snaps = []; shownState = null; base = null; jitter = 0; shownT = 0; }
function onState(m) {
  const now = performance.now(), off = now - m.st;
  if (base === null || off - base > 1000) { base = off; snaps = []; shownT = 0; }
  base = Math.min(off, base + 0.01);
  jitter = Math.max(off - base, jitter * 0.997);
  snaps.push(m);
  if (snaps.length > 40) snaps.shift();
}
/** Called when state b takes the place of a on the screen, so sounds and effects fit the picture. */
function onShown(a, b) {
  if (b.shift && (!a || a.shift !== b.shift)) { notice(T('shiftIn', b.shift)); play('tick', 0.6); }
  if (lastFx < 0) lastFx = b.fx.reduce((n, f) => Math.max(n, f[0]), 0);
  for (const f of b.fx) if (f[0] > lastFx) { lastFx = f[0]; effect(f); }
  if (a && a.maze === b.maze && !a.storm && b.storm) feedLine('<b>' + T('storms')[stormName(R.theme())] + '</b>');
  if (a && a.maze === b.maze) for (const c of changes(a, b, (i) => typeOf(i) === TANK_SNIPER)) happened(c, b);
}
const mix = (a, b, k) => a + (b - a) * k;
function sample(now) {
  if (!snaps.length) return null;
  delay += (Math.min(250, Math.max(20, jitter + 20)) - delay) * 0.1;
  const t = shownT = Math.max(shownT, now - base - delay);
  while (snaps.length > 1 && snaps[1].st <= t) snaps.shift();
  if (shownState !== snaps[0]) { onShown(shownState, snaps[0]); shownState = snaps[0]; }
  const a = snaps[0], b = snaps[1];
  if (!b || t <= a.st) return a;
  const k = Math.min(1, (t - a.st) / (b.st - a.st)), next = new Map(b.bullets.map(x => [x[6], x]));
  return {
    ...a,
    tanks: a.tanks.map((p, i) => {
      const q = b.tanks[i];
      if (!p[3] || !q[3] || Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 40) return p;
      const o = p.slice();
      o[0] = mix(p[0], q[0], k); o[1] = mix(p[1], q[1], k); o[2] = p[2] + normAngle(q[2] - p[2]) * k;
      if (p.length > 12 && q.length > 12) { o[11] = mix(p[11], q[11], k); if (p[11] > 0 && q[11] > 0) { o[13] = mix(p[13], q[13], k); o[14] = mix(p[14], q[14], k); } } // mortar (state() in game.js)
      return o;
    }),
    bullets: a.bullets.map(p => {
      const q = next.get(p[6]);
      if (!q) return p;
      const o = p.slice();
      o[0] = mix(p[0], q[0], k); o[1] = mix(p[1], q[1], k);
      return o;
    }),
    shells: a.shells.map(p => { const q = b.shells.find(s => s[4] === p[4]), o = p.slice(); if (q) o[2] = mix(p[2], q[2], k); return o; }),
  };
}

// ---------------------------------------------------------------- effects and kill messages
const nameTag = (i) => `<b style="color:${R.textColor(R.colorOf(i))}">${esc((bySlot[i] || { n: '?' }).n)}</b>`;
/** Plays a sound at a place on the map: quieter with distance (silent about a screen away), left or right. */
function soundAt(name, x, y, gain) {
  if (!focus) return;
  const dx = x - focus.c[0], dy = y - focus.c[1], near = 1 - Math.hypot(dx, dy) / VIEW_W;
  if (near > 0) play(name, gain * near * near, dx / VIEW_W * 1.5);
}
function shakeAt(x, y, size) { if (focus) R.shake(size * (1 - Math.hypot(x - focus.c[0], y - focus.c[1]) / (VIEW_W * 0.7))); }

function happened({ what, x, y, owner, bullet, angle, phase }, st) {
  if (what === 'shot') {
    const sniper = typeOf(owner) === TANK_SNIPER && bullet !== K_MISSILE;
    soundAt(sniper && bullet !== 1 ? 'snipe' : ['shot', 'gatling', '', 'shot', 'missile', 'shot', 'snipe'][bullet], x, y, bullet === 1 ? 0.45 : 0.7);
    R.flash(x, y, angle, bullet === 1 ? 0.8 : 1.3);
    if (owner === myId) vibrate(bullet === 1 ? 10 : sniper ? 45 : 18);
    if (owner === myId && sniper) R.recoil(angle, bullet === 1 ? 4 : 12);
  } else if (what === 'bounce') { soundAt('bounce', x, y, 0.35); R.sparks(x, y, owner); }
  else if (what === 'laser') { soundAt('laser', x, y, 0.9); if (owner === myId) vibrate(40); }
  else if (what === 'shell') { soundAt('mortar', x, y, 0.9); R.burst(x, y, ['#8a8a8a', '#c9c4b8', '#5d5d5d'], 9, 45); if (owner === myId) { vibrate(35); R.shake(4); } }
  else if (what === 'fall') soundAt('fall', x, y, 0.55);
  else if (what === 'mode') { const t = st.tanks[owner]; if (t[6] !== PW_INVIS || R.friend(owner)) soundAt('dig', x, y, 0.6); if (owner === myId) vibrate(30); } // an invisible opponent must not be heard
  else if (what === 'mine') { if (R.friend(owner)) soundAt('mine', x, y, 0.6); } // opponents must not hear it
  else if (phase === 'roundover') {
    const team = hasTeams(roster.opt.mode);
    if (!st.mo) play(st.draw || (st.rw < 0 && st.wt < 0) ? 'draw' : (team ? st.wt === (bySlot[myId] || {}).tm : st.rw === myId) ? 'win' : 'lose');
  } else if (phase === 'matchover') play(matchSound(st));
}

function matchSound(st) {
  const me = bySlot[myId];
  if (!me) return 'win'; // only watching
  if (st.cup && cup) { const m = cup.ms[st.cup.m]; return cup.ents[st.cup.w ? m.b : m.a].s.includes(myId) ? 'win' : 'lose'; }
  const teams = hasTeams(roster.opt.mode), v = teams ? st.ts : roster.players.map(p => st.score[p.s]), mine = teams ? st.ts[me.tm] : st.score[myId], best = Math.max(...v);
  return mine < best ? 'lose' : v.filter(x => x === best).length > 1 ? 'draw' : 'win';
}

function feedLine(html) {
  const d = document.createElement('div');
  d.innerHTML = html;
  $('feed').append(d);
  while ($('feed').children.length > 4) $('feed').firstChild.remove();
  setTimeout(() => d.remove(), 5000);
}
/** Short notice below the score: capture the flag. */
let noticeTimer = 0;
function notice(text) { const n = $('notice'); n.textContent = text; n.classList.add('on'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => n.classList.remove('on'), 2600); }
/** a: who did it (-1: nobody), b: team of the flag. */
function flagEvent(kind, x, y, a, b) {
  const mine = b === (bySlot[myId] || {}).tm, other = +!mine;
  if (kind === 'take') { notice(T('fTake')[a === myId ? 2 : other]); play(mine ? 'alarm' : 'pick', mine ? 0.6 : 0.7); if (a === myId || mine) vibrate(60); }
  else if (kind === 'drop') notice(T('fDrop')[other]);
  else if (kind === 'home') { notice(T('fHome')[other]); if (mine) play('pick', 0.5); }
  else { notice(T('fCap')[other]); play(mine ? 'lose' : 'win', 0.7); R.burst(x, y, [R.FLAG_COLOR[1 - b], '#ffd75e', '#fff'], 36, 120); }
}
/** own: side a holds the area now, before that it was side b (-1: nobody); soon: it moves in a moment; moved. */
function areaEvent(kind, x, y, a, b) {
  const team = hasTeams(roster.opt.mode), me = team ? (bySlot[myId] || {}).tm : myId;
  if (kind === 'soon') notice(T('areaSoon'));
  else if (kind === 'moved') { notice(T('areaMoved')); play('pick', 0.6); }
  else if (a === me) { notice(T(team ? 'areaOurs' : 'areaMine')); play('pick', 0.6); if (b !== -1) R.burst(x, y, ['#ffd75e', '#fff'], 20, 90); }
  else if (b === me || (team && b === -1)) { notice(T(team ? 'areaTheirs' : 'areaLost')); play('alarm', 0.45); }
}
function effect([, kind, x, y, a, b]) {
  if (kind === 'own' || kind === 'soon' || kind === 'moved') { if (!special) areaEvent(kind, x, y, a, b); return; }
  if (kind === 'take' || kind === 'drop' || kind === 'home' || kind === 'cap') { if (!special) flagEvent(kind, x, y, a, b); }
  else if (kind === 'kill') {
    R.burst(x, y, [R.colorOf(b), '#f5b041', '#555'], 36, 110);
    soundAt('boom', x, y, 1); shakeAt(x, y, b === myId ? 5 : 2.5);
    if (b === myId) { vibrate(250); diedAt = performance.now(); if (a !== myId) watching = a; }
    R.crater(x, y, 1);
    feedLine(a === b ? T('killSelf', nameTag(a)) : nameTag(a) + ' &#10132; ' + nameTag(b));
  } else if (kind === 'boom') { R.burst(x, y, ['#f39c12', '#e74c3c', '#f7dc6f'], 30, 130); R.crater(x, y, 0.8); soundAt('boom', x, y, 0.8); shakeAt(x, y, 3); }
  else if (kind === 'blast') { R.blast(x, y, b); R.burst(x, y, ['#ff5a1f', '#ffd23e', '#ff2f6e'], 16, 90); R.crater(x, y, 0.6); soundAt('blast', x, y, 0.8); shakeAt(x, y, 2); }
  else if (kind === 'pierce') { R.burst(x, y, ['#b9b2a4', '#8d8779'], 6, 45); soundAt('pierce', x, y, 0.5); }
  else if (kind === 'puff') { R.burst(x, y, ['#999', '#ccc'], 10, 40); soundAt('puff', x, y, 0.5); }
  else if (kind === 'shield') { R.burst(x, y, ['#5dade2', '#aed6f1'], 22, 90); soundAt('shield', x, y, 0.8); if (a === myId) vibrate(80); }
  else if (kind === 'nospot') { if (a === myId) notice(T('noSpot')); }
  else if (kind === 'reveal') R.burst(x, y, ['#ccd'], 12, 50);
  else if (kind === 'pick' && R.friend(a)) { R.floater(x, y, b); if (a === myId) play('pick', 0.6); }
}

// ---------------------------------------------------------------- camera, spectating
// Alive: the camera follows your tank; the overview map in the corner is nearly transparent (a tank may be behind it)
// and becomes opaque for a while when touched. After you are hit: another player or the whole map, chosen by a button.
const canvas = $('view'), ctx = canvas.getContext('2d');
let sw = 0, sh = 0, dpr = 1, mini = { x: 0, y: 0, w: 0, h: 0 };
let watching = -1, fullMap = false, diedAt = -1e9, focus = null, shift = [0, 0], fps = 60;
const MINI_ALPHA = 0.28, MINI_TIME = 4000; // overview map: normal opacity; how long it stays opaque after a touch (ms)
let miniUntil = 0, miniAlpha = MINI_ALPHA;

/** Size of the visible part of the map (world units): fills the screen and is the same for everybody with the same type of tank at most; k: viewOf that type. */
function viewSize(k) { const w = innerWidth, h = innerHeight, s = Math.max(w / VIEW_W, h / VIEW_H) / k; return [w / s, h / s]; }
function resize() {
  sw = innerWidth; sh = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(sw * dpr); canvas.height = Math.round(sh * dpr);
}
addEventListener('resize', () => {
  resize(); release(); applyLayout();
  if (screen === 'arrange') drawArrange(); else if (screen === 'single') drawSingle(); else if (screen === 'room' && roster) drawRoom();
});

/** Normally a small part of a big map; touched: the whole map, larger. Returns the shown part. */
function placeMini(cam, open) {
  const part = R.miniPart(cam.cx, cam.cy, open), [, , pw, ph] = part, full = R.miniPart(cam.cx, cam.cy, true), all = !open || (full[2] === R.miniPart(0, 0, false)[2] && full[3] === R.miniPart(0, 0, false)[3]);
  const fit = (w, h, a, b) => Math.min(sw * a / w, sh * b / h), k = all ? fit(pw, ph, 0.17, 0.34) : fit(pw, ph, 0.42, 0.55), w = pw * k, h = ph * k;
  const el = $('mini');
  if (el.w !== w || el.h !== h) { el.w = w; el.h = h; el.style.width = w + 'px'; el.style.height = h + 'px'; }
  const normal = R.miniPart(0, 0, false);
  mini = { x: el.offsetLeft, y: el.offsetTop, w, h, fine: fit(normal[2], normal[3], 0.17, 0.34) * dpr };
  return part;
}
// pointerdown: a second finger gets no click while the first one holds the joystick
$('mini').addEventListener('pointerdown', () => { const now = performance.now(); miniUntil = miniUntil > now ? 0 : now + MINI_TIME; });
handlers.viewMode = () => { fullMap = !fullMap; };

/** The whole map with everybody, in the free area between the buttons: beside them or above/below them. */
function drawWhole(st, time) {
  const [W, H] = R.mapSize(), fit = (w, h) => Math.min(w / (W + 10), h / (H + 10));
  const beside = fit(sw - 280, sh), between = fit(sw, sh - 2 * 60);
  R.drawScene(ctx, { x: 0, y: 0, w: sw, h: sh }, W / 2, H / 2, Math.max(beside, between), st, time);
}

const living = (st) => st.tanks.map((t, i) => t[3] && bySlot[i] ? i : -1).filter(i => i >= 0);
function step(d) {
  const st = snaps[0], ids = st ? living(st) : [];
  if (ids.length) watching = ids[(ids.indexOf(watching) + d + ids.length) % ids.length];
}
handlers.prev = () => step(-1); handlers.next = () => step(1);

let raised = 0, high = null, aimed = 0; // mortar mode, or a sniper that aims: how far the camera has risen (0..1), and to where; direction of the aim
/** Middle of the close view. The camera glides when it changes to another tank. */
function camera(st, id, dt, dead) {
  const [W, H] = R.mapSize(), k0 = viewOf(typeOf(myId)), [vw, vh] = viewSize(k0), t = st.tanks[id] || [W / 2, H / 2];
  const c = viewCenter(t[0], t[1], W, H, vw, vh, k0); // the own type's view, also while watching somebody else
  if (dead) c[1] = Math.max(c[1], t[1] - vh / 2 + 85 * vh / sh); // keep the watched tank above the buttons
  if (st.tut) c[1] = Math.min(c[1], H <= vh ? H / 2 - 24 : Infinity, t[1] + vh / 2 - 95); // below the box with the task
  if (focus && focus.id !== id) shift = [focus.c[0] - c[0], focus.c[1] - c[1]];
  else if (!focus) shift = [0, 0];
  focus = { id, c: [c[0] + shift[0], c[1] + shift[1]] };
  const k = Math.exp(-7 * dt);
  shift = [shift[0] * k, shift[1] * k];
  // mortar mode: the camera rises until everything that the mortar reaches is on the screen
  const own = id === myId && t[3] && t[11] > 0, [w1, h1] = viewSize(1);
  if (own) { high = modeView({ x: t[0], y: t[1], a: t[2] }, W, H, w1, h1); if (st.tut) high.cy -= 0.1 * h1 * high.k; } // below the box with the task
  // sniper tank: while it aims the view grows and moves in the direction of the barrel
  if (id === myId && t[3] && t[9] > 0) aimed = t[2];
  if (typeOf(myId) === TANK_SNIPER) {
    if (id === myId && t[3] && raised + t[9] > 0) { high = aimView(t[0], t[1], aimed, W, H, w1, h1); if (st.tut) high.cy -= 0.17 * h1 * high.k; }
    raised = Math.max(0, Math.min(1, raised + (id === myId && t[3] && t[9] > 0 ? dt / Math.max(C.sniper_zoom, 0.01) : -dt / Math.max(C.sniper_zoom_back, 0.01))));
  } else raised += ((own ? t[11] : 0) - raised) * Math.min(1, dt * 8);
  if (raised < 0.004 || !high) { raised = own ? raised : 0; return { cx: focus.c[0], cy: focus.c[1], w: vw, h: vh, w0: vw }; }
  const e = raised * raised * (3 - 2 * raised), mid = (a, b) => a + (b - a) * e;
  return { cx: mid(focus.c[0], high.cx), cy: mid(focus.c[1], high.cy), w: mid(vw, w1 * high.k), h: mid(vh, h1 * high.k), w0: vw };
}

let lastFrame = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (screen === 'settings') drawDemo($('demo'), layout, dt);
  if (screen !== 'game' || !joined) { stormSound('', 0); return; }
  if (dt > 0) fps = fps * 0.95 + 0.05 / dt;
  { const t = shownState && shownState.tanks[myId]; touch.fine = !!(t && t[11] > 0); }
  sendInput();
  const st = sample(performance.now());
  if (!st) return;
  if (!paused) R.updateEffects(dt, st);
  const me = st.tanks[myId], dead = !st.tut && !st.practice && !st.flag && !st.area && !(me && me[3]) && now - diedAt > 1000;
  if (dead) { const ids = living(st); if (!ids.includes(watching) && ids.length) watching = ids[0]; }
  const cam = camera(st, dead && watching >= 0 ? watching : myId, dt, dead), time = now / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  R.setCloseScale(sw / cam.w0 * dpr, dpr);
  stormSound(stormName(R.theme()), paused || st.phase === 'matchover' || (cup && cup.phase !== 'play') ? 0 : st.storm);
  const [shx, shy] = R.shakeOffset(time), eye = st.tanks[dead && watching >= 0 ? watching : myId];
  if (dead && fullMap) drawWhole(st, time);
  else R.drawScene(ctx, { x: 0, y: 0, w: sw, h: sh }, cam.cx + shx, cam.cy + shy, sw / cam.w, st, time, eye && [eye[0], eye[1]]);
  if (newMaze && R.mazeReady()) { link.send({ t: 'drawn', v: newMaze }); newMaze = 0; }
  if (!dead) {
    const part = placeMini(cam, now < miniUntil);
    miniAlpha += ((now < miniUntil ? 1 : MINI_ALPHA) - miniAlpha) * Math.min(1, dt * 10);
    R.drawMiniMap(ctx, mini, part, st, cam, miniAlpha);
    if (feel.arrow && (st.flag || (st.area && st.area.arrow))) drawArrows(st, cam);
    drawStick();
  }
  hud(st, dead);
}
// Small arrows to what is outside the screen: whoever carries a flag, in the color of the flag; the area, in the color of
// who holds it, and in its last seconds also the next place (white).
const ARROW = [0, 10, 14, 19], ARROW_ALPHA = 0.8;
function drawArrows(st, cam) {
  const s = sw / cam.w, r = ARROW[feel.arrow], me = st.tanks[myId], pad = r + 6;
  const boxes = ['stick', 'turnL', 'turnR', 'fire', ...(spots.mode ? ['mode'] : [])].map(id => { const { x, y, box } = spots[id]; return [x + box[0], y + box[1], x + box[2], y + box[3]]; }), e = $('mini');
  boxes.push([e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight]);
  const to = st.flag ? st.flag.f.map(([, , on, by], team) => on === 1 && by !== myId && [st.tanks[by], R.FLAG_COLOR[team]]).filter(Boolean)
    : [[st.area.at, R.areaColor(st.area)], ...(st.area.next ? [[st.area.next, '#fff']] : [])];
  to.forEach(([t, color]) => {
    const x = (t[0] - cam.cx) * s + sw / 2, y = (t[1] - cam.cy) * s + sh / 2;
    if (x > 0 && x < sw && y > 0 && y < sh) return;
    const a = Math.atan2(t[1] - me[1], t[0] - me[0]);
    let px, py, k = 1; // on an oval around the middle; further in where a button is
    do { px = sw / 2 + Math.cos(a) * sw * 0.34 * k; py = sh / 2 + Math.sin(a) * sh * 0.33 * k; k -= 0.06; }
    while (k > 0.3 && boxes.some(([x0, y0, x1, y1]) => px > x0 - pad && px < x1 + pad && py > y0 - pad && py < y1 + pad));
    R.drawArrow(ctx, px, py, a, r, color, ARROW_ALPHA);
  });
}
function drawStick() {
  const s = touch.stick, { x, y, r: Rr } = spots.stick;
  if (!s && document.body.dataset.hint === 'stick') {
    const k = (performance.now() / 1100) % 1;
    ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#6fb1f5'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, Rr * (0.9 + 0.3 * k), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  }
  drawStickAt(ctx, x, y, Rr, s ? s.dx : 0, s ? s.dy : 0, !!s);
}

// ---------------------------------------------------------------- HUD
const shown = {};
function put(id, html) { if (shown[id] !== html) { shown[id] = html; $(id).innerHTML = html; } }
let tutWas = {};
/** The box with the task; the controls that it is about are highlighted. */
function drawTutorial(t, me) {
  document.body.classList.toggle('tut', !!t);
  const hint = t && !t.ok && !t.end ? { move: 'stick', back: 'stick', turn: 'turn', bounce: 'turn', fire: 'fire', laser: me[4] ? 'fire' : '', blast: 'fire', sniper: 'fire', mortar: me[11] >= 1 && me[12] ? 'fire' : 'mode', swap: me[4] === 1 ? 'fire' : '' }[t.id] || '' : '';
  document.body.dataset.hint = hint;
  if (!t) { if (special !== 'practice') put('tutBox', ''); tutWas = {}; return; }
  if (t.id === tutWas.id && t.got > tutWas.got && !t.ok) play('pick', 0.6);
  if (t.ok && !tutWas.ok) play('win', 0.6);
  tutWas = t;
  if (t.end) {
    put('tutBox', `<h2>${T('tutEnd')}</h2><p>${T('tutEndText')}</p><div><button data-act="tutPlay" class="go">${T('single')}</button><button data-act="leaveGame">${T('menu')}</button></div>`);
    return;
  }
  const [title, text] = T('tut')[t.id](layout), held = me[4] || me[6], last = t.n === t.of - 1;
  const more = t.id === 'powers' && held ? `<p><b>${T('pw')[held]}:</b> ${T('pwDesc')[held]}</p>` : '';
  const note = t.hit ? T('tutHit') : t.ok ? T('tutOk') : '';
  put('tutBox', `<button data-act="tutSkip" class="${t.id === 'powers' ? 'go' : ''}">${T(t.id === 'powers' ? 'tutNext' : 'tutSkip')}</button><h3>${t.n + 1}/${t.of} · ${title}</h3>` +
    (note ? `<p class="${t.ok ? 'ok' : 'bad'}">${note}</p>` : `<p>${text}</p>${more}`));
}
function hud(st, dead) {
  if (!roster) return;
  const me = st.tanks[myId], teams = hasTeams(roster.opt.mode), ps = roster.players;
  const col = (c, v) => `<span style="color:${esc(c)}">${v}</span>`;
  const flag = (t) => st.flag ? `<svg class="fl ${['', 'taken', 'down'][st.flag.f[t][2]]}" viewBox="0 0 15 17"><path d="M2 1v15" stroke="#f2ead8" stroke-width="2"/><path d="M3 1.5h11v8H3z" fill="${R.FLAG_COLOR[t]}"/></svg>` : '';
  const ar = st.area, area = !ar ? '' : `<i class="ar${ar.on === 2 ? ' both' : ''}" style="background:${ar.on === 1 ? R.areaColor(ar) : 'transparent'}">${ar.left >= 0 ? ar.left : ''}</i>`;
  const lead = ar && !teams ? ps.reduce((p, q) => st.score[q.s] > st.score[p.s] ? q : p, ps[0]) : null; // free-for-all: also who is ahead
  const score = lead && ps.length > 2 ? `${T('score')} ${st.score[myId]}${area}` + (st.score[lead.s] > st.score[myId] ? `<small>${col(R.textColor(lead.c), esc(lead.n))} ${st.score[lead.s]}</small>` : '')
    : ar ? (teams ? col('#ff7a70', st.ts[0]) + area + col('#7db4ff', st.ts[1]) : `${esc(ps[0].n)} ${st.score[ps[0].s]}${area}${st.score[ps[1].s]} ${esc(ps[1].n)}`) : teams ? flag(0) + col('#ff7a70', st.ts[0]) + ' : ' + col('#7db4ff', st.ts[1]) + flag(1)
    : ps.length === 2 ? `${esc(ps[0].n)} ${st.score[ps[0].s]} : ${st.score[ps[1].s]} ${esc(ps[1].n)}` : T('score') + ' ' + st.score[myId];
  const s = Math.ceil(st.rt);
  put('top', `<span>${score}</span>` + (st.rt >= 0 ? `<span>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span>` : ''));

  let msg = '';
  const name = (i) => (bySlot[i] || { n: '?' }).n;
  if (st.phase === 'starting') msg = me[3] ? T('getReady') : T('late');
  else if (st.phase === 'roundover') {
    msg = st.draw ? T('timeUp') : st.wt >= 0 ? esc(T('teamWonRound', T('teamNames')[st.wt])) : st.rw === myId ? T('wonRound') : st.rw >= 0 ? esc(T('roundWonBy', name(st.rw))) : T('nobody');
  } else if (st.phase === 'matchover') {
    const v = teams ? st.ts : ps.map(p => st.score[p.s]), best = Math.max(...v), first = v.indexOf(best);
    msg = (v.lastIndexOf(best) !== first ? T('draw') : esc(T('matchWon', teams ? T('teamNames')[first] : ps[first].n))) + `<small>${T('backLobby')}</small>`;
  } else if (!st.part[myId]) msg = `<small>${T('late')}</small>`;
  if (st.flag || st.area) endlessHud(st.flag || st.area);
  function endlessHud(live) {
    const left = live.back.find(([i]) => i === myId), own = bySlot[myId] && bySlot[myId].tm;
    if (st.phase === 'starting') msg = T('getReady') + `<small>${T(st.flag ? 'flagStart' : 'areaStart')}</small>`;
    else if (st.phase === 'playing') msg = !me[3] && left ? `<small>${T('backIn', left[1])}</small>` : '';
    if (live.g && !goldenSeen) notice(T(st.flag ? 'goldenFlag' : 'goldenPoint'));
    goldenSeen = live.g;
    if (!st.flag) return;
    const other = st.flag.f[1 - own], home = R.bases()[own];
    if (other && other[3] === myId && st.flag.need && st.flag.f[own][2] && Math.hypot(me[0] - home[0], me[1] - home[1]) < 30) notice(T('needOwn'));
  }
  if (st.tut || st.practice) msg = '';
  if (st.cup && cup) {
    const m = cup.ms[st.cup.m], playing = st.part[myId];
    if (st.phase === 'starting') msg = (st.cup.g ? T('golden') : playing ? T('getReady') : entrantName(cup.ents[m.a]) + ' – ' + entrantName(cup.ents[m.b])) + `<small>${stageName(cup, m)}</small>`;
    else if (st.phase === 'matchover') msg = cupResult(st);
    else if (st.phase === 'playing') msg = '';
    if (st.cup.g && !goldenSeen) feedLine('<b>' + T('goldenNote') + '</b>');
    goldenSeen = st.cup.g;
  }
  $('nextMatch').classList.toggle('on', !!st.cup && !st.part[myId] && st.cup.run > 1);
  $('fast').classList.toggle('on', !!st.cup && st.cup.f && isHost());
  put('msg', paused ? '' : msg);
  drawTutorial(st.tut, me);
  document.body.classList.toggle('practice', !!st.practice);
  if (st.practice) put('tutBox', practiceBar());

  document.body.classList.toggle('dead', dead);
  document.body.classList.toggle('full', dead && fullMap);
  $('watch').classList.toggle('on', dead && (st.phase !== 'matchover' || !!st.cup) && watching >= 0);
  put('viewMode', T(fullMap ? 'watchPlayers' : 'wholeMap'));
  if (dead) put('watchName', T('watching') + ' ' + nameTag(watching));
  const weapon = me[4], key = weapon + ',' + me[5];
  if (shown.fire !== key) {
    shown.fire = key;
    const img = $('fire').querySelector('img');
    img.style.display = weapon ? '' : 'none';
    if (weapon) img.src = R.iconUrl(weapon);
    $('fire').querySelector('span').textContent = weapon && me[5] > 1 ? me[5] : '';
  }
  // sniper tank: a ring around the button fills while it aims (yellow) and while it loads (white)
  const mortar = me.length > 12, dug = mortar ? me[11] : 0, wait = mortar ? (dug > 0 ? C.mortar_reload : C.mortar_rate) : C.sniper_reload; // mortar tank: also a ring while it loads
  if (mortar !== !!spots.mode) arrangeControls();
  const button = !mortar || !me[3] || paused ? '' : `on${me[12] ? ' set' : ''}${dug > 0 && dug < 1 ? ' moves' : ''}`;
  if (shown.mode !== button) { shown.mode = button; $('mode').className = button; }
  if (dug > 0 && dug < 1) $('mode').style.setProperty('--p', Math.round(dug * 100) + '%');
  $('fire').classList.toggle('off', dug > 0 && !(me[12] && dug >= 1));
  const load = !me[3] || (weapon && !me[9] && !dug && !(typeOf(myId) === TANK_SNIPER && snipes(weapon))) ? 0 : me[9] ? R.aimShare(me) : me[10] ? Math.max(0, 1 - me[10] / wait) : 0, ring = Math.round(load * 50) * 2 + (me[9] ? 'a' : '');
  if (shown.ring !== ring) { shown.ring = ring; $('fire').style.setProperty('--p', parseInt(ring) + '%'); $('fire').classList.toggle('aims', !!me[9]); $('fire').classList.toggle('loads', !me[9] && load > 0); }
  const swap = (st.swap || []).find(x => x[0] === myId);
  put('swap', swap && me[3] && !paused ? `&#8644;<img src="${R.iconUrl(swap[1])}" alt="">` : '');
  put('passive', me[3] && me[6] ? `<img src="${R.iconUrl(me[6])}" alt="">${Math.ceil(me[7])}` : '');
}

function drawList() {
  const st = snaps[snaps.length - 1], { opt, players, teamScore } = roster, teams = hasTeams(opt.mode), flags = opt.mode === FLAG, area = isArea(opt.mode);
  const score = (p) => st ? st.score[p.s] : 0;
  const row = (p) => `<tr class="${p.s === myId ? 'me' : ''} ${st && !st.tanks[p.s][3] ? 'out' : ''}"><td><b style="color:${R.textColor(p.c)}">${esc(p.n)}</b>${p.bot >= 0 ? ` <small>${T('levels')[p.bot]}</small>` : ''}</td><td>${p.k} / ${p.d}</td><td>${flags ? p.fc + ' / ' + p.fr : teams && area ? T('secs', p.ah) : teams ? '' : score(p)}</td></tr>`;
  const head = (a, b) => `<tr><th>${a}</th><th>${T('kd')}</th><th>${b}</th></tr>`;
  const body = teams ? [0, 1].map(t => head(T('teamNames')[t] + (flags || area ? ': ' + (st ? st.ts : teamScore)[t] : ''), flags ? T('flagsShort') : area ? T('areaShort') : teamScore[t]) + players.filter(p => p.tm === t).map(row).join('')).join('')
    : head(T('players'), T('score')) + players.slice().sort((a, b) => score(b) - score(a)).map(row).join('');
  $('list').innerHTML = `<table>${body}</table><div class="note">${T('targetTag', flags ? T('nFlags', opt.flagGoal) : area ? T('nPoints', opt.areaGoal) : targetText(opt.target, teams || players.length === 2))} · ${T('net')}: ${ping.toFixed(0)} ms · ${T('fps')}: ${fps.toFixed(0)}</div>`;
}
setInterval(() => { if ($('list').classList.contains('on') && roster) drawList(); }, 500);
handlers.list = () => {
  if (cup) { if (cup.phase === 'play' && $('cup').classList.toggle('on')) { closePanels(); cupShown = ''; drawCup(); showMine(); } return; }
  closePanels('list'); if ($('list').classList.toggle('on')) drawList(); };

/** After a match, over the lobby or the setup screen: what everybody did in it (message `result`, engine/game.js). */
function showResult({ mode, duel, ts, players }) {
  const teams = hasTeams(mode), all = teams ? ts : players.map(p => p.sc), best = Math.max(...all), first = all.indexOf(best);
  const title = all.lastIndexOf(best) !== first ? T('draw') : T('matchWon', teams ? T('teamNames')[first] : players[first].n);
  // the columns belong to the kind of game: [title, value, text]; the last ones are its goal and decide the order
  const cols = [['hits', p => p.k], ['gotHit', p => p.d]], secs = (n) => T('secs', n);
  if (mode === FLAG) cols.push(['flagsSaved', p => p.fr], ['flagsWon', p => p.fc]);
  else if (isArea(mode)) cols.push(['areaTime', p => p.ah, secs]);
  else if (!teams) cols.push(['roundsWon', p => p.w]);
  if (!teams && !duel) cols.push(['score', p => p.sc]);
  const goal = teams && !(mode === FLAG || isArea(mode)) ? cols[0][1] : cols[cols.length - 1][1];
  const table = (list) => `<table><tr><th>${teams ? '' : T('players')}</th>${cols.map(c => `<th>${T(c[0])}</th>`).join('')}</tr>` +
    list.sort((a, b) => goal(b) - goal(a) || b.k - a.k || a.d - b.d).map(p => `<tr class="${p.s === myId ? 'me' : ''}"><td><b style="color:${R.textColor(p.c)}">${esc(p.n)}</b>${p.bot >= 0 ? ` <small>${T('levels')[p.bot]}</small>` : ''}</td>` +
      cols.map(([, value, text]) => `<td>${text ? text(value(p)) : value(p)}</td>`).join('') + '</tr>').join('') + '</table>';
  $('result').innerHTML = `<header><h2>${esc(title)}</h2><button class="go" data-act="closeResult">${T('close')}</button></header><div class="body">` +
    (teams ? [0, 1].map(t => `<div><h3 style="color:${['#ff7a70', '#7db4ff'][t]}"><span>${T('teamNames')[t]}</span><span>${ts[t]}</span></h3>${table(players.filter(p => p.tm === t))}</div>`).join('') : `<div>${table(players.slice())}</div>`) + '</div>';
  $('result').classList.add('on');
}
handlers.closeResult = () => $('result').classList.remove('on');

// ---------------------------------------------------------------- statistics of the player of this phone (settings)
const NO_STATS = { played: 0, won: 0, hits: 0, got: 0, streak: 0, best: 0, cups: 0 };
let stats = { ...NO_STATS, ...prefs.get('stats', {}) }, tookPart = false, cupSeen = null; // cupSeen: what is already counted of this tournament
function count(matches, wins, hits, got) {
  stats.played += matches; stats.won += wins; stats.hits += hits; stats.got += got;
  if (matches) { stats.streak = wins ? stats.streak + 1 : 0; stats.best = Math.max(stats.best, stats.streak); }
  prefs.set('stats', stats);
}
function countResult({ mode, ts, players }) {
  const me = players.find(p => p.s === myId);
  if (!me || !tookPart) return;
  tookPart = false;
  const teams = hasTeams(mode), mine = teams ? ts[me.tm] : me.sc, others = teams ? [ts[1 - me.tm]] : players.filter(p => p !== me).map(p => p.sc);
  count(1, +others.every(v => v < mine), me.k, me.d);
}
/** Every match of a tournament counts as soon as it is over. */
function countCup(m) {
  const mine = m.ents.findIndex(e => e.s.includes(myId));
  if (m.phase === 'draw' || !cupSeen) cupSeen = { ms: m.phase === 'draw' ? [] : m.ms.filter(x => x.w >= 0).map(x => x.id), k: 0, d: 0, end: false };
  if (mine < 0) return;
  for (const x of m.ms) if (x.w >= 0 && !cupSeen.ms.includes(x.id)) {
    cupSeen.ms.push(x.id);
    if (x.a !== mine && x.b !== mine) continue;
    const [k, d] = m.stat[myId] || [0, 0];
    count(1, +(x.w === mine), k - cupSeen.k, d - cupSeen.d); cupSeen.k = k; cupSeen.d = d;
  }
  if (m.phase === 'end' && !cupSeen.end) { cupSeen.end = true; if (m.rank[0][2] === mine) { stats.cups++; prefs.set('stats', stats); } }
}
const statsTable = () => `<table class="stats">` + [['stPlayed', stats.played], ['stWon', stats.won + (stats.played ? ` (${T('percent', Math.round(stats.won / stats.played * 100))})` : '')], ['stBest', stats.best], ['stStreak', stats.streak], ['stHits', stats.hits], ['stGot', stats.got], ['stCups', stats.cups]]
  .map(([k, v]) => `<tr><td>${T(k)}</td><td>${v}</td></tr>`).join('') + `</table><div class="note">${T('statsNote')}</div><button data-act="statsReset">${T('statsReset')}</button>`;
/** Asks once more: the first press only changes the button. */
handlers.statsReset = (_, b) => {
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = T('statsSure'); return; }
  stats = { ...NO_STATS }; prefs.set('stats', stats); drawSettings();
};

function closePanels(except) {
  for (const id of ['list', 'gameMenu']) if (id !== except) $(id).classList.remove('on');
  setPaused(false);
}
/** Only single player can be paused; a room goes on. */
function setPaused(on) {
  if (paused === on || !link || link.kind !== 'single') return;
  paused = on;
  link.send({ cmd: 'pause', on });
  if (!on) resetClock();
}
function openMenu() {
  closePanels('gameMenu'); release();
  const single = link.kind === 'single', b = (act, t, cls = '') => `<button data-act="${act}" class="${cls}">${T(t)}</button>`;
  $('gameMenu').innerHTML = `<h2>${T(single ? 'paused' : 'menu')}</h2>` + b('menu', 'resume', 'go') + (!single && isHost() ? b('toLobby', 'toLobby') : '') + b('leaveGame', 'leaveGame');
  $('gameMenu').classList.add('on');
  setPaused(true);
}
handlers.menu = () => { if ($('gameMenu').classList.contains('on')) closePanels(); else openMenu(); };
handlers.toLobby = () => link.send({ t: 'lobby' });
handlers.leaveGame = () => leave();
handlers.back = () => window.onBack();

/** Android's back button. False: nothing to go back from, the app closes. */
window.onBack = () => {
  if ($('result').classList.contains('on')) { handlers.closeResult(); return true; }
  if (screen === 'menu') return false;
  if (screen === 'game') { if ($('list').classList.contains('on')) closePanels(); else if (cup && cup.phase === 'play' && $('cup').classList.contains('on')) handlers.list(); else handlers.menu(); }
  else if (screen === 'room') leave();
  else if (screen === 'arrange') { show('settings'); drawSettings(); }
  else if (screen === 'settings' && settingsFrom !== 'menu') { show(settingsFrom); if (settingsFrom === 'room') drawRoom(); else drawSingle(); }
  else { // single, join, settings
    if (link) link.close();
    link = null; joined = false; clearTimeout(connectTimer);
    show('menu');
  }
  return true;
};
document.addEventListener('visibilitychange', () => {
  silence(document.hidden);
  release();
  if (document.hidden && screen === 'game' && link && link.kind === 'single') openMenu();
});

// ---------------------------------------------------------------- input
function sendInput() {
  const m = current(), s = JSON.stringify(m);
  if (s !== lastSent) { lastSent = s; link.send(m); }
}
initInput(canvas, $('fire'), [$('turnL'), $('turnR')], () => { if (spots && touch.at !== spotsAt) arrangeControls(); }, () => { if (screen === 'game' && joined && !paused) link.send({ t: 'fire' }); });
$('mode').addEventListener('pointerdown', (e) => { e.preventDefault(); if (joined && !paused) link.send({ t: 'mode' }); });
$('swap').addEventListener('pointerdown', (e) => { // not a click: another finger is on the joystick
  e.preventDefault();
  const s = shownState && (shownState.swap || []).find(x => x[0] === myId);
  if (s && joined && !paused) link.send({ t: 'swap', v: s[1] });
});

addEventListener('pointerdown', unlockSound, true); addEventListener('pointerup', unlockSound, true);
// ---------------------------------------------------------------- pictures behind the menu
const SLIDES = 8, SLIDE_TIME = 2500;
let slide = Math.floor(Math.random() * SLIDES);
/** Pictures of the game fade into each other; they are loaded and changed only while the menu is open. */
function nextSlide() {
  const box = $('slides'), on = feel.slides && screen === 'menu' && !document.hidden;
  box.classList.toggle('on', feel.slides);
  if (!on) return;
  slide = (slide + 1) % SLIDES;
  const img = new Image();
  img.onload = () => {
    box.append(img); img.offsetWidth; img.className = 'show'; // offsetWidth: start the transition from the hidden state
    setTimeout(() => { while (box.children.length > 1) box.firstChild.remove(); }, 900);
  };
  img.src = `slides/${slide}.webp`;
}
setInterval(nextSlide, SLIDE_TIME);
applyTexts(); applyLayout(); applyFeel(); if (!prefs.get('tutorialSeen')) show('first'); nextSlide(); resize();
requestAnimationFrame(frame);
