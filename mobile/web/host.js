'use strict';
// Web Worker on the host's phone. In the finished game the simulation runs here, away from the drawing
// thread. For now it is a connection test: it sends everybody a message as big as a real game state, 60
// times a second, and answers pings. See Relay.java for the "id|text" prefixes.
const TICK = 1000 / 60;
const COLORS = ['#e6194b', '#4363d8', '#2fa84f', '#f58231', '#911eb4', '#1ba3c6', '#f032e6', '#9a6324'];
const PAD = 'x'.repeat(900); // a state message of an 8-player match is about 1000 bytes
const players = new Map();   // connection id -> { name, x, y }
let ws, version, seq = 0;

onmessage = (e) => {
  version = e.data.version;
  ws = new WebSocket(e.data.url);
  ws.onopen = () => { postMessage('ready'); setInterval(() => ws.send('.'), 2000); loop(performance.now()); };
  ws.onmessage = (m) => receive(m.data);
  ws.onclose = () => postMessage('closed');
};

function receive(s) {
  const bar = s.indexOf('|'), head = s.slice(0, bar), body = s.slice(bar + 1);
  if (head[0] === '+') return; // the player is added when it says hello
  if (head[0] === '-') { if (players.delete(+head.slice(1))) sendRoster(); return; }
  const id = +head;
  let m;
  try { m = JSON.parse(body); } catch (_) { return; }
  if (!m) return;
  if (m.t === 'ping') ws.send(id + '|{"t":"pong","c":' + (+m.c || 0) + '}');
  else if (m.t === 'hello') {
    if (m.v !== version) { ws.send(id + '|' + JSON.stringify({ t: 'version', v: version })); return; }
    if (players.size >= 8) { ws.send(id + '|{"t":"full"}'); return; }
    const used = new Set([...players.values()].map(p => p.c));
    players.set(id, { name: String(m.name || '').slice(0, 14) || '?', x: 0.5, y: 0.5, c: COLORS.find(c => !used.has(c)) });
    ws.send(id + '|' + JSON.stringify({ t: 'welcome', id }));
    sendRoster();
  } else if (m.t === 'at' && players.has(id)) {
    const p = players.get(id), f = (v) => Math.min(1, Math.max(0, +v || 0));
    p.x = f(m.x); p.y = f(m.y);
  }
}

function sendRoster() {
  ws.send('*|' + JSON.stringify({ t: 'roster', players: [...players].map(([id, p]) => ({ id, n: p.name, c: p.c })) }));
}

function loop(next) {
  if (ws.readyState !== 1) return;
  const now = performance.now();
  if (next < now - 100) next = now;
  if (players.size) {
    ws.send('~|' + JSON.stringify({ t: 'state', q: ++seq, p: [...players].map(([id, p]) => [id, p.x, p.y]), pad: PAD }));
  }
  next += TICK;
  setTimeout(loop, Math.max(0, next - performance.now()), next);
}
