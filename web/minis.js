// The miniatures. Vanguard models are built here from simple shapes; Swarm models are CC0
// dinosaurs (see CREDITS.md) repainted and grown into something nastier. Every mini faces +z.
const Minis = (() => {
const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z);
const PAINT = [
  { armor: 0x2a5390, dark: 0x16263d, trim: 0xd0a24a, lens: 0x59f0ff, cloth: 0x8f1d22, hide: 0x17606b, plate: 0xd9d2b4, flesh: 0x0c2f3b, glow: 0x45ffe0 },
  { armor: 0x8e2a20, dark: 0x2a1614, trim: 0xd9b25c, lens: 0xffc04a, cloth: 0x2b2f3a, hide: 0x64204b, plate: 0xe3cfa6, flesh: 0x4a1a46, glow: 0xff9a3c },
];
const METAL = 0x8d98a6, GUN = 0x2a2e35;

// One part: geometry, colour, position, rotation, scale. Shading is baked into vertex colours so
// that tops are bright and undersides dark, the way a painted miniature is highlighted.
function part(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone());
  g.deleteAttribute('uv');
  g.applyMatrix4(new T.Matrix4().compose(V(...p), new T.Quaternion().setFromEuler(new T.Euler(...r)), V(...s)));
  const c = new T.Color(color), n = g.attributes.normal, a = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) { const k = .5 + .62 * (n.getY(i) * .5 + .5) ** 1.3; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new T.BufferAttribute(a, 3));
  return g;
}
const box = (w, h, d, r = .05) => new T.RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const cyl = (a, b, h, n = 12) => new T.CylinderGeometry(a, b, h, n);
const ball = (r, n = 14) => new T.SphereGeometry(r, n, n * .7 | 0);
const dome = r => new T.SphereGeometry(r, 16, 8, 0, 7, 0, 1.75);
const ring = (r, t, arc = 7) => new T.TorusGeometry(r, t, 6, 20, Math.min(arc, Math.PI * 2));
const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .45, envMapIntensity: .9 });
const glows = {};
const glow = c => glows[c] ??= new T.MeshStandardMaterial({ color: 0, emissive: c, emissiveIntensity: 2.6 });
function mesh(parts, mat = paint) { const m = new T.Mesh(T.mergeGeometries(parts), mat); m.castShadow = true; m.receiveShadow = true; return m; }
function group(...kids) { const g = new T.Group(); g.add(...kids); return g; }
// Blades and spikes: a cone bent along its length.
function horn(len, r, bend, n = 6) {
  const g = new T.ConeGeometry(r, len, n, 7); g.translate(0, len / 2, 0); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) / len; p.setZ(i, p.getZ(i) + bend * t * t); }
  g.computeVertexNormals(); return g;
}

function legs(c, k = 1) {
  const one = x => { const g = group(mesh([
    part(box(.3, .5, .38), c.dark, [0, -.2, 0]), part(box(.38, .3, .42), c.armor, [0, -.14, .04]),
    part(ball(.15), c.trim, [0, -.42, .17], [0, 0, 0], [1, 1, .6]),
    part(cyl(.17, .26, .5, 8), c.armor, [0, -.66, .01], [0, .39, 0]), part(box(.4, .07, .44), c.trim, [0, -.86, .02]),
    part(box(.36, .17, .6), c.armor, [0, -.95, .08])])); g.position.set(x * k, 1.03, 0); return g; };
  return [one(-.25), one(.25)];
}
function helmet(c, y, crest) {
  const ps = [part(ball(.25), c.armor, [0, y, .04], [0, 0, 0], [.95, 1.1, 1.05]), part(box(.2, .2, .2), c.dark, [0, y - .1, .25]), part(box(.24, .06, .1), METAL, [0, y - .16, .32]),
    part(cyl(.05, .05, .1, 8), METAL, [-.14, y - .12, .26], [1.57, 0, 0]), part(cyl(.05, .05, .1, 8), METAL, [.14, y - .12, .26], [1.57, 0, 0]), part(box(.07, .1, .4), c.trim, [0, y + .25, .02])];
  if (crest) { ps.push(part(ring(.42, .035), c.trim, [0, y + .12, -.18])); for (let i = 0; i < 9; i++) { const a = i / 8 * Math.PI; ps.push(part(horn(.22, .035, 0, 4), c.trim, [Math.cos(a) * .42, y + .12 + Math.sin(a) * .42, -.18], [0, 0, a - 1.57])); } }
  return [mesh(ps), mesh([part(box(.11, .05, .04), 0, [-.09, y + .02, .285], [0, -.3, -.15]), part(box(.11, .05, .04), 0, [.09, y + .02, .285], [0, .3, .15])], glow(c.lens))];
}
function trunk(c) {
  const ps = [part(box(.62, .3, .42), c.dark, [0, 1.06, 0]), part(box(.66, .1, .46), c.trim, [0, 1.16, 0]), part(cyl(.3, .27, .3, 10), c.dark, [0, 1.3, 0]),
    part(box(.98, .62, .64, .16), c.armor, [0, 1.62, .02]), part(box(.5, .12, .08), c.armor, [0, 1.36, .28]),
    part(ball(.09), c.trim, [0, 1.68, .35], [0, 0, 0], [1, 1.2, .5]), part(box(.3, .09, .05), c.trim, [-.21, 1.72, .345], [0, 0, .25]), part(box(.3, .09, .05), c.trim, [.21, 1.72, .345], [0, 0, -.25]),
    part(box(.24, .07, .05), c.trim, [-.17, 1.63, .35], [0, 0, .4]), part(box(.24, .07, .05), c.trim, [.17, 1.63, .35], [0, 0, -.4]),
    part(box(.74, .66, .34, .08), c.dark, [0, 1.68, -.44]), part(box(.2, .5, .1), METAL, [0, 1.68, -.62]), part(cyl(.26, .3, .14, 10), c.dark, [0, 1.92, .0])];
  for (const s of [-1, 1]) ps.push(part(cyl(.15, .17, .34, 10), c.armor, [s * .36, 2.04, -.46], [-.35, 0, s * -.25]), part(cyl(.1, .1, .06, 10), GUN, [s * .4, 2.2, -.52], [-.35, 0, s * -.25]),
    part(dome(.37), c.armor, [s * .7, 1.74, 0], [0, 0, s * -.45], [1, 1.05, 1.1]), part(ring(.37, .045), c.trim, [s * .735, 1.67, 0], [1.57, s * .45, 0], [1, 1.1, 1]));
  return ps;
}
function arm(c, s, elbow, hand) {
  const seg = (a, b, r1, r2, col) => { const d = V(...b).sub(V(...a)), q = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()), e = new T.Euler().setFromQuaternion(q), m = V(...a).add(V(...b)).multiplyScalar(.5); return part(cyl(r2, r1, d.length(), 9), col, m.toArray(), [e.x, e.y, e.z]); };
  return [seg([s * .68, 1.62, 0], elbow, .13, .13, c.dark), part(ball(.15), c.armor, elbow), seg(elbow, hand, .15, .18, c.armor), part(box(.19, .19, .22), c.dark, hand)];
}
function rifle(c, x, y, z, k = 1) {
  return [part(box(.15 * k, .26 * k, .85 * k), GUN, [x, y, z]), part(box(.17 * k, .09 * k, .6 * k), c.armor, [x, y + .1 * k, z + .05]), part(box(.11 * k, .3 * k, .17 * k), METAL, [x, y - .24 * k, z + .08]),
    part(cyl(.055 * k, .055 * k, .42 * k, 8), METAL, [x, y + .02, z + .58 * k], [1.57, 0, 0]), part(cyl(.085 * k, .085 * k, .14 * k, 8), GUN, [x, y + .02, z + .78 * k], [1.57, 0, 0]), part(cyl(.04, .04, .24, 8), METAL, [x, y + .2 * k, z - .05], [1.57, 0, 0])];
}
function marine(kind, c) {
  const body = new T.Group(); let muzzle = V(.12, 1.42, 1.3);
  if (kind === 1) body.add(mesh([...trunk(c), ...rifle(c, .12, 1.4, .58, 1.12), ...arm(c, -1, [-.66, 1.3, .32], [-.02, 1.34, .78]), ...arm(c, 1, [.74, 1.28, .1], [.2, 1.3, .36])]), ...helmet(c, 2.15));
  if (kind === 2) {
    muzzle = V(-.55, 1.45, 1.05);
    const teeth = []; for (let i = 0; i < 9; i++) for (const s of [-1, 1]) teeth.push(part(new T.ConeGeometry(.045, .1, 4), METAL, [.66 + s * .13, 1.5 + i * .11, .62 + i * .055], [0, 0, -s * 1.57]));
    body.add(mesh([...trunk(c), ...arm(c, -1, [-.78, 1.32, .18], [-.55, 1.42, .55]), ...rifle(c, -.55, 1.45, .7, .6), ...arm(c, 1, [.82, 1.3, .12], [.66, 1.3, .5]),
      part(box(.2, .28, .24), c.trim, [.66, 1.3, .52]), part(box(.2, 1.1, .1), GUN, [.66, 1.95, .84], [.46, 0, 0]), part(box(.14, .9, .13), c.armor, [.66, 1.88, .8], [.46, 0, 0]), ...teeth]), ...helmet(c, 2.15));
  }
  if (kind === 0) {
    muzzle = V(-.55, 1.45, 1.35);
    body.add(mesh([...trunk(c), ...arm(c, -1, [-.78, 1.32, .18], [-.55, 1.42, .55]), ...rifle(c, -.55, 1.45, .8, .9), ...arm(c, 1, [.95, 1.4, .1], [.95, 1.75, .45]),
      part(box(.34, .07, .12), c.trim, [.95, 1.92, .47], [.2, 0, 0]), part(cyl(.05, .05, .3, 8), GUN, [.95, 1.77, .45], [.2, 0, 0]), ...[-.2, 0, .2].map(x => part(box(.1, .5, .04), 0xd8cba6, [x, .82, .25 - Math.abs(x) * .2], [.08, 0, 0]))]),
      mesh([part(box(.13, 1.35, .045, .02), 0, [.95, 2.62, .6], [.2, 0, 0])], glow(c.lens)), ...helmet(c, 2.15, true));
    const g = new T.PlaneGeometry(1.25, 1.75, 10, 8), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = .5 - p.getY(i) / 1.75; p.setX(i, p.getX(i) * (.75 + t * .5)); p.setZ(i, -t * t * .55 + Math.sin(p.getX(i) * 11) * .07 * t); }
    g.computeVertexNormals();
    const cape = new T.Mesh(g, new T.MeshStandardMaterial({ color: c.cloth, roughness: .85, side: T.DoubleSide })); cape.position.set(0, 1.08, -.66); cape.castShadow = true; body.add(cape);
  }
  const [l, r] = legs(c); return { root: group(body, l, r), body, l, r, muzzle, height: 2.5 };
}
function walker(c) {
  const ps = [part(box(1.5, 1.25, 1.15, .14), c.armor, [0, 2.15, 0]), part(box(1.1, .95, .3, .1), c.dark, [0, 2.1, .6]), part(box(.72, .8, .2, .08), c.trim, [0, 2.1, .72]), part(box(.56, .64, .2, .06), c.dark, [0, 2.1, .78]),
    part(box(1.25, .22, .9), c.dark, [0, 1.45, 0]), part(box(1.15, .2, .7, .06), c.trim, [0, 2.84, .05]), part(ball(.2), c.trim, [0, 2.62, .66], [0, 0, 0], [1, 1.1, .7])];
  for (const s of [-1, 1]) ps.push(part(box(.5, .95, 1.2, .18), c.armor, [s * 1.05, 2.45, 0]), part(box(.54, .1, 1.25), c.trim, [s * 1.05, 2.02, 0]), part(cyl(.14, .16, .9, 10), METAL, [s * .45, 2.95, -.62], [-.2, 0, 0]), part(cyl(.18, .18, .16, 10), GUN, [s * .45, 3.38, -.71], [-.2, 0, 0]),
    ...[0, 1, 2].map(i => part(ball(.05, 6), METAL, [s * .62, 1.72 + i * .38, .59])));
  // Left: plasma cannon. Right: crushing fist.
  ps.push(part(box(.5, .6, 1.1, .1), GUN, [-1.15, 1.75, .35]), part(cyl(.26, .26, .5, 12), c.armor, [-1.15, 1.75, .95], [1.57, 0, 0]), part(cyl(.14, .2, .9, 12), METAL, [-1.15, 1.75, 1.45], [1.57, 0, 0]), part(cyl(.24, .24, .16, 12), GUN, [-1.15, 1.75, 1.9], [1.57, 0, 0]),
    part(box(.5, .62, .8, .1), c.dark, [1.15, 1.7, .4]), part(box(.62, .68, .5, .1), c.armor, [1.15, 1.62, .9]));
  for (const [x, y, t] of [[-.2, .2, .35], [.2, .2, .35], [0, -.26, -.45]]) ps.push(part(horn(.62, .13, 0, 5), METAL, [1.15 + x, 1.62 + y, 1.12], [1.57 + t * .5, 0, -x]));
  const body = group(mesh(ps), mesh([part(box(.4, .07, .06), 0, [0, 2.26, .89]), ...[0, 1, 2].map(i => part(ring(.27, .045), 0, [-1.15, 1.75, .8 + i * .16]))], glow(c.lens)));
  const leg = s => { const g = group(mesh([part(box(.5, .55, .6, .1), c.dark, [0, -.2, 0]), part(box(.6, .7, .7, .12), c.armor, [0, -.72, .04]), part(box(.62, .1, .74), c.trim, [0, -.42, .04]), part(cyl(.07, .07, .7, 8), METAL, [0, -.55, -.4]), part(box(.78, .24, 1.05, .07), c.armor, [0, -1.2, .1]), ...[-.24, 0, .24].map(x => part(box(.18, .18, .25), METAL, [x, -1.23, .68]))])); g.position.set(s * .52, 1.34, 0); return g; };
  const l = leg(-1), r = leg(1); return { root: group(body, l, r), body, l, r, muzzle: V(-1.15, 1.75, 2.05), height: 3.4 };
}

const GLB = {};
async function load() {
  const L = new T.GLTFLoader(); L.setMeshoptDecoder(T.MeshoptDecoder);
  await Promise.all(Object.entries(MODELS).map(async ([n, b]) => { GLB[n] = await L.parseAsync(Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer, ''); }));
}
const SKINS = {};
function beast(kind, side) {
  const c = PAINT[side], file = kind === 4 ? 'trex' : kind === 7 ? 'triceratops' : 'raptor', src = GLB[file];
  const skin = SKINS[kind + '/' + side] ??= (() => {
    const mk = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: .36, metalness: .15, flatShading: true, ...o });
    const hide = mk(kind === 6 ? c.flesh : c.hide), plate = mk(kind === 6 ? c.hide : c.plate), eye = mk(0x000000, { emissive: c.glow, emissiveIntensity: 2 });
    return { LightBrown: plate, Brown: hide, Black: eye, LightYellow: plate, LightGreen: plate, Green: hide, Red: mk(0xb0303a), Purple: hide };
  })();
  const model = T.cloneSkinned(src.scene), mixer = new T.AnimationMixer(model), act = {};
  for (const a of src.animations) act[a.name.split('_').pop().toLowerCase()] = mixer.clipAction(a);
  model.traverse(o => { if (o.isMesh) { o.material = skin[o.material.name] ?? o.material; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  act.idle.play(); mixer.update(.01); model.updateMatrixWorld(true);
  const bone = n => model.getObjectByName(n) ?? model.getObjectByName(n.replace('.', ''));
  const at = n => bone(n).getWorldPosition(V());
  // Spines, scythes and guns are placed in the idle pose, then handed to a bone to follow it.
  const len = { raptor: 13.5, trex: 31, triceratops: 22 }[file], u = len / 13.5;
  const grow = (n, parts, mat) => { const m = mesh(parts, mat); model.parent?.updateMatrixWorld(true); const b = bone(n); m.applyMatrix4(b.matrixWorld.clone().invert()); b.add(m); };
  const sh = at('Shoulders'), to = at('Torso'), hi = at('Hips'), he = at('Head');
  const spines = (n, p, k) => grow(n, [-1, 0, 1].map(i => part(horn(1.9 * u * k, .26 * u, -.7 * u), c.plate, [0, p.y + .35 * u, p.z + i * .8 * u], [-.35, 0, 0])));
  if (kind === 5 || kind === 4) {
    const k = kind === 4 ? 1.25 : 1.1;
    grow('Shoulders', [-1, 1].flatMap(s => [part(horn(2.6 * u * k, .3 * u, .5 * u), c.hide, [s * .5 * u, sh.y + .2 * u, sh.z], [-.2, 0, s * -.95]),
      part(horn(4.2 * u * k, .36 * u, -1.1 * u, 4), c.plate, [s * 2.35 * u * k, sh.y + 1.6 * u * k, sh.z - .3 * u], [1.95, s * .12, 0], [.45, 1, 1])]));
  }
  spines('Torso', to, kind === 4 ? 1.3 : .8); spines('Hips', hi, .7);
  if (kind === 4) grow('Head', [-1, 1].flatMap(s => [0, 1].map(i => part(horn((3 - i) * u, .3 * u, -1.3 * u), c.plate, [s * (.35 + i * .35) * u, he.y + .4 * u, he.z - (.1 + i * .3) * u], [-.9, 0, s * -(.3 + i * .35)]))));
  if (kind === 4 || kind === 6) {
    const k = kind === 4 ? .9 : 1.15, y = to.y + 1.15 * u * k, z = to.z + .6 * u;
    grow('Torso', [part(ball(.95 * u * k), c.hide, [0, y, z - 1.1 * u], [0, 0, 0], [.8, .8, 1.35]), part(cyl(.34 * u * k, .6 * u * k, 2.8 * u * k, 8), c.plate, [0, y + .1 * u, z + .9 * u], [1.5, 0, 0])]);
    grow('Torso', [part(ball(.42 * u * k), 0, [0, y + .14 * u, z + 2.25 * u * k]), ...[-1, 1].map(s => part(ball(.36 * u * k), 0, [s * .58 * u * k, y + .2 * u, z - 1.3 * u]))], glow(c.glow));
  }
  const size = { 4: 5.6, 5: 2.3, 6: 2.3, 7: 4.7 }[kind] / len;
  model.scale.multiplyScalar(size); model.position.z = { 4: .55, 5: .2, 6: .2, 7: .1 }[kind];
  let now = act.idle; act.idle.time = Math.random() * 2; act.idle.timeScale = .8 + Math.random() * .4;
  const play = (n, once, rate = 1) => { const a = act[n]; if (!a || a === now) return; a.reset(); a.timeScale = rate; a.setLoop(once ? T.LoopOnce : T.LoopRepeat, Infinity); a.clampWhenFinished = true; now.crossFadeTo(a.play(), .15); now = a; };
  mixer.addEventListener('finished', () => { if (now !== act.death) play('idle'); });
  return { root: group(model), muzzle: V(0, kind === 4 ? 2.3 : .95, kind === 4 ? 1.8 : .9), height: { 4: 3.3, 5: 1.2, 6: 1.3, 7: 2.3 }[kind],
    walk: on => play(on ? 'run' : 'idle', false, kind === 4 || kind === 7 ? 1.3 : 1.6), shoot() {}, attack: () => play('attack', true, 1.5), die: () => play('death', true, 1.6), update: dt => mixer.update(dt) };
}

const protos = {};
function make(kind, side) {
  if (kind > 3) return beast(kind, side);
  const pr = protos[kind + '/' + side] ??= kind === 3 ? walker(PAINT[side]) : marine(kind, PAINT[side]);
  const root = pr.root.clone(), [body, l, r] = root.children, k = [.78, .6, .6, .86][kind];
  root.scale.setScalar(k);
  let t = Math.random() * 9, walking = 0, goal = 0, recoil = 0, swing = 0, dead = 0, lean = Math.random() < .5 ? 1 : -1;
  return { root: group(root), muzzle: pr.muzzle.clone().multiplyScalar(k), height: pr.height * k,
    walk: on => { goal = on ? 1 : 0; }, shoot: () => { recoil = 1; }, attack: () => { swing = 1; }, die: () => { dead = .01; },
    update(dt) {
      t += dt; walking += (goal - walking) * Math.min(1, dt * 10); recoil = Math.max(0, recoil - dt * 6); swing = Math.max(0, swing - dt * 1.8);
      const s = Math.sin(t * 11) * .65 * walking, a = Math.sin(swing * Math.PI);
      l.rotation.x = s; r.rotation.x = -s; body.position.y = Math.abs(Math.cos(t * 11)) * .09 * walking + Math.sin(t * 1.7) * .012;
      body.rotation.set(walking * .12 - recoil * .1 + a * .35, Math.sin(t * .6) * .05 * (1 - walking) + Math.sin(swing * 6.28) * .6, 0); body.position.z = -recoil * .1 + a * .3;
      if (dead) { dead = Math.min(1, dead + dt * 2.2); root.rotation.set(-dead * dead * 1.5, 0, lean * dead * .35); root.position.y = dead * .12; }
    } };
}
return { make, load, PAINT };
})();
