// Tests of the mobile room server (Relay.java, Discovery.java) and of the page's worker protocol.
// Needs Java 17+ and Node 22+:  node mobile/test/relay.test.js
import { spawn, execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import assert from 'assert';
const here = import.meta.dirname;
const dir = path.join(here, '../android/app/src/main/java/com/axlxp/labirenttank');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lt-'));
execFileSync('javac', ['-encoding', 'UTF-8', '-d', out, path.join(dir, 'Relay.java'), path.join(dir, 'Discovery.java'), path.join(here, 'TestServer.java')], { stdio: 'inherit' });
const java = spawn('java', ['-cp', out, 'TestServer'], { stdio: ['ignore', 'pipe', 'inherit'] });
let log = '';
java.stdout.on('data', d => { log += d; });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(f, what, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = f(); if (v) return v; await sleep(10); }
  assert.fail('timeout: ' + what);
}
function open(url) {
  const ws = new WebSocket(url), c = { ws, got: [], closed: false, opened: false, send: (s) => ws.send(s) };
  ws.onopen = () => { c.opened = true; }; ws.onmessage = (e) => c.got.push(e.data);
  ws.onclose = () => { c.closed = true; }; ws.onerror = () => {};
  return c;
}
const ALIVE = [];
const keep = setInterval(() => { for (const c of ALIVE) if (c.ws.readyState === 1) c.send(c.host ? '.' : '{"t":"ping"}'); }, 1000);

async function main() {
  const port = +(await until(() => /^(\d+)\n/.exec(log), 'server start', 15000))[1], base = 'ws://127.0.0.1:' + port;

  // nobody can join before the host, and the host needs the token
  const early = open(base + '/join'), fake = open(base + '/host?k=wrong');
  await until(() => early.closed && fake.closed, 'refused connections');

  const host = open(base + '/host?k=secret'); host.host = true; ALIVE.push(host);
  await until(() => host.opened, 'host');
  await sleep(100);
  const a = open(base + '/join'); await until(() => host.got.length === 1, 'join a');
  const b = open(base + '/join'); await until(() => host.got.length === 2, 'join b');
  assert.match(host.got[0], /^\+1\|/); assert.match(host.got[1], /^\+2\|/);

  a.send('merhaba | ğüş'); await until(() => host.got.includes('1|merhaba | ğüş'), 'client -> host');
  host.send('2|only b'); host.send('*|all | x'); host.send('.'); host.send('99|nobody'); host.send('bad');
  const big = 'é'.repeat(20000); host.send('1|' + big);
  await until(() => b.got.length === 2 && a.got.length === 2, 'host -> clients');
  assert.deepStrictEqual(b.got, ['only b', 'all | x']); assert.deepStrictEqual(a.got, ['all | x', big]);

  // droppable messages at game speed: a healthy connection loses none
  a.got.length = 0;
  for (let i = 0; i < 120; i++) { host.send('~|' + i + 'x'.repeat(1000)); await sleep(8); }
  await until(() => a.got.length === 120, 'state messages');
  assert.deepStrictEqual(a.got.map(s => parseInt(s, 10)), [...Array(120).keys()]);

  a.got.length = b.got.length = 0;
  host.send('~1|droppable, only a'); await until(() => a.got.length === 1, 'droppable message to one player');
  assert.deepStrictEqual([a.got, b.got], [['droppable, only a'], []]);

  host.got.length = 0;
  host.send('!2|'); await until(() => b.closed && host.got.includes('-2|'), 'kick');
  a.send('z'.repeat(270000)); await until(() => a.closed && host.got.includes('-1|'), 'message too big');

  const c = open(base + '/join'); await until(() => c.opened, 'join c');
  host.ws.close(); await until(() => c.closed, 'room closes with the host');

  // discovery (skipped where the machine has no broadcast interface)
  const lines = () => log.trim().split('\n').slice(1).map(l => l.split('\t'));
  if ((await until(() => lines()[2], 'room list'))[1]) {
    const rooms = JSON.parse(await until(() => lines().map(l => l[0]).find(l => l !== '[]'), 'room found'));
    assert.strictEqual(rooms[0].name, 'Oda "1" ş'); assert.match(rooms[0].addr, new RegExp(':' + port + '$'));
    console.log('discovery ok:', rooms[0].addr);
  } else console.log('discovery skipped: no local network');
  console.log('all mobile tests passed');
}
main().then(() => 0, (e) => { console.error(e); return 1; }).then((code) => { clearInterval(keep); java.kill(); fs.rmSync(out, { recursive: true }); process.exit(code); });
