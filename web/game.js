// Input, panels, dice feed and match flow. Every rule lives in core.wasm; the 3D view is scene.js.
(async () => {
const NAMES = ['Vanguard Captain', 'Tactical Brethren', 'Breacher Squad', 'Dread-Walker', 'Apex Broodlord', 'Slasher Brood', 'Spitter Brood', 'Carnivo-Beast'];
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
const M = buf(147), LOG = buf(1024), ODDS = buf(6), TMP = buf(19);
const seed = () => crypto.getRandomValues(new BigUint64Array(1))[0];
const profiles = NAMES.map((_, i) => { k.gc_profile(i, TMP);
  const [models, tough, quality, defense, radius, range, shots, , , , , advance, rush] = i32(TMP, 19); return { models, tough, quality, defense, radius, range, shots, advance, rush }; });
// The three battle sizes, as the engine defines them: board side, marker spots and terrain.
const SIZES = ['Skirmish', 'Battle', 'War'].map((label, size) => {
  k.gc_board(size, TMP, 19); const [board, pieces, n, ...at] = i32(TMP, 19);
  const terrain = Array.from({ length: pieces }, (_, i) => { k.gc_terrain(size, i, TMP, 14);
    const a = i32(TMP, 14); return { kind: a[0], pts: Array.from({ length: a[1] }, (_, j) => [a[2 + j * 2], a[3 + j * 2]]) }; });
  return { label, size, per: 4 + size * 2, board, marks: Array.from({ length: n }, (_, i) => ({ x: at[i * 2], y: at[i * 2 + 1] })), terrain };
});
function read() {
  const a = i32(M, 147), { size, per, board, marks } = SIZES[a[17]], units = [];
  for (let i = 0; i < per * 2; i++) {
    const [kind, x, y, hp, placed, done, shaken, fatigued] = a.subarray(19 + i * 8, 27 + i * 8);
    const p = profiles[kind];
    units.push({ i, side: i < per ? 0 : 1, kind, x, y, hp, placed, done, shaken, fatigued, p, r: p.radius, models: Math.ceil(hp / p.tough) });
  }
  return { size, board, phase: a[0], round: a[1], active: a[2], winner: a[4], attacker: a[5], defender: a[6], obj: [...a.subarray(12, 12 + marks.length)], units };
}
const unpack = v => v < 0 ? null : { x: v >> 13, y: v & 8191 };
const reach = (u, op, x, y) => unpack(k.gc_reach(M, u, op, x, y));
const route = (u, op, x, y, t = -1) => { if (!k.gc_route(M, u, op, x, y, t, TMP, 14)) return null; const a = i32(TMP, 7); return Array.from({ length: a[0] }, (_, i) => ({ x: a[1 + i * 2], y: a[2 + i * 2] })); };
const odds = (u, at, t, mode, aura) => { k.gc_odds(M, u, at.x, at.y, t, mode, aura ? 1 : 0, ODDS);
  const [sight, dice, hit, save, milli, auraOk] = i32(ODDS, 6); return { sight, dice, hit, save, wounds: milli / 1000, auraOk: !!auraOk }; };

// ---- state ----
let m, sel = -1, ghost = null, lock = null, foe = -1, aura = true, started = false, busy = false;
const $ = id => document.getElementById(id);
await Promise.all([Minis.load(), document.fonts?.load('700 46px "Saira Condensed"').catch(() => {})]);
const stage = $('stage'); let view, is3d = false, field = SIZES[0];
function build(three) {
  view?.destroy(); is3d = three;
  if (three) try { view = createScene(stage, field, SIDE, () => useBoard(false)); } catch (e) { console.warn('3D unavailable', e); stage.textContent = ''; is3d = false; }
  if (!is3d) view = createFlat(stage, field, SIDE);
  $('mode').textContent = is3d ? '2D board' : '3D board'; $('reset').hidden = $('top').hidden = !is3d;
}
function useBoard(three) {
  build(three);
  if (!m) return;
  for (const u of m.units) if (u.placed && u.hp > 0) view.add(u, name(u.i));
  if (started) { view.home(); if (!busy) render(); else view.sync(m.units); }
}
// Repeated units are numbered.
const name = u => { const t = m.units[u], n = m.units.filter(o => o.i <= u && o.side === t.side && o.kind === t.kind).length; return NAMES[t.kind] + (n > 1 ? ' ' + n : ''); }, who = s => SIDE_NAME[s];
const clear = () => { ghost = lock = null; foe = -1; aura = true; };
// ---- play by message ----
// net: { a, b, seed, log, side } while playing by code, else null.
let net = null;
const actor = () => m.phase === STRIKE ? m.units[m.defender].side : m.active;
const waiting = () => !!net && m.phase !== OVER && actor() !== net.side;
// Every match by message is kept in this browser, under its seed:
// { code, side, sent, name, round, turn: 'you' | 'foe' | 'over', at }.
const KEY = 'grimdark-clash-matches', OLD = 'grimdark-clash-match'; let kept = {};
function games() {
  try {
    kept = JSON.parse(localStorage.getItem(KEY)) ?? kept;
    // Before the list there was room for one match only.
    const o = JSON.parse(localStorage.getItem(OLD)), g = o && MatchCode.decode(o.code);
    if (g) { kept[g.seed] ??= { ...o, at: Date.now() }; keep(); localStorage.removeItem(OLD); }
  } catch {}
  return kept;
}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch {} };
function save() {
  // A match you have not touched is not worth a row, unless the other side goes first.
  if (!net || (!net.log.length && !waiting())) return;
  games()[net.seed] = { code: MatchCode.encode(net), side: net.side, sent: net.sent, name: net.name, round: m.round, turn: m.phase === OVER ? 'over' : waiting() ? 'foe' : 'you', at: Date.now() }; keep();
}
/** Loads a code. The reader plays whichever side is due, unless `side` says who they are. */
async function load(text, side) {
  const g = MatchCode.decode(text), own = g && games()[g.seed];
  if (busy) return 'Wait for the move to finish.';
  if (!g) return 'That code is incomplete or not from this game. Copy the whole message and try again.';
  if (net && started && !document.body.classList.contains('title')) {
    if (g.seed !== net.seed) return own ? `That code is from ${own.name ? `your match with ${own.name}` : 'another of your matches'}. Open it from Matches.` : 'That code is from a different match. Load it from Matches.';
    if (g.log.length <= net.log.length) return 'That is an old code, or your own. Paste the newest one from your opponent.';
    side = net.side;
  } else if (own) {
    if (g.log.length < MatchCode.decode(own.code).log.length) return 'You already have a newer turn of that match. Open it from the list.';
    side = own.side;
  }
  // Replay on the kernel first, noting who gave each order.
  k.gc_start(M, g.size, g.rules, g.a, g.b, BigInt(g.seed), LOG); m = read(); const by = [];
  for (const [i, c] of g.log.entries()) {
    by.push(actor()); const u = c.op === OP_STRIKE ? m.defender : c.unit;
    if (k.gc_apply(M, c.op, u, c.x, c.y, c.target, c.aura, MatchCode.seedFor(g, g.log.slice(0, i + 1)), LOG)) { if (document.body.classList.contains('title')) { net = null; pose(); } else home(); return 'That code does not replay. Both players need the latest version of the game.'; }
    m = read();
  }
  const last = by.at(-1);
  net = { ...g, side: side ?? (m.phase === OVER ? 1 - last : actor()), sent: own && MatchCode.encode(g) === own.code ? own.sent : -1, name: own?.name };
  // Show the opponent's latest orders with full animation; everything older is set up at once.
  let from = by.length; while (from > 0 && by[from - 1] !== net.side) from--;
  k.gc_start(M, g.size, g.rules, g.a, g.b, BigInt(g.seed), LOG); m = read();
  const step = i => { const c = g.log[i], before = m, u = c.op === OP_STRIKE ? m.defender : c.unit; k.gc_apply(M, c.op, u, c.x, c.y, c.target, c.aura, MatchCode.seedFor(g, g.log.slice(0, i + 1)), LOG); m = read(); return context(c.op, u, c.target, before); };
  open(); busy = true; document.body.classList.add('busy');
  for (let i = 0; i < from; i++) step(i);
  for (const u of m.units) if (u.placed && u.hp > 0) view.add(u, name(u.i));
  sel = -1; clear(); ribbon(); view.sync(m.units); view.setObjectives(m.obj); view.overlay(null); view.zones(0, false);
  try { for (let i = from; i < g.log.length; i++) { const c = step(i); await show(c); ribbon(); view.sync(m.units); } } finally { busy = false; document.body.classList.remove('busy'); }
  save(); pickNext(); render(); return '';
}
/** Copies text. Call it straight from a tap: browsers only allow it then. */
async function copy(text) {
  const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; document.body.append(t); t.focus(); t.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch {} t.remove();
  try { await navigator.clipboard.writeText(text); ok = true; } catch {} return ok;
}
/** The clipboard's text, or null where the browser does not let the game read it. */
const paste = async () => { try { return await navigator.clipboard.readText(); } catch { return null; } };
const NO_READ = 'The game cannot read your clipboard here. Paste the code into the box instead.';
const shake = b => { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); };
function share(p) {
  const t = document.createElement('textarea'); t.readOnly = true; t.id = 'code'; t.value = MatchCode.encode(net); t.rows = 2; t.setAttribute('aria-label', 'Match code'); t.onclick = () => t.select(); p.append(t);
}
function paster(box, label) {
  const i = document.createElement('textarea'), e = document.createElement('p'); i.id = 'paste'; i.rows = 2; i.placeholder = 'Paste the code here'; i.setAttribute('aria-label', 'Code from your opponent'); i.autocapitalize = 'off'; i.spellcheck = false; e.className = 'err'; e.setAttribute('role', 'alert');
  const go = async () => { const text = i.value.trim() || await paste(); e.textContent = text == null ? NO_READ : await load(text); if (e.textContent) shake(b); }, b = btn(label, go); i.oninput = () => { if (MatchCode.decode(i.value)) go(); };
  box.append(i, b, e);
}
/** One button passes the turn: End turn copies the code, then Next turn reads the reply. */
function passTurn(p, row) {
  const sent = net.sent === net.log.length, foe = net.name || who(actor()), e = document.createElement('p'), more = document.createElement('details'), sum = document.createElement('summary'); e.className = 'err'; e.setAttribute('role', 'alert');
  const t = document.createElement('p'); t.textContent = sent ? `Code copied. Send it to ${foe}. When you have copied their reply, press Next turn.` : `Press End turn to copy your code, then send it to ${foe}.`;
  sum.textContent = 'Copy or paste by hand'; more.append(sum); share(more); paster(more, 'Load code');
  const b = sent ? btn('Next turn', async () => {
    const text = await paste(), why = text == null ? NO_READ : await load(text);
    if (why) { e.textContent = why; shake(b); if (text == null) more.open = true; }
  }, true) : btn('End turn', async () => {
    const at = net; if (await copy(MatchCode.encode(net))) { if (net === at) { net.sent = net.log.length; save(); render(); } }
    else { e.textContent = 'The game cannot copy here. Select the code below and copy it.'; shake(b); more.open = true; at.sent = at.log.length; save(); }
  }, true);
  b.id = 'pass'; row.append(b); p.append(t, row, e, more);
}

function pickNext() {
  clear();
  if (waiting()) { sel = -1; return; }
  const free = m.units.filter(u => u.side === m.active && (m.phase === DEPLOY ? !u.placed : u.hp > 0 && !u.done));
  sel = m.phase === DEPLOY && free.length ? free[0].i : -1;
}
async function send(op, unit, { x = 0, y = 0, target = -1, aura = 0 } = {}) {
  if (busy) return;
  const before = m, cmd = MatchCode.tidy({ op, unit, x, y, target, aura });
  const code = k.gc_apply(M, op, unit, x, y, target, aura, net ? MatchCode.seedFor(net, [...net.log, cmd]) : seed(), LOG);
  if (code) { say(`That order is not allowed (code ${code}).`); return; }
  if (net) net.log.push(cmd);
  busy = true; view.overlay(null); document.body.classList.add('busy'); stage.style.cursor = '';
  m = read(); save();
  try { await show(context(op, unit, target, before)); } finally { busy = false; document.body.classList.remove('busy'); pickNext(); render(); }
}
const context = (op, unit, target, before) => ({ op, unit, a: op === OP_STRIKE ? before.attacker : unit, t: op === OP_STRIKE ? before.defender : target });
async function show(ctx) {
  if (ctx.op === 0) view.add(m.units[ctx.unit], name(ctx.unit));
  if (ctx.t >= 0) await view.focus(ctx.a, ctx.t); await report(ctx); await view.release();
}
function begin(a, b, message) {
  const { size } = SIZES[+document.querySelector('[name=size]:checked').value];
  net = message ? { size, rules: 1, a, b, seed: crypto.getRandomValues(new Uint32Array(1))[0], log: [], side: 0 } : null;
  k.gc_start(M, size, 1, a, b, net ? BigInt(net.seed) : seed(), LOG); m = read(); open(); save(); report({}); pickNext(); render();
}
function home() { net = null; document.body.classList.add('title'); pose(); menu(); }
function open() {
  started = true; document.body.classList.toggle('big', m.size > 0); if (m.size !== field.size) { field = SIZES[m.size]; build(is3d); }
  view.clear(); view.orbit(false); view.home(); $('feed').textContent = ''; document.body.classList.remove('title');
}
// The title screen shows both armies drawn up for battle.
function pose() {
  k.gc_start(M, field.size, 1, 0, 1, 1n, LOG); m = read(); const { per, board } = field, off = (board - 3600) / 2; const X = [1450, 1000, 1950, 2500, 1750, 1150, 2350, 2950], Y = [2350, 2500, 2480, 2500, 1100, 1250, 1180, 950];
  view.clear(); m.units.filter(u => u.i % per < 4).forEach((u, i) => { u.x = X[i] + off; u.y = Y[i] + off; u.placed = 1; view.add(u, name(u.i)); }); view.zones(0, false); view.portrait(); view.orbit(true);
}

// ---- dice feed ----
function say(text, big, color) { const d = document.createElement('div'); d.className = 'ev' + (big ? ' big' : ''); d.textContent = text; if (color) d.style.color = color; $('feed').prepend(d); return d; }
async function report(c) {
  // Copied first: the log lives in wasm memory and playback takes a while.
  const a = [...i32(LOG, 1024)], n = a[0];
  // A unit can already be gone if the board was swapped mid-fight.
  const P = new Proxy({}, { get: (_, k) => async (...v) => { if (k === 'capture' || view.has(v[0])) await view.play[k](...v); } });
  let moved = false;
  for (let i = 1; i <= n;) {
    const [len, kind, u, x, y] = a.slice(i, i + 5), faces = a.slice(i + 5, i + len); i += len;
    const pass = f => f === 6 || (f !== 1 && f >= y);
    if (kind === 1) {
      if (x === 5) { say(`Roll-off: ${who(0)} ${faces[0]}, ${who(1)} ${faces[1]}. ${who(m.active)} deploys first.`, true); continue; }
      const el = say(`${name(u)} ${DICE[x]}, needs ${need(y)}`), row = document.createElement('div'); row.className = 'dice';
      faces.forEach((f, j) => { const d = document.createElement('span'); d.className = 'die rolling'; d.textContent = 1 + (f + j) % 6;
        setTimeout(() => { d.textContent = f; d.className = 'die ' + (f === 6 ? 'six' : pass(f) ? 'good' : x === 0 ? '' : 'bad'); }, 250 + Math.min(j * 30, 500)); row.append(d); });
      el.append(row);
      const ok = faces.map(pass);
      if (x === 0) await (c.op === HOLD || c.op === ADVANCE ? P.volley(u, c.t, ok) : P.melee(u, u === c.a ? c.t : c.a, ok));
      else if (x === 3) await P.acid(u);
      else await view.wait(x === 2 ? .6 : .25);
    }
    else if (kind === 2) { if (c.op === 0) await P.drop(u); else { await P.move(u, { x, y }, moved || c.op === OP_STRIKE); moved = true; } }
    else if (kind === 12) await P.move(u, { x, y });
    else if (kind === 3) { say(`${name(u)} suffers ${x} wound${x > 1 ? 's' : ''}, ${y} left.`, false, '#ff8d9c'); await P.wound(u, x, y); }
    else if (kind === 4) { say(`${name(u)} is destroyed.`, true, '#ff8d9c'); await P.gone(u); }
    else if (kind === 5) { say(`${name(u)} is Shaken.`, true, '#f7d774'); await P.call(u, 'SHAKEN', '#ffd95e'); }
    else if (kind === 6) { say(`${name(u)} rallies.`); await P.call(u, 'RALLIED', '#8dffb0'); }
    else if (kind === 7) { say(`${name(u)} routs.`, true, '#ff8d9c'); await P.call(u, 'ROUTED', '#ff6478'); await P.gone(u); }
    else if (kind === 8) { say(`${who(y)} takes the ${['left', 'centre', 'right', 'upper right', 'lower left'][x]} marker.`, true, SIDE[y]); view.setObjectives(m.obj); await P.capture(x, y); }
    else if (kind === 9) { say(`Round ${x}. ${who(y)} goes first.`, true); banner(`Round ${x}`, `${who(y)} goes first`); }
    else if (kind === 10) { const t = x === 2 ? 'The match is a draw' : `${who(x)} wins the match`; say(t + '.', true); banner(x === 2 ? 'Draw' : 'Victory', t); }
    else if (kind === 11) { say(RULES[x]); P.call(u, RULES[x].split(':')[0].toUpperCase(), '#9fe8ff'); }
  }
}
function banner(a, b) { const e = $('banner'); e.innerHTML = `<b>${a}</b><span>${b}</span>`; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }

// ---- panel ----
// The unit bar starts folded on phones, where the board needs the room.
const small = matchMedia('(max-width:900px),(max-height:560px)'), fold = on => { document.body.classList.toggle('folded', on); $('fold').textContent = on ? 'Show units' : 'Hide units'; $('fold').setAttribute('aria-expanded', !on); };
$('fold').onclick = () => fold(!document.body.classList.contains('folded')); small.onchange = () => fold(small.matches); fold(small.matches);
const btn = (label, fn, go) => { const b = document.createElement('button'); b.textContent = label; if (go) b.className = 'go'; b.onclick = fn; return b; };
const need = n => `${Math.min(6, Math.max(2, n))}+`;
const oddsText = o => `${o.dice} dice → ${need(o.hit)} hit → ${need(o.save)} save`;
function panel() {
  const p = $('panel'), row = document.createElement('div'); row.className = 'row'; p.textContent = '';
  const h = t => { const e = document.createElement('h2'); e.textContent = t; e.style.color = SIDE[m.phase === STRIKE ? m.units[m.defender].side : m.active]; p.append(e); };
  const t = s => { const e = document.createElement('p'); e.textContent = s; p.append(e); };
  const box = (title, o, extra = '') => { const e = document.createElement('div'), b = document.createElement('b'); e.className = 'odds'; b.textContent = `${title}: about ${o.wounds.toFixed(1)} wounds`; e.append(b, oddsText(o) + extra); p.append(e); };
  if (waiting()) {
    h(net.sent === net.log.length ? `Waiting for ${net.name || who(actor())}` : 'Your turn is done'); passTurn(p, row); return;
  }
  if (m.phase === OVER) {
    h(m.winner === 2 ? 'Draw' : `${who(m.winner)} wins`);
    t(`Markers held: ${who(0)} ${m.obj.filter(o => o === 0).length}, ${who(1)} ${m.obj.filter(o => o === 1).length}.`);
    row.append(btn('New match', home, true));
    if (net) { const b = btn('Copy last code', async () => { b.textContent = await copy(MatchCode.encode(net)) ? 'Copied' : 'Select the code to copy'; }); t('Send this last code so your opponent sees the ending.'); share(p); row.append(b); }
  } else if (m.phase === DEPLOY) {
    h(`${who(m.active)}: deploy`); t(`Place ${name(sel)} in your glowing zone. Or pick another unit from the unit bar.`);
  } else if (m.phase === STRIKE) {
    const d = m.units[m.defender];
    h(`${who(d.side)}: strike back?`); t(`${name(m.defender)} survived the charge by ${name(m.attacker)}. Fighting back leaves it Fatigued this round.`);
    box('Strike back', odds(m.defender, d, m.attacker, 2));
    row.append(btn('Strike back', () => send(OP_STRIKE, m.defender, { target: m.attacker }), true), btn('Hold back', () => send(OP_STRIKE, m.defender)));
  } else if (sel < 0) {
    h(`${who(m.active)}'s turn`); t('Pick one of your ready units on the board or in the unit bar.');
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
        if (route(sel, CHARGE, 0, 0, foe)) { can = true; box(`Charge ${f}`, odds(sel, u, foe, 1)); row.append(btn('Charge', () => send(CHARGE, sel, { target: foe }), true)); }
        else t('Cannot charge: too far or the path is blocked.');
      }
      if (!can && lock?.op === RUSH) t('A rushing unit cannot shoot.');
      row.append(btn('Back', () => { foe = -1; render(); }));
    } else if (lock) {
      const acid = k.gc_acid(M, sel, lock.op, lock.x, lock.y, -1);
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
      const b = btn(name(u.i), () => choose(u.i)), sm = document.createElement('small'), bar = document.createElement('i'), max = u.p.tough * u.p.models;
      b.dataset.i = u.i; b.className = `chip${u.i === sel ? ' sel' : ''}${u.hp <= 0 ? ' dead' : u.done ? ' off' : ''}${u.shaken ? ' shk' : ''}`; b.style.setProperty('--c', SIDE[s]);
      b.title = `Quality ${u.p.quality}+, Defense ${u.p.defense}+`; bar.innerHTML = Array.from({ length: max }, (_, j) => `<u class="${j < u.hp ? 'on' : ''}"></u>`).join('');
      sm.textContent = `${u.hp}/${max} ${u.p.tough > 1 ? 'wounds' : 'models'} · ${tags.join(', ')}`; b.append(bar, sm); box.append(b);
    }
  }
  const c = s => m.obj.filter(o => o === s).length;
  $('score').innerHTML = `Round ${m.round} of 4<b><span style="color:${SIDE[0]}">${c(0)}</span> – <span style="color:${SIDE[1]}">${c(1)}</span></b><small>markers held</small>`;
}
function choose(i) {
  const u = m.units[i];
  if (busy || waiting() || u.side !== m.active || u.hp <= 0) return;
  if (m.phase === DEPLOY ? !u.placed : m.phase === PLAY && !u.done) { clear(); sel = i; if (small.matches) fold(true); render(); }
}
function render() {
  $('list').hidden = !net;
  ribbon(); panel(); view.setObjectives(m.obj); view.sync(m.units); view.zones(m.active, m.phase === DEPLOY); overlay();
}
function overlay() {
  if (sel < 0 || m.phase > PLAY) return view.overlay(null);
  const u = m.units[sel], spot = lock ?? ghost, play = m.phase === PLAY && !u.shaken, from = spot ?? u;
  const rays = play && u.p.range && spot?.op !== RUSH ? m.units.filter(t => t.side !== u.side && t.hp > 0).map(t => ({ t, sight: odds(sel, from, t.i, 0).sight })).filter(r => r.sight < 3) : [];
  const path = !play ? null : spot ? route(sel, spot.op, spot.x, spot.y) : foe >= 0 ? route(sel, CHARGE, 0, 0, foe) : null;
  view.overlay({ unit: u, path, rings: play && !lock, rays, foe: foe >= 0 ? m.units[foe] : null, spot: spot && { ...spot, rush: spot.op === RUSH, ok: play || !!k.gc_can_deploy(M, sel, spot.x, spot.y) } });
}

// ---- input ----
function plan(p) {
  const u = m.units[sel], off = q => Math.hypot(q.x - p.x, q.y - p.y), a = { ...reach(sel, ADVANCE, p.x, p.y), op: ADVANCE };
  if (off(a) < 30) return a;
  // A Rush only when it really gets closer; otherwise the unit keeps its chance to shoot.
  const r = { ...reach(sel, RUSH, p.x, p.y), op: RUSH }; return off(r) < off(a) - 30 ? r : a;
}
function deploySpot(p) { const u = m.units[sel], r = u.r, B = m.board, c = (v, a, b) => Math.max(a, Math.min(b, v)); return { x: c(p.x, r, B - r), y: u.side ? c(p.y, r, B / 3 - r) : c(p.y, B * 2 / 3 + r, B - r) }; }
let down = null, queued = null;
stage.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId }; });
stage.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && !e.buttons) queued = e; });
stage.addEventListener('pointerleave', () => { queued = null; if (ghost) { ghost = null; if (!busy && started) overlay(); } });
// One hover update a frame is enough.
(function hover() {
  requestAnimationFrame(hover); const e = queued; queued = null;
  if (!e || !started || busy || waiting() || document.body.classList.contains('title')) return;
  const p = view.pick(e), t = p.unit == null ? null : m.units[p.unit];
  stage.style.cursor = t ? 'pointer' : 'crosshair';
  if (sel < 0) return;
  const was = JSON.stringify(ghost);
  if (m.phase === DEPLOY) ghost = p.on ? deploySpot(p) : null;
  else if (m.phase === PLAY && !lock && foe < 0 && !m.units[sel].shaken) ghost = t || !p.on ? null : plan(p);
  if (was !== JSON.stringify(ghost)) overlay();
})();
stage.addEventListener('pointerup', e => {
  // A drag turns the camera; only a clean tap gives an order.
  if (!down || e.pointerId !== down.id || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7 || e.button > 0) return;
  if (!started || busy || waiting() || document.body.classList.contains('title')) return;
  const p = view.pick(e), u = p.unit == null ? null : m.units[p.unit];
  if (m.phase === DEPLOY) { const s = deploySpot(p); if (sel >= 0 && p.on && k.gc_can_deploy(M, sel, s.x, s.y)) send(0, sel, s); return; }
  if (m.phase !== PLAY) return;
  if (u && u.side === m.active) return choose(u.i);
  if (sel < 0 || m.units[sel].shaken) return;
  if (u) foe = u.i; else if (p.on) { foe = -1; lock = plan(p); } else return;
  ghost = null; render();
});
$('reset').onclick = () => view.home(); $('top').onclick = () => view.home(.06);

[['Iron Vanguard against Xeno Swarm', 0, 1], ['Xeno Swarm against Iron Vanguard', 1, 0], ['Vanguard civil war', 0, 0], ['Swarm against swarm', 1, 1]]
  .forEach(([t, a, b], i) => $('picks').append(btn(t, () => begin(a, b), i === 0)));
for (const s of SIZES) { const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span'); i.type = 'radio'; i.name = 'size'; i.value = s.size; i.checked = !s.size; t.innerHTML = `<b>${s.label}</b>${s.per} units each, ${s.board / 100}" board, ${s.marks.length} markers`; l.append(i, t); $('sizes').append(l); }
/** The saved matches, those waiting for you first. Returns how many there are. */
function list() {
  const box = $('games'), all = Object.entries(games()).map(([id, s]) => ({ id, s, g: MatchCode.decode(s.code) })).filter(r => r.g); box.textContent = '';
  all.sort((a, b) => (b.s.turn === 'you') - (a.s.turn === 'you') || b.s.at - a.s.at);
  for (const { id, s, g } of all) {
    const row = document.createElement('div'), nm = document.createElement('input'), info = document.createElement('p'), err = document.createElement('p'), you = s.side ? g.b : g.a, foe = s.side ? g.a : g.b, A = ['Vanguard', 'Swarm'];
    row.className = 'game'; nm.value = s.name ?? ''; nm.placeholder = "Friend's name"; nm.maxLength = 24; nm.setAttribute('aria-label', 'Who this match is with'); nm.onchange = () => { const t = games()[id]; if (t) { t.name = nm.value.trim(); keep(); } };
    const when = new Date(s.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), turn = { you: 'Your turn', foe: s.sent === g.log.length ? 'Waiting for their code' : 'Your code is ready to send', over: 'Finished' }[s.turn];
    info.textContent = [turn, s.round && `round ${s.round}`, SIZES[g.size].label, `your ${A[you]} against ${A[foe]}`, when].filter(Boolean).join(' · '); err.className = 'err'; err.setAttribute('role', 'alert');
    const open = btn('Open', async () => { err.textContent = await load(s.code); }, s.turn === 'you'), del = btn('Delete', () => {
      if (del.textContent === 'Delete') { del.textContent = 'Delete for good?'; setTimeout(() => { del.textContent = 'Delete'; }, 4000); return; }
      delete games()[id]; keep(); menu();
    });
    row.append(nm, open, del, info, err); box.append(row);
  }
  $('gh').hidden = !all.length; return all.length;
}
function menu() {
  const r = $('msg'), any = list(); r.textContent = '';
  [['Vanguard against Swarm', 0, 1], ['Swarm against Vanguard', 1, 0], ['Vanguard against Vanguard', 0, 0], ['Swarm against Swarm', 1, 1]].forEach(([t, a, b], i) => r.append(btn(t, () => begin(a, b, true), !any && i === 0))); paster(r, 'Load code');
}
menu();
$('list').onclick = () => { if (!busy) home(); };
$('mode').onclick = () => { if (!busy) useBoard(!is3d); };
useBoard(!location.hash.includes('flat')); pose(); $('load').remove();
// Read-only hooks for the browser test.
window.clash = { state: () => m, busy: () => busy, screen: p => view.screen(p), is3d: () => is3d };
})().catch(e => { document.getElementById('load').textContent = 'The 3D table could not start. This game needs a browser with WebGL 2. ' + e.message; });
