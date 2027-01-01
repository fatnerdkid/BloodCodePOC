// Play by message: a whole match as one short code. It holds the armies, a seed and every order so
// far; the Blood engine replays them, so both players always see the same dice.
const MatchCode = (() => {
const ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const fnv = s => { let h = 0xcbf29ce484222325n; for (const c of s) h = BigInt.asUintN(64, (h ^ BigInt(c.charCodeAt(0))) * 0x100000001b3n); return h; };
/** Keeps only the fields an order uses, so sender and reader derive the same dice seed. */
const tidy = c => { const at = c.op === 0 || c.op === 2 || c.op === 3, aim = c.op === 1 || c.op === 2 || c.op === 4; return { op: c.op, unit: c.op === 6 ? 0 : c.unit, x: at ? c.x : 0, y: at ? c.y : 0, target: c.op === 6 ? Math.min(c.target, 0) : aim ? c.target : -1, aura: c.target >= 0 && aim && c.op !== 4 ? c.aura : 0 }; };
const row = c => [c.op, c.unit, c.x, c.y, c.target, c.aura].join();
/** Dice seed for the order at the end of `log`: fixed by the match so far, so reloading never rerolls. */
const seedFor = (g, log) => fnv(g.seed + '|' + log.map(row).join('|'));
function encode(g) {
  // A Skirmish keeps the first format, GC1; bigger battles need wider fields, in GC2.
  // GC3 is either size under the newer rule that units may walk through friends.
  const U = g.size ? 4 : 3, C = g.size ? 13 : 12; let n = 1n; const put = (v, b) => { n = n << BigInt(b) | BigInt(v); };
  if (g.size || g.rules) put(g.size, 2); put(g.a, 1); put(g.b, 1); put(g.seed, 32);
  for (const c of g.log) {
    put(c.op, 3); if (c.op === 6) { put(c.target >= 0 ? 1 : 0, 1); continue; }
    put(c.unit, U); if (c.op === 0 || c.op === 2 || c.op === 3) { put(c.x, C); put(c.y, C); }
    if (c.op === 4) put(c.target, U);
    if (c.op === 1 || c.op === 2) { put(c.target >= 0 ? 1 : 0, 1); if (c.target >= 0) { put(c.target, U); put(c.aura, 1); } }
  }
  put(7, 3); put(fnv(n.toString()) & 0xfffn, 12);
  let s = ''; while (n) { s = ABC[Number(n % 62n)] + s; n /= 62n; } return (g.rules ? 'GC3' : g.size ? 'GC2' : 'GC1') + s;
}
/** Finds and reads a code anywhere in pasted text; null when there is none or it is damaged. */
function decode(text) {
  const t = /GC([123])([0-9A-Za-z]{8,2000})/.exec(text.replace(/\s+/g, '')); if (!t) return null;
  let n = 0n; for (const c of t[2]) n = n * 62n + BigInt(ABC.indexOf(c));
  if ((fnv((n >> 12n).toString()) & 0xfffn) !== (n & 0xfffn)) return null;
  const bits = (n >> 12n).toString(2); let i = 1; const get = b => { const v = parseInt(bits.slice(i, i + b), 2); i += b; return v; };
  const size = t[1] > '1' ? get(2) : 0, U = size ? 4 : 3, C = size ? 13 : 12; if (size > 2) return null;
  const g = { size, rules: t[1] === '3' ? 1 : 0, a: get(1), b: get(1), seed: get(32), log: [] };
  while (i < bits.length) {
    const c = { op: get(3), unit: 0, x: 0, y: 0, target: -1, aura: 0 }; if (c.op === 7) return g;
    if (c.op === 6) c.target = get(1) ? 0 : -1;
    else { c.unit = get(U); if (c.op === 0 || c.op === 2 || c.op === 3) { c.x = get(C); c.y = get(C); } if (c.op === 4) c.target = get(U); if ((c.op === 1 || c.op === 2) && get(1)) { c.target = get(U); c.aura = get(1); } }
    g.log.push(c);
  }
  return null;
}
return { encode, decode, seedFor, tidy };
})();
