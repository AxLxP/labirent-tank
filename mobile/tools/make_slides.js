// Makes the pictures behind the main menu (web/slides/*.webp): bots play the real game until a good moment comes.
//   node mobile/tools/make_slides.js [output folder] [only these numbers, e.g. 2,5]      needs Playwright
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const WEB = path.join(__dirname, '../web'), OUT = process.argv[2] || path.join(WEB, 'slides');
const only = process.argv[3] ? process.argv[3].split(',').map(Number) : null;
const SCENES = [
  { theme: 1, map: 0, want: 'crowd', seed: 3 }, { theme: 2, map: 0, want: 'laser', seed: 5 },
  { theme: 3, map: 0, want: 'missile', seed: 8 }, { theme: 4, map: 0, want: 'gatling', seed: 2 },
  { theme: 0, map: 0, want: 'frag', seed: 4 }, { theme: 2, map: 0, want: 'storm', seed: 7 },
  { theme: 3, map: 0, want: 'shield', seed: 6 }, { theme: 4, map: 0, want: 'laser', seed: 9 },
];

async function scene({ theme, map, want, seed, depth = 2 }) { // runs in the page
  const R = await import('/render.js'), { Game } = await import('/engine/game.js'), { changes } = await import('/changes.js');
  const { C, VIEW_W } = await import('/engine/settings.js');
  C.item_min_delay = 0.4; C.item_max_delay = 1; // many power-ups
  let s = seed;
  const g = new Game({ random: () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; } });
  g.opt = { ...g.opt, map, theme, time: 0, target: 0, weather: want === 'storm' };
  for (let i = 0; i < 16; i++) g.addSlot('', 1 + i % 3);
  g.startMatch();
  R.setEffects({ flash: true, trail: true, sparks: true, shake: false, tracks: true, marks: true, glow: true, themes: true, depth });
  const W = 1280, H = 590, scale = W / (VIEW_W * 0.72), vw = W / scale, vh = H / scale;
  R.setPlayers(Object.fromEntries(g.slots.map((p, i) => [i, { n: p.name, c: p.color, tm: 0 }])), -1, false); R.setCloseScale(scale);
  let prev = null, mazeId = -1, lastFx = 0, best = null;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  for (let k = 0; k < 60 * 40; k++) {
    if (want === 'laser') g.tanks.forEach(t => { if (t.alive && !t.weapon) { t.weapon = 1; t.ammo = 1; } }); // bots rarely find one
    g.step(1 / 60);
    const st = g.state();
    if (st.maze !== mazeId) { R.setMaze(g.mazeMsg()); mazeId = st.maze; prev = null; }
    for (const [id, kind, x, y, a, b] of st.fx) if (id > lastFx) {
      lastFx = id;
      if (kind === 'kill') { R.burst(x, y, [R.colorOf(b), '#f5b041', '#555'], 36, 110); R.crater(x, y, 1); }
      if (kind === 'boom') { R.burst(x, y, ['#f39c12', '#e74c3c', '#f7dc6f'], 30, 130); R.crater(x, y, 0.8); }
      if (kind === 'shield') R.burst(x, y, ['#5dade2', '#aed6f1'], 22, 90);
    }
    if (prev) for (const e of changes(prev, st)) { if (e.what === 'shot') R.flash(e.x, e.y, e.angle, 1.3); if (e.what === 'bounce') R.sparks(e.x, e.y, e.owner); }
    prev = st; R.updateEffects(1 / 60, st);
    if (st.phase !== 'playing' || (k % 3 && want !== 'laser') || k < 300) continue;
    st.tanks.forEach((t, i) => {
      if (!t[3] || t[6] === 8) return;
      const seen = (p) => Math.abs(p[0] - t[0]) < vw / 2 - 12 && Math.abs(p[1] - t[1]) < vh / 2 - 12, near = st.tanks.filter(q => q[3] && seen(q)).length, shots = st.bullets.filter(seen);
      const count = (kind) => shots.filter(b => b[3] === kind).length;
      const has = { crowd: near >= 5, laser: st.beams.some(b => b[0] === i && b[1] > 0.6), missile: count(4) > 0, gatling: count(1) >= 4, frag: count(2) >= 5, shield: t[6] === 6, storm: st.storm > 0.9 }[want];
      const score = has ? near * 2 + Math.min(shots.length, 8) + (want === 'storm' ? st.tanks.filter(q => q[3] && Math.hypot(q[0] - t[0], q[1] - t[1]) < 80).length * 4 : 0) : 0;
      if (score > (best ? best.score : 0)) {
        const cx = Math.max(vw / 2 - 5, Math.min(g.M.cols * 40 - vw / 2 + 5, t[0])), cy = Math.max(vh / 2 - 5, Math.min(g.M.rows * 40 - vh / 2 + 5, t[1]));
        c.setTransform(1, 0, 0, 1, 0, 0);
        R.drawScene(c, { x: 0, y: 0, w: W, h: H }, cx, cy, scale, st, k / 60, [t[0], t[1]]);
        best = { score, url: canvas.toDataURL('image/webp', 0.72) };
      }
    });
  }
  return best;
}

(async () => {
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
  const http = require('http').createServer((q, r) => { try { r.setHeader('content-type', types[path.extname(q.url)] || 'text/html'); r.end(q.url === '/' ? '<html></html>' : fs.readFileSync(WEB + q.url)); } catch (_) { r.statusCode = 404; r.end(); } }).listen(0);
  const browser = await chromium.launch();
  fs.mkdirSync(OUT, { recursive: true });
  await Promise.all(SCENES.map(async (s, i) => {
    if (only && !only.includes(i)) return;
    const page = await browser.newPage();
    page.on('pageerror', e => console.log(i, e.message));
    await page.goto(`http://localhost:${http.address().port}/`);
    const best = await page.evaluate(scene, s);
    if (!best) { console.log(i, s.want, 'no such moment: try another seed'); return; }
    fs.writeFileSync(path.join(OUT, i + '.webp'), Buffer.from(best.url.split(',')[1], 'base64'));
    console.log(i, s.want, 'score', best.score, fs.statSync(path.join(OUT, i + '.webp')).size);
  }));
  await browser.close(); http.close();
})().catch(e => { console.error(e); process.exit(1); });
