// The tournament on the screen: the tree of matches like at a world cup (both halves meet in the middle) and the ranking.
// Only builds HTML and the lines between the matches; app.js decides when it is shown.
import { T, esc } from './i18n.js';

const last = (cup) => Math.max(...cup.ms.map(m => m.st));
/** Name of the stage of match m: final, semi-final, ... */
export const stageName = (cup, m) => T('stages')[m.third ? 'third' : 2 ** (last(cup) - m.st + 1)];
export const entrantName = (e) => e ? e.n.map(esc).join(' + ') : '';

function matchBox(cup, m, myId, watched) {
  const row = (k, points, other) => {
    const e = cup.ents[k];
    if (!e) return '<div class="e"><span>&ndash;</span></div>';
    const cls = ['e', e.s.includes(myId) ? 'mine' : '', m.w === k ? 'won' : m.w >= 0 ? 'lost' : ''].join(' ');
    return `<div class="${cls}">${e.n.length > 1 ? '' : `<i style="background:${esc(e.c[0])}"></i>`}<span>${entrantName(e)}</span><b>${m.on || m.w >= 0 ? points : ''}${m.lot && m.w === k ? '*' : ''}</b></div>`;
  };
  return `<div class="m${m.on ? ' on' : ''}${m.id === watched ? ' seen' : ''}" data-m="${m.id}">${row(m.a, m.sa, m.b)}${row(m.b, m.sb, m.a)}</div>`;
}

export function treeHtml(cup, myId, watched = -1) {
  const end = last(cup), col = (list, title) => `<div class="col"><h4>${title}</h4><div>${list.map(m => matchBox(cup, m, myId, watched)).join('')}</div></div>`;
  const left = [], right = [];
  for (let st = 0; st < end; st++) {
    const ms = cup.ms.filter(m => m.st === st), half = ms.length / 2, title = stageName(cup, ms[0]);
    left.push(col(ms.slice(0, half), title)); right.unshift(col(ms.slice(half), title));
  }
  const final = cup.ms.find(m => m.st === end && !m.third), third = cup.ms.find(m => m.third);
  const middle = `<div class="col mid"><h4>${stageName(cup, final)}</h4><div>${matchBox(cup, final, myId, watched)}</div>${third ? `<h4>${stageName(cup, third)}</h4><div class="third">${matchBox(cup, third, myId, watched)}</div>` : ''}</div>`;
  return `<div class="tree s${cup.ents.length}${cup.two ? ' two' : ''}">${left.join('')}${middle}${right.join('')}<svg></svg>${cup.ms.some(m => m.lot) ? `<p>* ${T('byLot')}</p>` : ''}</div>`;
}

/** Lines from every match to the next one; needs the finished layout. */
export function drawLines(box, cup) {
  const svg = box.querySelector('svg');
  if (!svg) return;
  const o = svg.getBoundingClientRect(), at = (m) => box.querySelector(`[data-m="${m.id}"]`).getBoundingClientRect();
  svg.innerHTML = cup.ms.filter(m => !m.third && m.st < last(cup)).map(m => {
    const next = cup.ms.find(x => !x.third && x.st === m.st + 1 && x.k === m.k >> 1), a = at(m), b = at(next), right = a.left > b.left;
    const x1 = (right ? a.left : a.right) - o.left, x2 = (right ? b.right : b.left) - o.left, y1 = a.top + a.height / 2 - o.top, y2 = b.top + b.height / 2 - o.top, x = (x1 + x2) / 2;
    return `<path d="M${x1} ${y1}H${x}V${y2}H${x2}"${m.w >= 0 ? ' class="w"' : ''}/>`;
  }).join('');
}

export function rankHtml(cup, myId) {
  const place = (r) => r[0] === r[1] ? r[0] + '.' : `${r[0]}–${r[1]}.`, e = (r) => cup.ents[r[2]];
  const step = (n) => { const r = cup.rank.find(x => x[0] === n); return r ? `<div class="p${n}${e(r).s.includes(myId) ? ' mine' : ''}"><span>${e(r).n.map(esc).join('<br>')}</span><b>${n}</b></div>` : ''; };
  const rounds = (k) => cup.ms.reduce(([w, l], m) => m.a === k ? [w + m.sa, l + m.sb] : m.b === k ? [w + m.sb, l + m.sa] : [w, l], [0, 0]).join(' : ');
  const stat = (r, n) => e(r).s.map(i => (cup.stat[i] || [0, 0])[n]).join('<br>');
  return `<div class="podium">${step(2)}${step(1)}${step(3)}</div><div class="rank"><table><tr><th></th><th></th><th>${T('hits')}</th><th>${T('gotHit')}</th><th>${T('rounds')}</th></tr>` +
    cup.rank.slice().sort((a, b) => a[0] - b[0]).map(r => `<tr class="${e(r).s.includes(myId) ? 'me' : ''}"><td>${place(r)}</td><td>${e(r).n.map(esc).join('<br>')}</td><td>${stat(r, 0)}</td><td>${stat(r, 1)}</td><td>${rounds(r[2])}</td></tr>`).join('') + '</table></div>';
}
