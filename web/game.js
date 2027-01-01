// Board, input and dice feed. Every rule lives in core.wasm; this file only asks it questions.
(async () => {
const NAMES = ['Vanguard Captain', 'Tactical Brethren', 'Breacher Squad', 'Dread-Walker', 'Apex Broodlord', 'Slasher Brood', 'Spitter Brood', 'Carnivo-Beast'];
const SHORT = ['CPT', 'TAC', 'BRC', 'WLK', 'LRD', 'SLA', 'SPT', 'BST'];
const SIDE = ['#37c8dc', '#f0a530'], SIDE_NAME = ['Blue', 'Amber'];
const RULES = ['Tactical Aura: +1 to hit', 'Assault: pistols join the melee', 'Blast: hits multiply', 'Fearless: second chance on 4+', 'Big Hero Aura: morale on 3+', 'Impact: 3 automatic hits', 'Fatigued: hits only on 6s'];
const DICE = ['to hit', 'saves', 'morale', 'acid', 'Fearless', 'roll-off'];
const DEPLOY = 0, PLAY = 1, STRIKE = 2, OVER = 3;
const HOLD = 1, ADVANCE = 2, RUSH = 3, CHARGE = 4, RALLY = 5, OP_STRIKE = 6;

// ---- kernel bridge ----
const bytes = Uint8Array.from(atob(CORE_WASM), c => c.charCodeAt(0));
const k = (await WebAssembly.instantiate(bytes)).instance.exports;
k.__wasm_call_ctors?.();
const buf = n => { const p = k.blood_alloc(n * 4, 16) >>> 0; new Int32Array(k.memory.buffer, p, n).fill(0); return p; };
const i32 = (p, n) => new Int32Array(k.memory.buffer, p, n);
const M = buf(79), LOG = buf(1024), ODDS = buf(6), TMP = buf(19);
const seed = () => crypto.getRandomValues(new BigUint64Array(1))[0];
const profiles = NAMES.map((_, i) => { k.gc_profile(i, TMP);
  const [models, tough, quality, defense, radius, range, shots, , , , , advance, rush] = i32(TMP, 19); return { models, tough, quality, defense, radius, range, shots, advance, rush }; });
const terrain = Array.from({ length: 10 }, (_, i) => { k.gc_terrain(i, TMP, 14);
  const a = i32(TMP, 14); return { kind: a[0], pts: Array.from({ length: a[1] }, (_, j) => [a[2 + j * 2], a[3 + j * 2]]) }; });
function read() {
  const a = i32(M, 79), units = [];
  for (let i = 0; i < 8; i++) {
    const [kind, x, y, hp, placed, done, shaken, fatigued] = a.subarray(15 + i * 8, 23 + i * 8);
    const p = profiles[kind];
    units.push({ i, side: i >> 2, kind, x, y, hp, placed, done, shaken, fatigued, p, r: p.radius, models: Math.ceil(hp / p.tough) });
  }
  return { phase: a[0], round: a[1], active: a[2], winner: a[4], attacker: a[5], defender: a[6], obj: [...a.subarray(12, 15)], units };
}
const unpack = v => v < 0 ? null : { x: v >> 12, y: v & 4095 };
const reach = (u, op, x, y) => unpack(k.gc_reach(M, u, op, x, y));
const odds = (u, at, t, mode, aura) => { k.gc_odds(M, u, at.x, at.y, t, mode, aura ? 1 : 0, ODDS);
  const [sight, dice, hit, save, milli, auraOk] = i32(ODDS, 6); return { sight, dice, hit, save, wounds: milli / 1000, auraOk: !!auraOk }; };

// ---- state ----
let m, sel = -1, ghost = null, lock = null, foe = -1, aura = true, shown = [], started = false;
const $ = id => document.getElementById(id), cv = $('board'), g = cv.getContext('2d');
const name = u => NAMES[m.units[u].kind], who = s => SIDE_NAME[s];
const clear = () => { ghost = lock = null; foe = -1; aura = true; };
function pickNext() {
  clear();
  const free = m.units.filter(u => u.side === m.active && (m.phase === DEPLOY ? !u.placed : u.hp > 0 && !u.done));
  sel = m.phase === DEPLOY && free.length ? free[0].i : -1;
}
function send(op, unit, { x = 0, y = 0, target = -1, aura = 0 } = {}) {
  const code = k.gc_apply(M, op, unit, x, y, target, aura, seed(), LOG);
  if (code) { say(`That order is not allowed (code ${code}).`); return; }
  m = read(); report(); pickNext(); render();
}
function begin(a, b) {
  k.gc_start(M, a, b, seed(), LOG); m = read(); shown = []; started = true;
  $('feed').textContent = ''; $('menu').hidden = true; report(); pickNext(); render();
}

// ---- dice feed ----
function say(text, big, color) { const d = document.createElement('div'); d.className = 'ev' + (big ? ' big' : ''); d.textContent = text; if (color) d.style.color = color; $('feed').prepend(d); return d; }
function report() {
  const a = i32(LOG, 1024), n = a[0];
  for (let i = 1; i <= n;) {
    const [len, kind, u, x, y] = a.subarray(i, i + 5), faces = [...a.subarray(i + 5, i + len)]; i += len;
    if (kind === 1) {
      if (x === 5) { say(`Roll-off: ${who(0)} ${faces[0]}, ${who(1)} ${faces[1]}. ${who(m.active)} deploys first.`, true); continue; }
      const el = say(`${name(u)} ${DICE[x]}, needs ${Math.min(6, Math.max(2, y))}+`), row = document.createElement('div'); row.className = 'dice';
      faces.forEach((f, j) => { const d = document.createElement('span'), ok = f === 6 || (f !== 1 && f >= y); d.className = 'die rolling'; d.textContent = 1 + (f + j) % 6;
        setTimeout(() => { d.textContent = f; d.className = 'die ' + (f === 6 ? 'six' : ok ? 'good' : x === 0 ? '' : 'bad'); }, 300 + Math.min(j * 40, 700)); row.append(d); });
      el.append(row);
    }
    else if (kind === 3) say(`${name(u)} suffers ${x} wound${x > 1 ? 's' : ''}, ${y} left.`, false, '#ff8d9c');
    else if (kind === 4) say(`${name(u)} is destroyed.`, true, '#ff8d9c');
    else if (kind === 5) say(`${name(u)} is Shaken.`, true, '#f7d774');
    else if (kind === 6) say(`${name(u)} rallies.`);
    else if (kind === 7) say(`${name(u)} routs.`, true, '#ff8d9c');
    else if (kind === 8) say(`${who(y)} takes the ${['left', 'centre', 'right'][x]} marker.`, true, SIDE[y]);
    else if (kind === 9) say(`Round ${x}. ${who(y)} goes first.`, true);
    else if (kind === 10) say(x === 2 ? 'The match is a draw.' : `${who(x)} wins the match.`, true);
    else if (kind === 11) say(RULES[x]);
  }
}

// ---- panel ----
const btn = (label, fn, go) => { const b = document.createElement('button'); b.textContent = label; if (go) b.className = 'go'; b.onclick = fn; return b; };
const need = n => `${Math.min(6, Math.max(2, n))}+`;
const oddsText = o => `${o.dice} dice → ${need(o.hit)} hit → ${need(o.save)} save`;
function panel() {
  const p = $('panel'), row = document.createElement('div'); row.className = 'row'; p.textContent = '';
  const h = t => { const e = document.createElement('h2'); e.textContent = t; e.style.color = SIDE[m.phase === STRIKE ? m.units[m.defender].side : m.active]; p.append(e); };
  const t = s => { const e = document.createElement('p'); e.textContent = s; p.append(e); };
  const box = (title, o, extra = '') => { const e = document.createElement('div'), b = document.createElement('b'); e.className = 'odds'; b.textContent = `${title}: about ${o.wounds.toFixed(1)} wounds`; e.append(b, oddsText(o) + extra); p.append(e); };
  if (m.phase === OVER) {
    h(m.winner === 2 ? 'Draw' : `${who(m.winner)} wins`);
    t(`Markers held: ${who(0)} ${m.obj.filter(o => o === 0).length}, ${who(1)} ${m.obj.filter(o => o === 1).length}.`);
    row.append(btn('New match', () => { $('menu').hidden = false; }, true));
  } else if (m.phase === DEPLOY) {
    h(`${who(m.active)}: deploy`); t(`Place ${name(sel)} in your glowing zone. Pick another unit in the top bar if you prefer.`);
  } else if (m.phase === STRIKE) {
    const d = m.units[m.defender];
    h(`${who(d.side)}: strike back?`); t(`${name(m.defender)} survived the charge by ${name(m.attacker)}. Fighting back leaves it Fatigued this round.`);
    box('Strike back', odds(m.defender, d, m.attacker, 2));
    row.append(btn('Strike back', () => send(OP_STRIKE, m.defender, { target: m.attacker }), true), btn('Hold back', () => send(OP_STRIKE, m.defender)));
  } else if (sel < 0) {
    h(`${who(m.active)}'s turn`); t('Pick one of your ready units on the board or in the top bar.');
  } else {
    const u = m.units[sel], at = lock ?? u; h(name(sel));
    if (u.shaken) { t('Shaken: this unit must spend its activation rallying.'); row.append(btn('Rally', () => send(RALLY, sel), true)); }
    else if (foe >= 0) {
      const f = name(foe);
      let can = false;
      if (lock?.op !== RUSH && u.p.range) {
        let o = odds(sel, at, foe, 0);
        if (o.sight > 1) t(o.sight === 2 ? `No line of sight to ${f}.` : `${f} is out of range.`);
        else {
          can = true;
          if (o.auraOk) { const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.id = 'aura'; c.checked = aura; c.onchange = () => { aura = c.checked; render(); }; l.append(c, 'Use Tactical Aura (+1 to hit, once a round)'); p.append(l); }
          const use = o.auraOk && aura; o = odds(sel, at, foe, 0, use);
          box(`Shoot ${f}`, o, o.sight === 1 ? ' (cover)' : '');
          row.append(btn(lock ? 'Advance and shoot' : 'Hold and shoot', () => send(lock ? ADVANCE : HOLD, sel, { ...at, target: foe, aura: use ? 1 : 0 }), true));
        }
      }
      if (!lock) {
        if (unpack(k.gc_charge(M, sel, foe))) { can = true; box(`Charge ${f}`, odds(sel, u, foe, 1)); row.append(btn('Charge', () => send(CHARGE, sel, { target: foe }), true)); }
        else t('Cannot charge: too far or the path is blocked.');
      }
      if (!can && lock?.op === RUSH) t('A rushing unit cannot shoot.');
      row.append(btn('Back', () => { foe = -1; render(); }));
    } else if (lock) {
      const acid = k.gc_touches(M, sel, lock.x, lock.y, 3);
      t((lock.op === ADVANCE ? (u.p.range ? 'Advance: tap an enemy to shoot, or just move.' : 'Advance to this spot.') : 'Rush: no shooting after this move.') + (acid ? ' This path crosses acid.' : ''));
      row.append(btn(lock.op === ADVANCE ? 'Advance' : 'Rush', () => send(lock.op, sel, lock), true), btn('Back', () => { clear(); render(); }));
    } else {
      t(`Tap the board to move, or an enemy to shoot or charge. Inner ring: advance ${u.p.advance / 100}". Outer ring: rush or charge ${u.p.rush / 100}".`);
      row.append(btn('Hold, do nothing', () => send(HOLD, sel)));
    }
  }
  p.append(row);
}
function ribbon() {
  for (const s of [0, 1]) {
    const box = $('army' + s); box.textContent = '';
    for (const u of m.units.filter(u => u.side === s)) {
      const tags = u.hp <= 0 ? ['Destroyed'] : [m.phase === DEPLOY ? (u.placed ? 'Deployed' : 'Waiting') : u.done ? 'Activated' : 'Ready', u.shaken && 'Shaken', u.fatigued && 'Fatigued'].filter(Boolean);
      const b = btn(NAMES[u.kind], () => choose(u.i)), sm = document.createElement('small');
      b.className = `chip${u.i === sel ? ' sel' : ''}${u.hp <= 0 ? ' dead' : u.done ? ' off' : ''}`; b.style.setProperty('--c', SIDE[s]);
      sm.textContent = `${u.p.tough > 1 ? u.hp + '/' + u.p.tough + ' wounds' : u.models + '/' + u.p.models + ' models'} · ${tags.join(', ')}`; b.append(sm); box.append(b);
    }
  }
  const c = s => m.obj.filter(o => o === s).length;
  $('score').innerHTML = `Round ${m.round}/4<b><span style="color:${SIDE[0]}">${c(0)}</span> – <span style="color:${SIDE[1]}">${c(1)}</span></b>markers held`;
}
function choose(i) {
  const u = m.units[i];
  if (u.side !== m.active || u.hp <= 0) return;
  if (m.phase === DEPLOY ? !u.placed : m.phase === PLAY && !u.done) { clear(); sel = i; render(); }
}
function render() { ribbon(); panel(); }

// ---- input ----
const at = e => { const r = cv.getBoundingClientRect(), c = v => Math.max(0, Math.min(3600, Math.round(v))); return { x: c((e.clientX - r.left) / r.width * 3600), y: c((e.clientY - r.top) / r.height * 3600) }; };
const hit = p => m.units.find(u => u.placed && u.hp > 0 && Math.hypot(u.x - p.x, u.y - p.y) <= u.r);
function plan(p) {
  const u = m.units[sel], op = Math.hypot(u.x - p.x, u.y - p.y) <= u.p.advance ? ADVANCE : RUSH;
  return { ...reach(sel, op, p.x, p.y), op };
}
function deploySpot(p) { const u = m.units[sel], r = u.r, c = (v, a, b) => Math.max(a, Math.min(b, v)); return { x: c(p.x, r, 3600 - r), y: u.side ? c(p.y, r, 1200 - r) : c(p.y, 2400 + r, 3600 - r) }; }
cv.onpointermove = e => {
  if (!started || sel < 0 || e.pointerType === 'touch') return;
  const p = at(e);
  if (m.phase === DEPLOY) ghost = deploySpot(p);
  else if (m.phase === PLAY && !lock && foe < 0 && !m.units[sel].shaken) ghost = hit(p) ? null : plan(p);
};
cv.onpointerleave = () => { ghost = null; };
cv.onclick = e => {
  if (!started) return;
  const p = at(e), u = hit(p);
  if (m.phase === DEPLOY) { const s = deploySpot(p); if (k.gc_can_deploy(M, sel, s.x, s.y)) send(0, sel, s); return; }
  if (m.phase !== PLAY) return;
  if (u && u.side === m.active) return choose(u.i);
  if (sel < 0 || m.units[sel].shaken) return;
  if (u) foe = u.i; else { foe = -1; lock = plan(p); }
  ghost = null; render();
};

// ---- drawing ----
function disc(x, y, r, fill, line, w = 8) { g.beginPath(); g.arc(x, y, r, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = w; g.stroke(); } }
function token(u, x, y, alpha = 1) {
  const c = SIDE[u.side], n = u.p.tough > 1 ? u.p.tough : u.p.models;
  g.save(); g.globalAlpha = alpha * (u.done && m.phase === PLAY ? .55 : 1);
  const s = g.createRadialGradient(x - u.r / 3, y - u.r / 3, 10, x, y, u.r); s.addColorStop(0, '#5a6b82'); s.addColorStop(1, '#1a2433');
  disc(x, y, u.r - 5, s, c, 10);
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / n * Math.PI * 2, d = u.r * .74; disc(x + Math.cos(a) * d, y + Math.sin(a) * d, n > 6 ? 17 : 20, i < u.hp ? c : '#0B0F17', '#0B0F17', 4); }
  g.fillStyle = '#fff'; g.font = '700 76px "Segoe UI",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SHORT[u.kind], x, y + 4, u.r * 1.1);
  if (u.shaken) { g.font = '700 70px sans-serif'; g.fillStyle = '#f7d774'; g.fillText('SHAKEN', x, y - u.r - 45); }
  g.restore();
}
function draw() {
  requestAnimationFrame(draw);
  const box = $('wrap').getBoundingClientRect(), narrow = innerWidth <= 820, size = Math.floor(Math.min(box.width - 16, narrow ? 9999 : box.height - 16)), dpr = devicePixelRatio || 1;
  if (size > 0 && cv.width !== Math.round(size * dpr)) { cv.width = cv.height = Math.round(size * dpr); cv.style.width = cv.style.height = size + 'px'; }
  const s = cv.width / 3600; g.setTransform(s, 0, 0, s, 0, 0);
  g.fillStyle = '#0d131e'; g.fillRect(0, 0, 3600, 3600);
  g.strokeStyle = '#1a2535'; g.lineWidth = 4; for (let i = 300; i < 3600; i += 300) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 3600); g.moveTo(0, i); g.lineTo(3600, i); g.stroke(); }
  if (!started) return;
  const dep = m.phase === DEPLOY;
  [[2400, 0], [0, 1]].forEach(([y, i]) => { g.globalAlpha = dep && m.active === i ? .2 : .05; g.fillStyle = SIDE[i]; g.fillRect(0, y, 3600, 1200); }); g.globalAlpha = 1;
  const look = [['#4b586b', '#93a4bb'], ['#5b4a33', '#b9966a'], ['#2f3640', '#7f8b99'], ['#2f6b1f', '#8fe04f']];
  for (const t of terrain) { g.save(); g.shadowColor = '#000'; g.shadowBlur = 30 * s; g.shadowOffsetY = 12 * s; g.beginPath(); t.pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.globalAlpha = t.kind === 0 ? 1 : .75; g.fillStyle = look[t.kind][0]; g.fill(); g.restore(); g.strokeStyle = look[t.kind][1]; g.lineWidth = 8; g.stroke();
    const cx = t.pts.reduce((a, p) => a + p[0], 0) / t.pts.length, cy = t.pts.reduce((a, p) => a + p[1], 0) / t.pts.length;
    g.fillStyle = '#e8eef6'; g.font = '600 52px "Segoe UI",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(['Pillar', 'Barricade', 'Crater', 'Acid'][t.kind], cx, cy); }
  m.obj.forEach((o, i) => { const x = 700 + i * 1100, c = o < 0 ? '#e8eef6' : SIDE[o]; g.setLineDash([30, 24]); disc(x, 1800, 300, null, c, 6); g.setLineDash([]); disc(x, 1800, 46, c, '#0B0F17', 10); });
  const u = m.units[sel], from = lock ?? ghost ?? u;
  if (u && m.phase === PLAY && !u.shaken) {
    if (!lock) { disc(u.x, u.y, u.p.rush, '#f0a5300d', '#f0a530', 6); disc(u.x, u.y, u.p.advance, '#37c8dc14', '#37c8dc', 6); }
    if (u.p.range && from.op !== RUSH) for (const t of m.units) if (t.side !== u.side && t.hp > 0) {
      const o = odds(sel, from, t.i, 0); if (o.sight > 2) continue;
      g.strokeStyle = ['#3ddc84', '#f7d774', '#a8324480'][o.sight]; g.lineWidth = o.sight === 2 ? 6 : 10; g.setLineDash(o.sight === 1 ? [40, 28] : []); g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(t.x, t.y); g.stroke(); g.setLineDash([]);
    }
  }
  for (const t of m.units) if (t.placed && t.hp > 0) {
    const a = shown[t.i] ??= { x: t.x, y: t.y }; a.x += (t.x - a.x) * .2; a.y += (t.y - a.y) * .2;
    token(t, a.x, a.y); if (t.i === sel || t.i === foe) disc(a.x, a.y, t.r + 22, null, t.i === foe ? '#ff5d73' : '#fff', 10);
  }
  const spot = lock ?? ghost;
  if (u && spot) {
    if (m.phase === PLAY) { g.strokeStyle = spot.op === RUSH ? '#f0a530' : '#37c8dc'; g.lineWidth = 8; g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(spot.x, spot.y); g.stroke(); }
    token(u, spot.x, spot.y, lock ? .9 : .6);
    if (dep && !k.gc_can_deploy(M, sel, spot.x, spot.y)) disc(spot.x, spot.y, u.r, '#c92f4588', '#ff5d73');
  }
}

[['Iron Vanguard (Blue) against Xeno Swarm (Amber)', 0, 1], ['Xeno Swarm (Blue) against Iron Vanguard (Amber)', 1, 0], ['Iron Vanguard mirror match', 0, 0], ['Xeno Swarm mirror match', 1, 1]]
  .forEach(([t, a, b], i) => $('picks').append(btn(t, () => begin(a, b), i === 0)));
draw();
})();
