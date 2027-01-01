// A plain 2D board with the same interface as scene.js, for devices where 3D does not show.
function createFlat(host, { terrain, board: B, marks }, SIDE) {
const cv = document.createElement('canvas'), g = cv.getContext('2d'); host.append(cv); cv.style.touchAction = 'none';
const fast = location.hash.includes('fast') ? 12 : 1, wait = s => new Promise(r => setTimeout(r, s * 1000 / fast));
const units = new Map(), fx = new Set(); let obj = [-1, -1, -1], zone = [0, false], plan = null, box = { x: 0, y: 0, s: 1 }, stop = false;
const tween = (s, fn) => new Promise(done => { const t0 = performance.now(), f = { run(now) { const k = Math.min(1, (now - t0) / (s * 1000 / fast)); fn(k); if (k === 1) { fx.delete(f); done(); } } }; fx.add(f); });
function disc(x, y, r, fill, line, w = 10) { g.beginPath(); g.arc(x, y, r, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = w; g.stroke(); } }
function text(t, x, y, px, c) { g.font = `700 ${px}px "Saira Condensed","Arial Narrow",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = px / 5; g.strokeStyle = '#07080b'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); }
function line(a, b, c, w, dash = []) { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.setLineDash([]); }
function token(v, x, y, alpha) {
  const u = v.u, n = u.p.tough > 1 ? u.p.tough : u.p.models, c = SIDE[u.side]; g.globalAlpha = alpha; disc(x, y, u.r - 6, u.side ? '#3d2335' : '#1d3557');
  const a = Math.PI * 2 / n; g.lineWidth = 34; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(x, y, u.r - 19, i * a - Math.PI / 2 + 10 / u.r, (i + 1) * a - Math.PI / 2 - 10 / u.r); g.strokeStyle = i < v.hp ? c : '#3a1218'; g.stroke(); }
  text(v.name.split(' ').slice(/\d$/.test(v.name) ? -2 : -1).join(' '), x, y, 74 * Math.sqrt(B / 3600), '#fff'); if (v.state) text(v.state, x, y - u.r - 46, 74, '#ffd95e'); g.globalAlpha = 1;
}
const LOOK = [['#8b8880', '#d8d3c4', 'Pillar'], ['#6a5a42', '#c0a070', 'Barricade'], ['#2c2827', '#8a7a6c', 'Crater'], ['#2f7a1b', '#9dff4a', 'Acid']], floats = new Set(), shots = new Set();
function draw(now) {
  if (stop) return; requestAnimationFrame(draw);
  const w = host.clientWidth, h = host.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w || !h) return;
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
  // Between the side columns on wide screens; under the unit cards on phones.
  const wide = w > 600, size = wide ? Math.min(h - 20, w - (w > 900 ? 630 : 320)) : Math.min(w - 12, h - 270); box = { s: size / B, x: (w - size) / 2, y: wide ? (h - size) / 2 : 110 };
  for (const f of [...fx]) f.run(now);
  g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#07080b'; g.fillRect(0, 0, w, h); const k = box.s * d; g.setTransform(k, 0, 0, k, box.x * d, box.y * d);
  g.fillStyle = '#35363a'; g.fillRect(0, 0, B, B); g.strokeStyle = '#45464b'; g.lineWidth = 5; for (let i = 300; i < B; i += 300) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, B); g.moveTo(0, i); g.lineTo(B, i); g.stroke(); } g.strokeStyle = '#a9803a'; g.lineWidth = 20; g.strokeRect(0, 0, B, B);
  if (zone[1]) { g.globalAlpha = .28; g.fillStyle = SIDE[zone[0]]; g.fillRect(0, zone[0] ? 0 : B * 2 / 3, B, B / 3); g.globalAlpha = 1; }
  for (const t of terrain) { const [f, l, n] = LOOK[t.kind]; g.beginPath(); t.pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.fillStyle = f; g.fill(); g.strokeStyle = l; g.lineWidth = 10; g.stroke(); text(n, t.pts.reduce((a, p) => a + p[0], 0) / t.pts.length, t.pts.reduce((a, p) => a + p[1], 0) / t.pts.length, 66, '#fff'); }
  obj.forEach((o, i) => { const c = o < 0 ? '#e8eef6' : SIDE[o], { x, y } = marks[i]; disc(x, y, 300, null, c, 8); disc(x, y, 50, c, '#07080b'); });
  const p = plan, u = p?.unit, from = p?.spot ?? u;
  if (u) { if (p.rings) { disc(u.x, u.y, u.p.rush, null, '#f0a530', 9); disc(u.x, u.y, u.p.advance, '#37c8dc22', '#37c8dc', 9); } for (const r of p.rays ?? []) line(from, r.t, ['#3ddc84', '#ffdc5a', '#d8344a77'][r.sight], r.sight === 2 ? 8 : 14, r.sight === 1 ? [46, 32] : []); }
  for (const v of units.values()) token(v, v.x, v.y, v.fade * (v.done ? .6 : 1));
  if (u?.placed) disc(u.x, u.y, u.r + 24, null, '#fff', 12); if (p?.foe) disc(p.foe.x, p.foe.y, p.foe.r + 24, null, '#ff4560', 14);
  if (p?.spot) { const s = p.spot, c = s.ok === false ? '#ff4560' : s.rush ? '#f0a530' : SIDE[u.side]; if (u.placed) [u, ...(p.path ?? [s])].reduce((a, b) => (line(a, b, c, 12, [50, 34]), b)); token({ u, hp: u.hp, name: p.name ?? '' }, s.x, s.y, .6); disc(s.x, s.y, u.r, null, c, 14); }
  for (const s of shots) disc(s.x, s.y, s.r, s.c); for (const f of floats) { g.globalAlpha = f.a; text(f.t, f.x, f.y, 130, f.c); g.globalAlpha = 1; }
}
requestAnimationFrame(draw);
function float(v, t, c) { const f = { t, c, x: v.x, y: v.y, a: 1 }; floats.add(f); tween(1.1, k => { f.y = v.y - 80 - k * 170; f.a = 1 - k * k; }).then(() => floats.delete(f)); }
const play = {
  async drop() { await wait(.15); },
  async move(i, to) { const v = units.get(i), x = v.x, y = v.y; await tween(.5, k => { v.x = x + (to.x - x) * k; v.y = y + (to.y - y) * k; }); },
  async volley(i, t, dice) { const a = units.get(i), b = units.get(t); await Promise.all(dice.map(async (ok, j) => { await wait(j * .07); const s = { x: a.x, y: a.y, r: 26, c: a.u.side ? '#ffc04a' : '#8feaff' }, ex = b.x + (ok ? 0 : 240 * (j % 2 ? 1 : -1)), ey = b.y + (ok ? 0 : 120); shots.add(s); await tween(.28, k => { s.x = a.x + (ex - a.x) * k; s.y = a.y + (ey - a.y) * k; }); shots.delete(s); })); },
  async melee(i, t) { const a = units.get(i), b = units.get(t), x = a.x, y = a.y; await tween(.4, k => { const q = Math.sin(k * Math.PI) * .22; a.x = x + (b.x - x) * q; a.y = y + (b.y - y) * q; }); a.x = x; a.y = y; },
  async wound(i, n, hp) { const v = units.get(i); v.hp = hp; float(v, `-${n}`, '#ff6478'); await wait(.35); },
  async gone(i) { const v = units.get(i); await tween(.5, k => { v.fade = 1 - k; }); units.delete(i); },
  async call(i, t, c) { const v = units.get(i); if (v) { float(v, t, c); await wait(.3); } },
  async acid(i) { float(units.get(i), 'ACID', '#8dff3a'); await wait(.3); }, async capture() { await wait(.4); },
};
const none = () => {};
return { play, wait, has: i => units.has(i), portrait: none, home: none, orbit: none, focus: async () => {}, release: async () => {},
  overlay: p => { plan = p; }, setObjectives: o => { obj = o; }, zones: (s, on) => { zone = [s, on]; }, clear() { units.clear(); plan = null; },
  add(u, name) { units.set(u.i, { u, name, x: u.x, y: u.y, hp: u.hp, fade: 1 }); },
  sync(list) { for (const u of list) { const v = units.get(u.i); if (!v) continue; if (u.hp <= 0) { units.delete(u.i); continue; } Object.assign(v, { u, x: u.x, y: u.y, hp: u.hp, done: u.done, state: u.shaken ? 'SHAKEN' : u.fatigued ? 'FATIGUED' : '' }); } },
  pick(e) { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left - box.x) / box.s, y = (e.clientY - r.top - box.y) / box.s, c = v => Math.round(Math.max(0, Math.min(B, v))); let unit = null; for (const [i, v] of units) if (Math.hypot(v.x - x, v.y - y) <= v.u.r) unit = i; return { unit, x: c(x), y: c(y), on: x > -150 && y > -150 && x < B + 150 && y < B + 150 }; },
  screen(p) { const r = cv.getBoundingClientRect(); return { x: r.left + box.x + p.x * box.s, y: r.top + box.y + p.y * box.s }; },
  destroy() { stop = true; cv.remove(); } };
}
