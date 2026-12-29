// Web Worker on the host's phone: runs the game (engine/game.js) 60 times a second, away from the drawing
// thread. The host's own screen talks to it with postMessage, the other phones over the relay (Relay.java
// describes the "id|text" prefixes). In single player there is no relay.
import { Cup } from './engine/cup.js';
import { Tutorial } from './engine/tutorial.js';
import { Practice } from './engine/practice.js';
import { TICK_RATE } from './engine/settings.js';

const LOCAL = 0;             // connection id of the host's own screen; the relay counts from 1
const conns = new Map();     // connection id -> slot
let ws = null, game = null, version = '', paused = false, pausedAt = 0, offset = 0, tick = 0, lastPhase = '';

function sendTo(id, m) { if (id === LOCAL) postMessage(m); else if (ws) ws.send(id + '|' + JSON.stringify(m)); }
function broadcast(m, droppable) {
  postMessage(m);
  if (ws && ws.readyState === 1 && conns.size > 1) ws.send((droppable ? '~|' : '*|') + JSON.stringify(m));
}

/** To the players in these slots only (tournament: everybody sees his own match). */
function sendMany(slots, m, droppable) {
  let text = '';
  for (const [id, slot] of conns) {
    if (!slots.includes(slot)) continue;
    if (id === LOCAL) postMessage(m); else if (ws && ws.readyState === 1) ws.send((droppable ? '~' : '') + id + '|' + (text = text || JSON.stringify(m)));
  }
}

onmessage = (e) => {
  const m = e.data;
  if (m.cmd === 'open') {
    version = m.version;
    game = m.tutorial ? new Tutorial({ broadcast, names: m.tutorial }) : m.practice ? new Practice({ broadcast, name: m.practice }) : new Cup({ broadcast, sendMany });
    if (!m.url) { start(m); return; }
    ws = new WebSocket(m.url);
    ws.onopen = () => { setInterval(() => ws.send('.'), 2000); start(m); };
    ws.onmessage = (ev) => fromRelay(ev.data);
    ws.onclose = () => postMessage({ t: 'closed' });
  } else if (m.cmd === 'pause') {
    if (m.on === paused) return;
    paused = m.on;
    if (paused) pausedAt = performance.now(); else offset += performance.now() - pausedAt;
  } else receive(LOCAL, m);
};

function start(m) {
  join(LOCAL, m.name, m.tank);
  const host = game.host;
  if (m.opt) game.message(host, { t: 'settings', v: m.opt });
  for (const [v, k] of m.bots || []) game.message(host, { t: 'addbot', v, k });
  loop(performance.now(), performance.now());
}

function join(id, name, tank) {
  const slot = game.join(name, tank);
  if (slot < 0) { sendTo(id, { t: 'full' }); return; }
  conns.set(id, slot);
  sendTo(id, { t: 'welcome', id: slot });
  sendTo(id, game.mazeMsg());
  sendTo(id, game.roster());
  if (game.welcome) game.welcome(slot);
}

function fromRelay(s) {
  const bar = s.indexOf('|'), head = s.slice(0, bar);
  if (head[0] === '+') return; // the player joins when it says hello
  if (head[0] === '-') {
    const id = +head.slice(1), slot = conns.get(id);
    conns.delete(id);
    if (slot !== undefined) game.leave(slot);
    return;
  }
  let m;
  try { m = JSON.parse(s.slice(bar + 1)); } catch (_) { return; }
  if (m && typeof m === 'object') receive(+head, m);
}

function receive(id, m) {
  const slot = conns.get(id);
  if (m.t === 'ping') sendTo(id, { t: 'pong', c: +m.c || 0 });
  else if (m.t === 'hello') {
    if (slot !== undefined) return;
    if (m.v !== version) sendTo(id, { t: 'version' }); else join(id, m.name, m.k);
  } else if (slot === undefined) return;
  else if (m.t === 'in') game.setInput(slot, m);
  else if (m.t === 'fire') game.fire(slot);
  else if (m.t === 'swap') game.swap(slot, m.v);
  else if (m.t === 'mode') game.toggleMode(slot);
  else if (m.t === 'drawn') game.drawn(slot, m.v);
  else game.message(slot, m);
}

function loop(last, next) {
  const now = performance.now();
  if (!paused) {
    game.step(Math.min(0.05, (now - last) / 1000));
    const st = Math.round((now - offset) * 10) / 10;
    // in the lobby nothing moves: a few messages a second are enough
    if (game.cup) game.sendStates(st);
    else if (game.phase !== 'lobby' || lastPhase !== 'lobby' || ++tick % 15 === 0) {
      const s = game.state();
      s.st = st;
      broadcast(s, true);
    }
    lastPhase = game.phase;
  }
  next += 1000 / TICK_RATE;
  if (next < now - 100) next = now;
  setTimeout(loop, Math.max(0, next - performance.now()), now, next);
}
