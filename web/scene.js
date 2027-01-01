// The 3D battlefield: table, terrain, units, overlays and effects. It knows no rules; game.js tells
// it what to show. Kernel coordinates (0..board) map to world inches centred on the table.
// onFail is called when the device draws nothing, so game.js can switch to the 2D board.
function createScene(host, { terrain, board, marks }, SIDE, onFail) {
// Table side in inches, half of it, and its scale against the smallest table.
const S = board / 100, H = S / 2, F = S / 36;
const T = THREE, V = (x, y, z) => new T.Vector3(x, y, z), wx = x => x / 100 - H;
const pos = (p, y = 0) => V(wx(p.x), y, wx(p.y));
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const SPEED = location.hash.includes('fast') ? 12 : matchMedia('(prefers-reduced-motion:reduce)').matches ? 2.5 : 1;
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio || 1, 1.75), 
  // Bloom needs float render targets, which can come out black on iPads and phones. Skip it there.
  fancy = !(navigator.maxTouchPoints > 1 && !location.hash.includes('hq')), dead = false;
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.4;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
host.append(renderer.domElement);
const cv = renderer.domElement, scene = new T.Scene(), cam = new T.PerspectiveCamera(38, 1, .5, 500);
scene.fog = new T.Fog(0x0d1018, 55, 130);

// ---- light and sky ----
{ const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 0, 256);
  l.addColorStop(0, '#05070c'); l.addColorStop(.45, '#121a2a'); l.addColorStop(.62, '#4a2a24'); l.addColorStop(.7, '#1a1416'); l.addColorStop(1, '#07080b'); g.fillStyle = l; g.fillRect(0, 0, 4, 256);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const sky = new T.Mesh(new T.SphereGeometry(150 * F, 24, 16), new T.MeshBasicMaterial({ map: t, side: T.BackSide, fog: false, depthWrite: false })); scene.add(sky);
  const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(new T.RoomEnvironment(), .04).texture; scene.environmentIntensity = .38; }
const sun = new T.DirectionalLight(0xffd6a8, 3.6); sun.position.set(-16 * F, 26 * F, 12 * F); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
Object.assign(sun.shadow.camera, { left: -26 * F, right: 26 * F, top: 24 * F, bottom: -24 * F, near: 1, far: 70 * F });
const rim = new T.DirectionalLight(0x7aa2ff, 2); rim.position.set(14, 12, -20);
scene.add(sun, rim, new T.HemisphereLight(0x8fb0e0, 0x2a211c, .75));

// ---- table ----
function texture(size, draw, color = true) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new T.CanvasTexture(c); if (color) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }
let s0 = 7; const sr = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
function ground(g, n, bump) {
  const k = n / S; g.fillStyle = bump ? '#888' : '#3b3c40'; g.fillRect(0, 0, n, n); s0 = 7;
  // Broken flagstones, then dirt, scorch and cracks over them.
  for (let y = 0; y < S; y += 3) for (let x = -3; x < S; x += 3) { const o = (y / 3 % 2) * 1.5, v = sr(), a = sr(); if (v < .2) continue; const l = bump ? 130 + a * 60 : 50 + a * 20; g.fillStyle = bump ? `rgb(${l},${l},${l})` : `rgb(${l + 5},${l + 3},${l})`; g.fillRect((x + o) * k + 2, y * k + 2, 3 * k - 4, 3 * k - 4); }
  for (let i = 0; i < 900; i++) { const x = sr() * n, y = sr() * n, r = (.2 + sr() * 2.4) * k, w = sr(), q = g.createRadialGradient(x, y, 0, x, y, r), c = bump ? (w < .5 ? '90,90,90' : '150,150,150') : w < .4 ? '24,22,24' : w < .8 ? '74,66,58' : '44,50,58'; q.addColorStop(0, `rgba(${c},.34)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 70; i++) { let x = sr() * n, y = sr() * n, a = sr() * 6.3; g.strokeStyle = bump ? 'rgba(20,20,20,.9)' : 'rgba(10,9,11,.75)'; g.lineWidth = .5 + sr() * 2; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 9; j++) { a += sr() * 1.4 - .7; x += Math.cos(a) * k * .5; y += Math.sin(a) * k * .5; g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 9000; i++) { const l = sr() * 255 | 0; g.fillStyle = `rgba(${l},${l},${l},.07)`; g.fillRect(sr() * n, sr() * n, 2, 2); }
}
const floor = new T.Mesh(new T.PlaneGeometry(S, S).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: texture(2048, g => ground(g, 2048)), bumpMap: texture(1024, g => ground(g, 1024, true), false), bumpScale: 2.2, roughness: .88, metalness: .05 }));
floor.receiveShadow = true; scene.add(floor);
const iron = new T.MeshStandardMaterial({ color: 0x24272e, roughness: .4, metalness: .85 }), brass = new T.MeshStandardMaterial({ color: 0xa9803a, roughness: .35, metalness: .9 });
for (const [x, z, w, d] of [[0, H + .6, S + 2.4, 1.2], [0, -H - .6, S + 2.4, 1.2], [H + .6, 0, 1.2, S], [-H - .6, 0, 1.2, S]]) { const m = new T.Mesh(new T.RoundedBoxGeometry(w, 1.5, d, 2, .15), iron); m.position.set(x, -.45, z); m.receiveShadow = m.castShadow = true; scene.add(m); }
for (const x of [-H - .6, H + .6]) for (const z of [-H - .6, H + .6]) { const m = new T.Mesh(new T.CylinderGeometry(.75, .95, 1.1, 8), brass); m.position.set(x, .2, z); m.castShadow = true; scene.add(m); }
const flat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false });
const zones = [0, 1].map(s => { const g = new T.Group(), z = s ? -S / 3 : S / 3, fill = new T.Mesh(new T.PlaneGeometry(S, S / 3).rotateX(-Math.PI / 2), flat(SIDE[s], .1)), edge = new T.Mesh(new T.PlaneGeometry(S, .14).rotateX(-Math.PI / 2), flat(SIDE[s], .9)); edge.position.z = s ? S / 6 : -S / 6; g.add(fill, edge); g.position.set(0, .03, z); scene.add(g); return g; });

// ---- terrain ----
const stone = new T.MeshStandardMaterial({ color: 0x8b8880, roughness: .9, flatShading: true }), dark = new T.MeshStandardMaterial({ color: 0x4a4744, roughness: .95, flatShading: true });
const acidMat = new T.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec3 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader: `uniform float t;varying vec3 p;float h(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5);}float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  void main(){vec2 q=p.xz*1.5;float a=n(q+t*.35)+.5*n(q*2.3-t*.5);float b=smoothstep(.72,.8,n(q*2.+vec2(t*.2,-t*.3)));float v=smoothstep(.3,1.2,a);gl_FragColor=vec4(mix(vec3(.03,.16,.01),vec3(.35,1.,.08),v)+b*vec3(.6,1.2,.3),1.);}` });
function block(w, h, d, mat, x, y, z, ry = 0, rz = 0) { const m = new T.Mesh(new T.BoxGeometry(w, h, d, 2, 2, 2), mat), p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const k = (Math.sin(p.getX(i) * 57 + x * 9) + Math.sin(p.getY(i) * 43 + z * 7) + Math.sin(p.getZ(i) * 71)) * .025; p.setXYZ(i, p.getX(i) + k, p.getY(i) + k, p.getZ(i) - k); } m.geometry.computeVertexNormals(); m.position.set(x, y, z); m.rotation.set(0, ry, rz); m.castShadow = m.receiveShadow = true; return m; }
function prism(pts, h, mat, grow = 1) { const c = mid(pts), s = new T.Shape(pts.map(([x, y]) => new T.Vector2((x - c[0]) / 100 * grow, -(y - c[1]) / 100 * grow))), m = new T.Mesh(new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), mat); m.castShadow = m.receiveShadow = true; return m; }
const mid = pts => [0, 1].map(i => pts.reduce((a, p) => a + p[i], 0) / pts.length);
s0 = 99;
for (const t of terrain) {
  const [cx, cy] = mid(t.pts), g = new T.Group(); g.position.set(wx(cx), 0, wx(cy)); scene.add(g);
  const r = Math.hypot(t.pts[0][0] - cx, t.pts[0][1] - cy) / 100;
  if (t.kind === 0) { // ruined gothic pillar; the plinth is the exact footprint
    g.add(prism(t.pts, .5, dark)); const b = prism(t.pts, .35, stone, .84); b.position.y = .5; g.add(b);
    let y = .85; const tall = 3 + sr() * 1.4; for (let i = 0; i < 4; i++) { const w = 1.35 - i * .05, h = tall / 4; g.add(block(w, h - .03, w, stone, sr() * .08, y + h / 2, sr() * .08, .15 + sr() * .1)); y += h; for (const [a, d] of [[.72, 0], [-.72, 0], [0, .72], [0, -.72]]) if (i < 2 + sr() * 2) g.add(block(.3, h, .3, dark, a, y - h / 2, d, .15)); }
    g.add(block(1, .8, .5, stone, -.15, y + .25, -.15, .3, .25), block(.5, .55, .8, stone, .35, y + .1, .2, .1, -.2));
  } else if (t.kind === 1) { // barricade: slabs with iron stakes
    const w = (t.pts[1][0] - t.pts[0][0]) / 100, d = (t.pts[2][1] - t.pts[0][1]) / 100; for (let i = 0; i < 4; i++) { const x = (i - 1.5) * w / 4; g.add(block(w / 4 - .08, .75 + sr() * .3, d * .72, stone, x, .42, 0, sr() * .1 - .05), block(w / 4 - .02, .22, d, dark, x, .11, 0)); }
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { const m = new T.Mesh(new T.ConeGeometry(.06, 1, 5), iron); m.position.set((i - 3) * w / 7.3, .75, s * .22); m.rotation.x = s * .75; m.castShadow = true; g.add(m); }
  } else if (t.kind === 2) { // crater: raised rim, scorched bowl
    const geo = new T.RingGeometry(.02, r, 36, 12).rotateX(-Math.PI / 2), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)) / r, a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, .04 + Math.exp(-((d - .78) ** 2) / .018) * (.42 + Math.sin(a * 5) * .08 + Math.sin(a * 11) * .06)); }
    geo.computeVertexNormals(); const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: 0x4c443e, roughness: 1, flatShading: true })); m.receiveShadow = m.castShadow = true; g.add(m);
    const soot = new T.Mesh(new T.CircleGeometry(r * .62, 30).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x0c0a0a, roughness: 1, transparent: true, opacity: .8 })); soot.position.y = .07; g.add(soot);
    for (let i = 0; i < 12; i++) { const a = sr() * 6.3, q = r * (.72 + sr() * .25), z = .15 + sr() * .3; g.add(block(z, z, z, sr() < .5 ? stone : dark, Math.cos(a) * q, .3, Math.sin(a) * q, a, a)); }
  } else { // acid: bubbling pool with a rocky lip
    const m = prism(t.pts, .05, acidMat, .97); m.castShadow = false; m.position.y = .02; g.add(m);
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, z = .22 + sr() * .3, q = r * (.9 + sr() * .08); g.add(block(z * 1.5, z, z, dark, Math.cos(a) * q, .08, Math.sin(a) * q, -a + 1.57, sr() * .3)); }
    const l = new T.PointLight(0x7dff3a, 14, 7); l.position.y = 1.1; g.add(l);
  }
}
// Rubble off the play area's sight lines: small, flat and purely decorative.
{ const inst = new T.InstancedMesh(new T.DodecahedronGeometry(.14, 0), dark, 260), o = new T.Object3D(); for (let i = 0; i < 260; i++) { o.position.set((sr() - .5) * (S - .5), .03, (sr() - .5) * (S - .5)); o.rotation.set(sr() * 6, sr() * 6, 0); o.scale.setScalar(.3 + sr() * 1.1); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); } inst.receiveShadow = true; scene.add(inst); }

// ---- objectives ----
const beamMat = c => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { c: { value: new T.Color(c) }, k: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;uniform float k;varying vec2 u;void main(){gl_FragColor=vec4(c*k,pow(clamp(1.-u.y,0.,1.),2.2)*.55);}' });
const markers = marks.map(at => { const g = new T.Group(); g.position.copy(pos(at)); const base = new T.Mesh(new T.CylinderGeometry(.55, .7, .25, 6), iron); base.position.y = .12; base.castShadow = true;
  const ringM = new T.Mesh(new T.RingGeometry(2.92, 3, 80).rotateX(-Math.PI / 2), flat(0xffffff, .75)), beam = new T.Mesh(new T.CylinderGeometry(.42, .42, 5, 20, 1, true), beamMat(0xffffff)), gem = new T.Mesh(new T.OctahedronGeometry(.42), new T.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveIntensity: 1.6 }));
  ringM.position.y = .05; beam.position.y = 2.6; gem.position.y = 1.5; g.add(base, ringM, beam, gem); scene.add(g); return { g, ringM, beam, gem, pulse: 0 }; });
function setObjectives(o) { o.forEach((s, i) => { const c = s < 0 ? 0xdfe8f5 : SIDE[s], m = markers[i]; m.ringM.material.color.set(c); m.beam.material.uniforms.c.value.set(c); m.gem.material.emissive.set(c); }); }

// ---- text sprites ----
function label(lines, size = 1) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), f = (w, px) => `${w} ${px}px "Saira Condensed","Arial Narrow",sans-serif`; c.width = 512; c.height = 64 * lines.length; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  lines.forEach(([t, col, px = 46], i) => { g.font = f(700, px); g.lineWidth = 9; g.strokeStyle = 'rgba(5,7,12,.9)'; g.strokeText(t, 256, 34 + i * 60); g.fillStyle = col; g.fillText(t, 256, 34 + i * 60); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false, toneMapped: false })); size *= Math.sqrt(F); s.scale.set(6 * size, .75 * lines.length * size, 1); s.renderOrder = 20; return s;
}
function free(o) { o.parent?.remove(o); o.material?.map?.dispose(); o.material?.dispose?.(); }

// ---- timing and effects ----
const tasks = new Set();
/** Runs fn(0..1) over `s` seconds and resolves when done. */
const tween = (s, fn) => new Promise(done => tasks.add({ t: 0, s: s / SPEED, fn, done }));
const wait = s => tween(s, () => {});
const N = 700, pp = new Float32Array(N * 3), pc = new Float32Array(N * 3), pz = new Float32Array(N), parts = Array.from({ length: N }, () => ({ l: 0 })); let pi = 0;
const pgeo = new T.BufferGeometry(); pgeo.setAttribute('position', new T.BufferAttribute(pp, 3)); pgeo.setAttribute('color', new T.BufferAttribute(pc, 3)); pgeo.setAttribute('size', new T.BufferAttribute(pz, 1));
const points = new T.Points(pgeo, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { k: { value: 600 } }, vertexShader: 'attribute float size;attribute vec3 color;varying vec3 c;uniform float k;void main(){c=color;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=size*k/-m.z;gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;gl_FragColor=vec4(c*(1.-d)*(1.6-d),1.);}' })); points.frustumCulled = false; scene.add(points);
function burst(at, color, n = 14, speed = 4, size = .22, up = 2) { const c = new T.Color(color); for (let i = 0; i < n; i++) { const p = parts[pi = (pi + 1) % N], a = rnd(6.3), e = rnd(1.5, -.3); Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * Math.cos(e) * rnd(speed), vy: Math.sin(e) * rnd(speed) + up * Math.random(), vz: Math.sin(a) * Math.cos(e) * rnd(speed), l: 1, d: rnd(2.6, 1.3) * Math.min(SPEED, 3), c, s: size * rnd(1.3, .6), g: 7 }); } }
function ember() { const p = parts[pi = (pi + 1) % N]; Object.assign(p, { x: rnd(H + 1, -H - 1), y: .1, z: rnd(H + 1, -H - 1), vx: rnd(.5, -.2), vy: rnd(.9, .3), vz: rnd(.3, -.3), l: 1, d: rnd(.3, .15), c: new T.Color(0xff7a30), s: rnd(.11, .05), g: 0 }); }
const flash = new T.PointLight(0xffffff, 0, 12); scene.add(flash);
function light(at, color, power = 40) { flash.position.copy(at); flash.color.set(color); flash.intensity = power; }
const boltGeo = new T.CylinderGeometry(.045, .045, 1, 6).rotateX(Math.PI / 2), orbGeo = new T.SphereGeometry(.2, 12, 10), glowMat = {}, gm = c => glowMat[c] ??= new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(2.5), fog: false });
async function shot(from, to, color, style) {
  const m = new T.Mesh(style === 'bolt' ? boltGeo : orbGeo, gm(color)), d = from.distanceTo(to), arc = style === 'spit' ? d * .12 : 0; if (style === 'bolt') m.scale.z = 1.5; if (style === 'plasma') m.scale.setScalar(2);
  m.position.copy(from); m.lookAt(to); scene.add(m); light(from, color, 30);
  await tween(Math.max(.1, d / (style === 'bolt' ? 70 : 32)), k => { m.position.lerpVectors(from, to, k); m.position.y += Math.sin(k * Math.PI) * arc; if (style !== 'bolt' && Math.random() < .5) burst(m.position, color, 1, .5, .16, 0); });
  scene.remove(m); light(to, color, style === 'plasma' ? 120 : 30);
  if (style === 'plasma') { burst(to, color, 46, 8, .4, 3); wave(to, color, 3); } else burst(to, color, 8, 3.5, .18);
}
function wave(at, color, r) { const m = new T.Mesh(new T.RingGeometry(.8, 1, 48).rotateX(-Math.PI / 2), flat(color, 1)); m.position.set(at.x, .15, at.z); scene.add(m); tween(.5, k => { m.scale.setScalar(.1 + k * r); m.material.opacity = 1 - k; }).then(() => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }); }
function callout(at, text, color, size = 1.25) { const s = label([[text, color, 54]], size); scene.add(s); const y = at.y + rnd(.3); tween(1.3, k => { s.position.set(at.x, y + k * 1.6, at.z); s.material.opacity = k < .7 ? 1 : (1 - k) / .3; }).then(() => free(s)); }

// ---- units ----
const units = new Map();
const spots = n => n === 1 ? [[0, 0]] : n === 5 ? [[0, -.42], [-.56, -.02], [.56, -.02], [-.34, .55], [.34, .55]].map(([x, z]) => [x * 1.02, z * 1.02]) : [[-.3, 0], [.3, 0], [0, -.45], ...Array.from({ length: 7 }, (_, i) => [Math.sin(i / 7 * 6.283) * .72, Math.cos(i / 7 * 6.283) * .72])];
const PLAS = { 0: '#8feaff', 1: '#ffb04a', 2: '#ffb04a', 3: '#7ab8ff', 4: '#9dff4a', 6: '#9dff4a' };
function addUnit(u, name) {
  const r = u.r / 100, g = new T.Group(), base = new T.Mesh(new T.CylinderGeometry(r, r, .1, 48), new T.MeshStandardMaterial({ color: 0x17191e, roughness: .6, metalness: .5 })); base.position.y = .05; base.receiveShadow = true; g.add(base);
  const n = u.p.tough > 1 ? u.p.tough : u.p.models, pips = [];
  for (let i = 0; i < n; i++) { const a = Math.PI * 2 / n, m = new T.Mesh(new T.RingGeometry(r - .27, r - .02, 12, 1, i * a + Math.PI / 2 + .1 / r, a - .2 / r).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: SIDE[u.side], fog: false })); m.position.y = .115; g.add(m); pips.push(m); }
  const army = new T.Group(); army.position.y = .1; g.add(army); army.rotation.y = u.side ? 0 : Math.PI;
  const minis = spots(u.p.models).map(([x, z]) => { const m = Minis.make(u.kind, u.side); m.root.position.set(x * r, 0, z * r); m.root.rotation.y = u.p.models > 1 ? rnd(.25, -.25) : 0; army.add(m.root); return m; });
  const v = { u, r, g, army, minis, pips, name, hp: u.hp, tag: null, tagKey: '', h: minis[0].height }; g.position.copy(pos(u)); scene.add(g); units.set(u.i, v); return v;
}
function paintUnit(v, s) { // s: fresh kernel view of the unit
  v.pips.forEach((p, i) => { p.material.color.set(i < v.hp ? SIDE[s.side] : 0x3a1218); if (i < v.hp && s.done) p.material.color.multiplyScalar(.5); });
  const st = s.shaken ? ['SHAKEN', '#ffd95e'] : s.fatigued ? ['FATIGUED', '#ff9f7a'] : null, key = v.name + st + s.done; if (key === v.tagKey) return; v.tagKey = key; if (v.tag) free(v.tag);
  v.tag = label([...(st ? [[...st, 42]] : []), [v.name, s.done ? '#a9b4c4' : '#fff', 50]], 1.15); v.tag.center.set(.5, 0); v.tag.position.y = v.h + .35; v.g.add(v.tag);
}
function setHp(v, hp) { const per = v.u.p.tough, left = Math.ceil(hp / per), was = Math.ceil(v.hp / per); v.hp = hp; for (let i = left; i < was; i++) { const m = v.minis[i]; m.die(); const p = m.root.getWorldPosition(V()); p.y += .6; burst(p, v.u.kind > 3 ? '#b7ff4a' : '#ff6a3a', 16, 4); tween(1.9, k => { if (k > .7) m.root.position.y = -(k - .7) * 5; }).then(() => { m.root.visible = false; }); } }
const face = (v, to) => { const a = Math.atan2(to.x - v.g.position.x, to.z - v.g.position.z); let d = (a - v.army.rotation.y) % 6.2832; if (d > Math.PI) d -= 6.2832; if (d < -Math.PI) d += 6.2832; const s = v.army.rotation.y; return tween(.18, k => { v.army.rotation.y = s + d * k; }); };
const alive = v => v.minis.slice(0, Math.ceil(v.hp / v.u.p.tough));
const chest = v => { const p = v.g.position.clone(); p.y += v.h * .55; return p; };
const play = {
  async drop(i) { const v = units.get(i), y = 9; await tween(.38, k => { v.g.position.y = y * (1 - k * k); }); burst(v.g.position, '#c9b48f', 24, 5, .25, 1); wave(v.g.position, SIDE[v.u.side], v.r * 1.9); },
  async move(i, to, back) { const v = units.get(i), a = v.g.position.clone(), b = pos(to), d = a.distanceTo(b); if (d < .02) return; if (!back) await face(v, b); alive(v).forEach(m => m.walk(true)); await tween(back ? .3 : Math.min(1.3, .25 + d / 11), k => { v.g.position.lerpVectors(a, b, k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2); }); alive(v).forEach(m => m.walk(false)); },
  async volley(i, t, dice) { const v = units.get(i), w = units.get(t); await face(v, w.g.position); const crew = alive(v), foes = alive(w), c = PLAS[v.u.kind] ?? '#ffb04a', style = v.u.kind === 3 ? 'plasma' : v.u.kind > 3 ? 'spit' : 'bolt';
    await Promise.all(dice.map(async (ok, j) => { await wait(j * (style === 'bolt' ? .07 : .09)); const m = crew[j % crew.length], from = m.root.localToWorld(m.muzzle.clone()), f = foes[j % foes.length].root.getWorldPosition(V()); f.y += w.h * .5; if (!ok) f.add(V(rnd(2, -2), rnd(1.5, -.4), rnd(2, -2))); m.shoot(); burst(from, c, 4, 2, .2, 0); await shot(from, f, c, style); })); },
  async melee(i, t, dice) { const v = units.get(i), w = units.get(t); await face(v, w.g.position); alive(v).forEach(m => m.attack()); const a = v.g.position.clone(), d = w.g.position.clone().sub(a).normalize().multiplyScalar(.55); const hits = dice.filter(Boolean).length; await tween(.5, k => { v.g.position.copy(a).addScaledVector(d, Math.sin(k * Math.PI)); if (k > .35 && Math.random() < hits * .12) { const p = chest(w).add(V(rnd(1, -1), rnd(.6, -.4), rnd(1, -1)).multiplyScalar(w.r * .7)); burst(p, v.u.kind > 3 ? '#ffe2a8' : '#ffd070', 6, 5, .16); light(p, 0xffc070, 20); } }); v.g.position.copy(a); await wait(.15); },
  async wound(i, n, hp) { const v = units.get(i); callout(chest(v), `-${n}`, '#ff6478', 1.7); setHp(v, hp); await wait(.35); },
  async gone(i) { const v = units.get(i), big = v.u.p.tough > 1; if (big) { light(chest(v), 0xff8a3a, 140); burst(chest(v), '#ff8a3a', 60, 8, .4, 4); wave(v.g.position, '#ff8a3a', 4); } if (v.hp > 0) setHp(v, 0); if (v.tag) v.tag.visible = false; await wait(.75); tween(1, k => { v.g.scale.y = 1 - k * .98; }).then(() => { scene.remove(v.g); units.delete(i); }); await wait(.2); },
  async call(i, text, color) { const v = units.get(i); if (v) { const p = chest(v); p.y += v.h * .5; callout(p, text, color); await wait(.3); } },
  async acid(i) { const v = units.get(i); burst(v.g.position.clone().setY(.4), '#8dff3a', 40, 4, .28, 3); light(chest(v), 0x8dff3a, 50); await wait(.35); },
  async capture(o, s) { const m = markers[o]; m.pulse = 1; wave(m.g.position, SIDE[s], 4.5); burst(m.g.position.clone().setY(1.4), SIDE[s], 50, 6, .3, 5); await wait(.6); },
};

// ---- planning overlays ----
const over = new T.Group(); scene.add(over); const rayMat = (c, dash, o = .95) => new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide, uniforms: { c: { value: new T.Color(c) }, l: { value: 1 }, t: { value: 0 }, d: { value: dash ? 1 : 0 }, o: { value: o } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;uniform float l,t,d,o;varying vec2 u;void main(){float a=o;if(d>.5&&fract(u.y*l*.9+t)>.55)discard;a*=.55+.45*step(.8,fract(u.y*l*.35+t*.7));gl_FragColor=vec4(c*1.3,a);}' });
const strip = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function line(a, b, mat, w = .13, y = .22) { const m = new T.Mesh(strip, mat), d = a.distanceTo(b); m.scale.set(w, 1, d); m.position.copy(a).add(b).multiplyScalar(.5).setY(y); m.rotation.y = Math.atan2(a.x - b.x, a.z - b.z); mat.uniforms.l.value = d; m.renderOrder = 5; over.add(m); }
const ringGeo = {}, rg = (r, w) => ringGeo[r + '/' + w] ??= new T.RingGeometry(r - w, r, 96).rotateX(-Math.PI / 2), disc = {}, dg = r => disc[r] ??= new T.CircleGeometry(r, 72).rotateX(-Math.PI / 2);
function ringAt(p, r, color, w = .1, o = .95, y = .14) { const m = new T.Mesh(rg(r, w), flat(color, o)); m.position.copy(p).setY(y); over.add(m); return m; }
function fillAt(p, r, color, o) { const m = new T.Mesh(dg(r), flat(color, o)); m.position.copy(p).setY(.06); over.add(m); }
function walk(at, path, c) { let a = at; for (const q of path) { const b = pos(q); if (a.distanceTo(b) > .05) line(a, b, rayMat(c, true), .2); a = b; } }
const ghosts = {}; let ghostOn = null, spin = [];
/** plan: {unit, rings, rays:[{t,sight}], spot:{x,y,rush,ok,locked}, foe} or null */
function overlay(plan) {
  over.children.forEach(c => c.material.dispose()); over.clear(); spin = []; if (ghostOn) { scene.remove(ghostOn); ghostOn = null; }
  if (!plan) return; const u = plan.unit, r = u.r / 100, at = pos(u);
  if (u.placed) spin.push(ringAt(at, r + .28, 0xffffff, .12));
  if (plan.rings) { const a = u.p.advance / 100, b = u.p.rush / 100; fillAt(at, a, 0x37c8dc, .07); ringAt(at, a, 0x37c8dc); ringAt(at, b, 0xf0a530); }
  const from = plan.spot ? pos(plan.spot) : at;
  for (const q of plan.rays ?? []) line(from, pos(q.t), rayMat([0x3ddc84, 0xffdc5a, 0xd8344a][q.sight], q.sight === 1, q.sight === 2 ? .3 : .95), q.sight === 2 ? .09 : .15);
  if (plan.foe) { const f = plan.foe; spin.push(ringAt(pos(f), f.r / 100 + .28, 0xff4560, .14)); }
  if (plan.foe && !plan.spot && plan.path?.length > 1) walk(at, plan.path, 0xf0a530);
  if (plan.spot) { const s = plan.spot, c = s.ok === false ? 0xff4560 : s.rush ? 0xf0a530 : SIDE[u.side]; if (u.placed) walk(at, plan.path ?? [plan.spot], c); ringAt(from, r, c, .12); fillAt(from, r, c, .28);
    const key = u.kind + '/' + u.side; ghostOn = ghosts[key] ??= (() => { const g = new T.Group(); spots(u.p.models).forEach(([x, z]) => { const m = Minis.make(u.kind, u.side); m.root.position.set(x * r, .05, z * r); m.root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.material = new T.MeshBasicMaterial({ color: SIDE[u.side], transparent: true, opacity: .3, depthWrite: false, blending: T.AdditiveBlending }); } }); g.add(m.root); }); return g; })();
    ghostOn.position.copy(from); ghostOn.rotation.y = u.placed && at.distanceTo(from) > .1 ? Math.atan2(from.x - at.x, from.z - at.z) : u.side ? 0 : Math.PI; scene.add(ghostOn); }
}

// ---- camera and picking ----
const ctl = new T.OrbitControls(cam, cv); Object.assign(ctl, { enableDamping: true, dampingFactor: .09, minDistance: 9, maxDistance: 125 * F, minPolarAngle: .05, maxPolarAngle: 1.35, zoomSpeed: .8, autoRotateSpeed: .5 });
ctl.addEventListener('change', () => { ctl.target.x = T.MathUtils.clamp(ctl.target.x, 2 - H, H - 2); ctl.target.z = T.MathUtils.clamp(ctl.target.z, 2 - H, H - 2); ctl.target.y = 0; });
function home(tilt = .62) { const need = 20.5 * F / Math.tan(cam.fov * Math.PI / 360), d = Math.max(need * .98, need / cam.aspect * .92); scene.fog.near = d * 1.15; scene.fog.far = d * 2.8; const z = (cam.aspect < .8 ? 5 : 1) * F, x = size[1] < 560 && cam.aspect > 1.3 ? -5 * F : 0; ctl.target.set(x, 0, z); cam.position.set(x, Math.cos(tilt) * d, Math.sin(tilt) * d + z); ctl.update(); }
const ray = new T.Raycaster(), plane = new T.Plane(V(0, 1, 0), 0);
function aim(e) { const b = cv.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); }
/** What is under the pointer: {unit} or {x, y} in kernel coordinates. */
function pick(e) { aim(e); let best = null, bd = 1e9; const box = new T.Box3(), hit = V(); for (const [i, v] of units) { const p = v.g.position, r = v.r * .85; box.min.set(p.x - r, 0, p.z - r); box.max.set(p.x + r, v.h, p.z + r); if (ray.ray.intersectBox(box, hit)) { const d = hit.distanceTo(cam.position); if (d < bd) { bd = d; best = i; } } }
  const g = ray.ray.intersectPlane(plane, V()); const c = v => Math.round(T.MathUtils.clamp(v * 100 + board / 2, 0, board)); return { unit: best, x: g ? c(g.x) : 0, y: g ? c(g.z) : 0, on: !!g && Math.abs(g.x) < H + 1.5 && Math.abs(g.z) < H + 1.5 }; }
const screen = p => { const v = pos(p, .1).project(cam), b = cv.getBoundingClientRect(); return { x: b.left + (v.x + 1) / 2 * b.width, y: b.top + (1 - v.y) / 2 * b.height }; };

// ---- frame loop ----
let composer, size = [0, 0];
function rebuild() { composer?.dispose(); composer = null; renderer.setPixelRatio(ratio); if (fancy) { const rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }); composer = new T.EffectComposer(renderer, rt); composer.setPixelRatio(ratio); composer.addPass(new T.RenderPass(scene, cam)); composer.addPass(new T.UnrealBloomPass(new T.Vector2(256, 256), .42, .5, .92)); composer.addPass(new T.OutputPass()); } size = [0, 0]; }
function fit() { const w = host.clientWidth, h = host.clientHeight; if (!w || !h || (w === size[0] && h === size[1])) return; const first = !size[0]; size = [w, h]; renderer.setSize(w, h); composer?.setSize(w, h); points.material.uniforms.k.value = h * ratio * .9; const old = cam.aspect; cam.aspect = w / h; cam.updateProjectionMatrix(); if (!first && Math.abs(old - cam.aspect) > .15 && !ctl.autoRotate) home(); }
rebuild(); fit();
let last = performance.now(), slow = 0, frames = 0, time = 0;
function frame(now) {
  if (dead) return; requestAnimationFrame(frame); const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now; time += dt; fit();
  // Drop bloom, then resolution, on machines that cannot keep up.
  if (raw < .5 && !location.hash.includes('hq')) { frames++; if (raw > .034) slow++; if (frames === 90) { if (slow > 45) { if (fancy) { fancy = false; rebuild(); fit(); } else if (ratio > .8) { ratio = Math.max(.75, ratio * .7); rebuild(); fit(); } } frames = slow = 0; } }
  for (const k of [...tasks]) { k.t += Math.min(raw, .25); const q = Math.min(1, k.t / k.s); k.fn(q); if (q === 1) { tasks.delete(k); k.done(); } }
  for (const v of units.values()) for (const m of v.minis) if (m.root.visible) m.update(dt * Math.min(SPEED, 3));
  if (Math.random() < dt * 14) ember();
  parts.forEach((p, i) => { if (p.l <= 0) { pz[i] = 0; return; } p.l -= p.d * dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y = Math.max(.05, p.y + p.vy * dt); p.z += p.vz * dt; const l = Math.max(0, p.l); pp[i * 3] = p.x; pp[i * 3 + 1] = p.y; pp[i * 3 + 2] = p.z; pc[i * 3] = p.c.r * l * 1.8; pc[i * 3 + 1] = p.c.g * l * 1.8; pc[i * 3 + 2] = p.c.b * l * 1.8; pz[i] = p.s * (.5 + l * .5); });
  pgeo.attributes.position.needsUpdate = pgeo.attributes.color.needsUpdate = pgeo.attributes.size.needsUpdate = true;
  flash.intensity *= Math.exp(-dt * 11); acidMat.uniforms.t.value = time;
  markers.forEach((m, i) => { m.gem.rotation.y = time * 1.2 + i; m.pulse = Math.max(0, m.pulse - dt * .8); m.gem.position.y = 1.5 + Math.sin(time * 1.6 + i) * .12; m.gem.scale.setScalar(1 + m.pulse); m.beam.material.uniforms.k.value = .8 + Math.sin(time * 2 + i) * .15 + m.pulse * 3; });
  over.children.forEach(c => { if (c.material.uniforms?.t) c.material.uniforms.t.value = -time * 1.1; }); spin.forEach(m => { const k = 1 + Math.sin(time * 5) * .03; m.scale.set(k, 1, k); });
  ctl.update(dt); composer ? composer.render() : renderer.render(scene, cam);
  // The table fills the middle of the view, so a black middle means drawing failed.
  if (++drawn === 15 && blank()) { if (fancy) { fancy = false; rebuild(); fit(); drawn = 0; } else onFail(); }
}
let drawn = 0;
function blank() { const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4); let top = 0; gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { gl.readPixels(w * (.25 + i / 12) | 0, h * (.25 + j / 12) | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); top = Math.max(top, px[0] + px[1] + px[2]); } return top < 30; }
cv.addEventListener('webglcontextlost', () => { if (!dead) onFail(); });
requestAnimationFrame(frame);

// Combat camera: glide in on the two units, then back to wherever the player had the view.
let kept = null;
const glide = (tgt, off) => { const t0 = ctl.target.clone(), o0 = cam.position.clone().sub(t0); return tween(.55, k => { const e = k * k * (3 - 2 * k); ctl.target.lerpVectors(t0, tgt, e); cam.position.copy(ctl.target).add(V().lerpVectors(o0, off, e)); }); };
async function focus(i, t) {
  const a = units.get(i), b = units.get(t); if (!a || !b || kept || SPEED === 2.5) return;
  const off = cam.position.clone().sub(ctl.target), p = a.g.position, q = b.g.position, want = Math.max(13, p.distanceTo(q) * 1.15 + 9) * Math.max(1, 1.1 / cam.aspect);
  if (off.length() < want) return;
  kept = { t: ctl.target.clone(), o: off }; ctl.enabled = false;
  const dir = off.clone().setY(0); if (dir.lengthSq() < .5) dir.set(0, 0, 1); dir.normalize().setY(.85).normalize();
  await glide(p.clone().add(q).multiplyScalar(.5).setY(0), dir.multiplyScalar(want));
}
async function release() { if (!kept) return; const k = kept; await glide(k.t, k.o); kept = null; ctl.enabled = true; }

/** Low, slow-turning view for the title screen. */
function portrait() { const d = cam.aspect < 1 ? 34 : 25; ctl.target.set(0, 0, 1.5); cam.position.set(d * .42, d * .36, d * .8); ctl.update(); }

return { cv, pick, overlay, play, home, portrait, focus, release, screen, setObjectives, callout, wait,
  clear() { for (const v of units.values()) scene.remove(v.g); units.clear(); overlay(null); },
  add: addUnit, has: i => units.has(i),
  sync(list) { for (const u of list) { const v = units.get(u.i); if (!v) continue; if (u.hp <= 0) { scene.remove(v.g); units.delete(u.i); continue; } v.g.position.copy(pos(u)); if (v.hp !== u.hp) setHp(v, u.hp); paintUnit(v, u); } },
  zones(side, on) { zones.forEach((z, s) => { z.visible = on; z.children[0].material.opacity = s === side ? .07 : .02; z.children[1].material.opacity = s === side ? .9 : .25; }); },
  orbit(on) { ctl.autoRotate = on; },
  destroy() { dead = true; for (const k of tasks) { k.fn(1); k.done(); } tasks.clear(); ctl.dispose(); cv.remove(); renderer.dispose(); renderer.forceContextLoss(); } };
}
