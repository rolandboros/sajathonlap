import * as THREE from 'three';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ======================= TEREP (magasságtérkép) =======================
function h2(ix, iz) { const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453; return n - Math.floor(n); }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = h2(ix, iz), b = h2(ix + 1, iz), c = h2(ix, iz + 1), d = h2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function height(x, z) {
  let amp = 1, f = 1 / 110, s = 0, norm = 0;
  for (let o = 0; o < 4; o++) {
    s += (vnoise(x * f + o * 17.3, z * f - o * 9.1) - 0.5) * 2 * amp;
    norm += amp; amp *= 0.45; f *= 2.1;
  }
  return (s / norm) * 30 * smooth(8, 55, Math.hypot(x, z));
}
const _n = new V3();
function normalAt(x, z, out = _n) {
  const e = 0.6;
  const dx = (height(x + e, z) - height(x - e, z)) / (2 * e);
  const dz = (height(x, z + e) - height(x, z - e)) / (2 * e);
  return out.set(-dx, 1, -dz).normalize();
}

// ======================= RENDERER, SZÍNTÉR =======================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const HORIZON = 0xcfe3ee;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON, 70, 170);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 500);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight(0xdfefff, 0x6a7a55, 1.05));
const sun = new THREE.DirectionalLight(0xfff2d6, 1.5);
sun.position.set(60, 90, 30); scene.add(sun);

// ég (átmenetes gömb, követi a kamerát)
const sky = (() => {
  const g = new THREE.SphereGeometry(300, 16, 12);
  const top = new THREE.Color(0x3f86c9), hor = new THREE.Color(HORIZON), c = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) {
    const t = clamp(g.attributes.position.getY(i) / 300, 0, 1);
    const col = hor.clone().lerp(top, Math.pow(t, 0.6));
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -1; scene.add(m); return m;
})();

// ======================= TEREP-DARABOK =======================
const CH = 48, RES = 2, NQ = CH / RES, RAD = 2;
const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const chunks = new Map();            // "cx,cz" -> {group, colliders, coins}
const taken = new Set();
const coinGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.14, 20).rotateX(Math.PI / 2);
const coinMat = new THREE.MeshLambertMaterial({ color: 0xf7c531, emissive: 0x7a5a00 });
const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 2, 6).translate(0, 1, 0);
const crownGeo = new THREE.ConeGeometry(1.5, 4.6, 7).translate(0, 4.3, 0);
const rockGeo = new THREE.IcosahedronGeometry(1, 0);
const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a3d27 });
const crownMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const rockMat = new THREE.MeshLambertMaterial({ color: 0x7b7b78, flatShading: true });

function rnd(cx, cz, k) { return h2(cx * 71.3 + k * 13.7, cz * 37.9 - k * 5.3); }

function buildChunk(cx, cz) {
  const n1 = NQ + 1, pos = new Float32Array(n1 * n1 * 3), nor = new Float32Array(n1 * n1 * 3), col = new Float32Array(n1 * n1 * 3);
  const n = new V3(), c = new THREE.Color();
  for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
    const x = cx * CH + i * RES, z = cz * CH + j * RES, y = height(x, z), k = (j * n1 + i) * 3;
    normalAt(x, z, n);
    pos.set([x, y, z], k); nor.set([n.x, n.y, n.z], k);
    const jit = vnoise(x * 0.35, z * 0.35) * 0.18;
    const slope = 1 - n.y;
    if (slope > 0.22) c.setRGB(0.46 + jit, 0.42 + jit, 0.38 + jit);
    else if (y < -6) c.setRGB(0.55 + jit, 0.46 + jit, 0.30);
    else if (y > 9) c.setRGB(0.62 + jit, 0.60 + jit, 0.55 + jit);
    else c.setRGB(0.27 + jit, 0.50 + jit * 1.2, 0.20 + jit * 0.5);
    col.set([c.r, c.g, c.b], k);
  }
  const idx = [];
  for (let j = 0; j < NQ; j++) for (let i = 0; i < NQ; i++) {
    const a = j * n1 + i, b = a + 1, cc = a + n1, d = cc + 1;
    idx.push(a, cc, b, b, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(g, terrainMat));

  // fák, sziklák, érmék
  const colliders = [], coins = [], trees = [], rocks = [];
  for (let k = 0; k < 22; k++) {
    const x = cx * CH + rnd(cx, cz, k) * CH, z = cz * CH + rnd(cx, cz, k + 50) * CH;
    if (Math.hypot(x, z) < 14) continue;
    const y = height(x, z); normalAt(x, z, n);
    if (n.y < 0.86) continue;
    const r = rnd(cx, cz, k + 99);
    if (k < 12 && y < 8) trees.push({ x, y, z, s: 0.8 + r * 0.9 });
    else if (k >= 12 && k < 17) rocks.push({ x, y, z, s: 0.6 + r * 1.3 });
  }
  if (trees.length) {
    const tm = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length), cm = new THREE.InstancedMesh(crownGeo, crownMat, trees.length);
    const m = new THREE.Matrix4(), q = new Q(), p = new V3(), s = new V3();
    trees.forEach((t, i) => {
      q.setFromAxisAngle(new V3(0, 1, 0), t.x);
      m.compose(p.set(t.x, t.y - 0.1, t.z), q, s.set(t.s, t.s, t.s));
      tm.setMatrixAt(i, m); cm.setMatrixAt(i, m);
      cm.setColorAt(i, new THREE.Color().setHSL(0.31 + (t.s % 0.1), 0.5, 0.2 + (t.x * 7 % 1) * 0.08));
      colliders.push({ x: t.x, z: t.z, r: 0.35 * t.s });
    });
    group.add(tm, cm);
  }
  if (rocks.length) {
    const rm = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    const m = new THREE.Matrix4(), q = new Q(), p = new V3(), s = new V3();
    rocks.forEach((t, i) => {
      q.setFromEuler(new THREE.Euler(t.x, t.z, t.x * t.z));
      m.compose(p.set(t.x, t.y + t.s * 0.25, t.z), q, s.set(t.s * 1.2, t.s * 0.8, t.s));
      rm.setMatrixAt(i, m);
      colliders.push({ x: t.x, z: t.z, r: t.s * 0.95 });
    });
    group.add(rm);
  }
  for (let k = 0; k < 3; k++) {
    if (rnd(cx, cz, k + 200) > 0.8) continue;
    const x = cx * CH + rnd(cx, cz, k + 210) * CH, z = cz * CH + rnd(cx, cz, k + 220) * CH;
    if (Math.hypot(x, z) < 20) continue;
    const id = cx + ',' + cz + ',' + k;
    if (taken.has(id)) continue;
    const mesh = new THREE.Mesh(coinGeo, coinMat);
    mesh.position.set(x, height(x, z) + 1.4, z);
    group.add(mesh);
    coins.push({ id, mesh });
  }
  scene.add(group);
  return { group, colliders, coins, geo: g };
}
function disposeChunk(ch) {
  scene.remove(ch.group);
  ch.geo.dispose();
  ch.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
}
function updateChunks(px, pz, budget) {
  const ccx = Math.floor(px / CH), ccz = Math.floor(pz / CH), want = [];
  for (let dz = -RAD; dz <= RAD; dz++) for (let dx = -RAD; dx <= RAD; dx++) want.push([ccx + dx, ccz + dz, dx * dx + dz * dz]);
  want.sort((a, b) => a[2] - b[2]);
  const keep = new Set(want.map(w => w[0] + ',' + w[1]));
  for (const [k, ch] of chunks) if (!keep.has(k)) {
    const [x, z] = k.split(',').map(Number);
    if (Math.abs(x - ccx) > RAD + 1 || Math.abs(z - ccz) > RAD + 1) { disposeChunk(ch); chunks.delete(k); }
  }
  for (const [cx, cz] of want) {
    if (budget <= 0) break;
    const k = cx + ',' + cz;
    if (!chunks.has(k)) { chunks.set(k, buildChunk(cx, cz)); budget--; }
  }
}

// ======================= JÁRMŰ (modell) =======================
const carGroup = new THREE.Group(); scene.add(carGroup);
const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 4.0), mat(0xc0392b)); carGroup.add(body);
const cabin = new THREE.Group(); carGroup.add(cabin);
const cab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.75, 1.9), mat(0xa93226)); cab.position.set(0, 0.72, -0.2); cabin.add(cab);
const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.95), mat(0x9fd0e8)); glass.position.set(0, 0.78, -0.2); glass.scale.set(1.01, 1, 0.82); cabin.add(glass);
const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.12), mat(0x222222)); bar.position.set(0, 1.12, -0.2); cabin.add(bar);
const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.25, 0.2), mat(0x222222)); bumper.position.set(0, -0.2, 2.05); carGroup.add(bumper);
const bumperB = bumper.clone(); bumperB.position.z = -2.05; carGroup.add(bumperB);
for (const sx of [-0.6, 0.6]) {
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, 0.08), mat(0xffffff, { emissive: 0xffe9a8 })); l.position.set(sx, 0.1, 2.02); carGroup.add(l);
  const t = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.08), mat(0x550000, { emissive: 0x660000 })); t.position.set(sx, 0.1, -2.02); carGroup.add(t);
}
const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
shadow.scale.set(1.3, 2.4, 1); scene.add(shadow);

const WHEELS = [
  { x: 0.9, z: 1.3, front: true }, { x: -0.9, z: 1.3, front: true },
  { x: 0.9, z: -1.3, front: false }, { x: -0.9, z: -1.3, front: false }
];
const WR = 0.45, L = 0.95, HY = -0.15;
const wheelGeo = new THREE.CylinderGeometry(WR, WR, 0.38, 18).rotateZ(Math.PI / 2);
const hubGeo = new THREE.BoxGeometry(0.4, 0.14, 0.7);
for (const w of WHEELS) {
  w.yaw = new THREE.Group(); w.spinG = new THREE.Group();
  w.spinG.add(new THREE.Mesh(wheelGeo, mat(0x1b1b1b)));
  const hub = new THREE.Mesh(hubGeo, mat(0xb0b4b8)); w.spinG.add(hub);
  const hub2 = hub.clone(); hub2.rotation.x = Math.PI / 2; w.spinG.add(hub2);
  w.yaw.add(w.spinG); carGroup.add(w.yaw);
  w.spin = 0; w.dist = L; w.vf = 0;
}

// ======================= FIZIKA =======================
const G = 9.81, K = 17, C = 3.6, MU = 1.15, CS = 6;
const POWER = 1.7, BRAKE = 3.2, PREV = 1.0, VMAX = 36, VREV = 9, ROLL = 0.12;
const INERT = new V3(2.4, 2.6, 1.0);          // x (bólintás), y (kormányzás), z (bedőlés)
const car = { p: new V3(), v: new V3(), q: new Q(), wb: new V3(), steer: 0, trip: 0, flip: 0, speed: 0, fvel: 0 };
const input = { gas: false, brake: false, left: false, right: false };
let coins = +localStorage.getItem('terepjaro3d_coins') || 0, sessionCoins = 0;

function resetCar(x = 0, z = 0, yaw = 0) {
  car.p.set(x, height(x, z) + 1.5, z);
  car.v.set(0, 0, 0); car.wb.set(0, 0, 0);
  car.q.setFromAxisAngle(new V3(0, 1, 0), yaw);
  car.steer = 0; car.flip = 0;
}
resetCar();

const _up = new V3(), _fwd = new V3(), _H = new V3(), _P = new V3(), _rr = new V3(), _vP = new V3(), _nn = new V3(),
  _fd = new V3(), _sd = new V3(), _F = new V3(), _T = new V3(), _f = new V3(), _w = new V3(), _tmp = new V3(), _qi = new Q(), _dq = new Q();

function physics(dt) {
  const q = car.q;
  _up.set(0, 1, 0).applyQuaternion(q); _fwd.set(0, 0, 1).applyQuaternion(q);
  const upY = Math.max(0.35, _up.y);
  _F.set(0, -G, 0); _T.set(0, 0, 0);
  const maxSteer = 0.55 / (1 + Math.abs(car.fvel) / 14);
  const steerAngle = -car.steer * maxSteer;
  let grounded = 0;
  for (const w of WHEELS) {
    _H.set(w.x, HY, w.z).applyQuaternion(q).add(car.p);
    const gh = height(_H.x, _H.z);
    const dist = (_H.y - gh) / upY;
    w.dist = dist;
    const comp = L - dist;
    if (comp <= 0) continue;
    grounded++;
    _P.set(_H.x, gh, _H.z);
    const n = normalAt(_P.x, _P.z, _nn);
    _rr.copy(_P).sub(car.p);
    _w.copy(car.wb).applyQuaternion(q);                    // szögsebesség (világ)
    _vP.crossVectors(_w, _rr).add(car.v);
    const vn = _vP.dot(n);
    let Fn = K * Math.min(comp, L) - C * vn;
    Fn = clamp(Fn, 0, 70);
    // kerékirány
    _fd.copy(_fwd);
    if (w.front) _fd.applyAxisAngle(_up, steerAngle);
    _fd.addScaledVector(n, -_fd.dot(n)).normalize();
    _sd.crossVectors(n, _fd);
    const vf = _vP.dot(_fd), vs = _vP.dot(_sd);
    w.vf = vf;
    let fl;
    if (input.gas && !input.brake) fl = POWER * (1 - Math.max(0, vf) / VMAX);
    else if (input.brake && !input.gas) fl = vf > 0.8 ? -BRAKE * Math.min(1, vf / 3) : -PREV * (1 + vf / VREV);
    else fl = -vf * ROLL;
    let fs = -vs * CS;
    const lim = MU * Fn, mag = Math.hypot(fl, fs);
    if (mag > lim) { const k = lim / mag; fl *= k; fs *= k; }
    _f.set(0, 0, 0).addScaledVector(n, Fn).addScaledVector(_fd, fl).addScaledVector(_sd, fs);
    _F.add(_f);
    _T.add(_tmp.crossVectors(_rr, _f));
  }
  // légellenállás
  _F.addScaledVector(car.v, -0.006 * car.v.length());
  // mozgás
  car.v.addScaledVector(_F, dt);
  car.p.addScaledVector(car.v, dt);
  // forgás (test koordinátarendszerben)
  _qi.copy(q).invert();
  _T.applyQuaternion(_qi);
  car.wb.x += _T.x / INERT.x * dt; car.wb.y += _T.y / INERT.y * dt; car.wb.z += _T.z / INERT.z * dt;
  car.wb.multiplyScalar(1 - 0.5 * dt);
  car.wb.clampLength(0, 6);
  _w.copy(car.wb).applyQuaternion(q);
  const ang = _w.length() * dt;
  if (ang > 1e-9) { _dq.setFromAxisAngle(_w.normalize(), ang); q.premultiply(_dq).normalize(); }
  // levegőben: vezérelhető dőlés
  if (!grounded) {
    const t = (input.gas ? 1 : 0) - (input.brake ? 1 : 0);
    car.wb.x += -t * 3 * dt;
  }
  // csúszás/ütközés a fákkal, sziklákkal
  const ccx = Math.floor(car.p.x / CH), ccz = Math.floor(car.p.z / CH);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const ch = chunks.get((ccx + dx) + ',' + (ccz + dz)); if (!ch) continue;
    for (const o of ch.colliders) {
      const ox = car.p.x - o.x, oz = car.p.z - o.z, d = Math.hypot(ox, oz), R = o.r + 1.25;
      if (d < R && d > 1e-4) {
        const nx = ox / d, nz = oz / d;
        car.p.x += nx * (R - d); car.p.z += nz * (R - d);
        const vn = car.v.x * nx + car.v.z * nz;
        if (vn < 0) { car.v.x -= vn * nx * 1.3; car.v.z -= vn * nz * 1.3; car.v.multiplyScalar(0.985); }
      }
    }
  }
  car.fvel = car.v.dot(_fwd);
  car.speed = car.v.length();
  car.trip += Math.hypot(car.v.x, car.v.z) * dt;
  return grounded;
}

// ======================= KAMERA, HUD =======================
let camYaw = 0, camMode = 0, camPos = new V3(), camInit = false;
function updateCamera(dt) {
  const fwd = _tmp.set(0, 0, 1).applyQuaternion(car.q);
  const carYaw = Math.atan2(fwd.x, fwd.z);
  cabin.visible = camMode === 0;
  if (camMode === 1) {                                // motorháztető / vezetőülés
    const p = _H.set(0, 0.85, 0.5).applyQuaternion(car.q).add(car.p);
    camera.position.copy(p);
    camera.quaternion.copy(car.q).multiply(new Q().setFromAxisAngle(new V3(0, 1, 0), Math.PI));
    return;
  }
  let d = carYaw - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  camYaw += d * Math.min(1, dt * 3);
  const dist = 8.5 + Math.min(car.speed, 30) * 0.08;
  const target = new V3(car.p.x - Math.sin(camYaw) * dist, 0, car.p.z - Math.cos(camYaw) * dist);
  target.y = Math.max(car.p.y + 3.3, height(target.x, target.z) + 2.0);
  if (!camInit) { camPos.copy(target); camInit = true; }
  camPos.lerp(target, Math.min(1, dt * 7));
  camera.position.copy(camPos);
  camera.lookAt(car.p.x + Math.sin(camYaw) * 3, car.p.y + 1.2, car.p.z + Math.cos(camYaw) * 3);
}
function syncModel(dt) {
  carGroup.position.copy(car.p); carGroup.quaternion.copy(car.q);
  const maxSteer = 0.55 / (1 + Math.abs(car.fvel) / 14);
  for (const w of WHEELS) {
    const ext = Math.min(w.dist, L) - WR;
    w.yaw.position.set(w.x, HY - ext, w.z);
    w.yaw.rotation.y = w.front ? -car.steer * maxSteer : 0;
    w.spin += (w.vf / WR) * dt;
    w.spinG.rotation.x = w.spin;
  }
  // árnyék a talajon
  const sh = shadow;
  sh.position.set(car.p.x, height(car.p.x, car.p.z) + 0.06, car.p.z);
  const n = normalAt(car.p.x, car.p.z, _nn);
  sh.quaternion.setFromUnitVectors(new V3(0, 0, 1), n);
  const fwd = _tmp.set(0, 0, 1).applyQuaternion(car.q);
  sh.rotateZ(-Math.atan2(fwd.x, fwd.z) + Math.atan2(n.x, n.z) * 0);
}
const hudSpd = $('spd'), hudCoins = $('coins'), hudTrip = $('trip');
let hudT = 0;
function updateHud(dt) {
  hudT += dt; if (hudT < 0.1) return; hudT = 0;
  hudSpd.textContent = Math.round(Math.abs(car.fvel) * 3.6);
  hudCoins.textContent = sessionCoins;
  hudTrip.textContent = Math.round(car.trip);
}

// ======================= HANG =======================
let audio = null, muted = false;
function startAudio() {
  if (audio) return;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ac.createOscillator(), osc2 = ac.createOscillator(), lp = ac.createBiquadFilter(), gain = ac.createGain();
    osc.type = 'sawtooth'; osc2.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 500; gain.gain.value = 0;
    osc.connect(lp); osc2.connect(lp); lp.connect(gain); gain.connect(ac.destination); osc.start(); osc2.start();
    audio = { ac, osc, osc2, gain, lp };
  } catch (e) { audio = null; }
}
function updateAudio() {
  if (!audio) return;
  const th = input.gas ? 1 : 0, f = 38 + Math.abs(car.fvel) * 3.2 + th * 18;
  audio.osc.frequency.value = f; audio.osc2.frequency.value = f * 0.5;
  audio.lp.frequency.value = 350 + th * 350;
  audio.gain.gain.value = muted || mode !== 'play' ? 0 : 0.05 + th * 0.04;
}

// ======================= FŐ CIKLUS =======================
let mode = 'menu', last = 0, acc = 0, t = 0;
updateChunks(0, 0, 99);
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts; t += dt;
  const target = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  car.steer += (target - car.steer) * Math.min(1, dt * 7);
  if (mode === 'play') {
    acc += dt; const h = 1 / 120;
    while (acc >= h) { physics(h); acc -= h; }
    // felborulás utáni automatikus visszaállítás
    _up.set(0, 1, 0).applyQuaternion(car.q);
    if (_up.y < 0.2 && car.speed < 3) { car.flip += dt; if (car.flip > 2.5) flipUpright(); } else car.flip = 0;
    if (!isFinite(car.p.x + car.p.y + car.p.z)) resetCar();
    // érmék
    const ccx = Math.floor(car.p.x / CH), ccz = Math.floor(car.p.z / CH);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ch = chunks.get((ccx + dx) + ',' + (ccz + dz)); if (!ch) continue;
      for (const c of ch.coins) if (!c.got && c.mesh.position.distanceTo(car.p) < 2.6) {
        c.got = true; c.mesh.visible = false; taken.add(c.id); sessionCoins++; coins++;
        localStorage.setItem('terepjaro3d_coins', coins);
      }
    }
  }
  updateChunks(car.p.x, car.p.z, 2);
  for (const ch of chunks.values()) for (const c of ch.coins) if (!c.got) c.mesh.rotation.y = t * 2.5;
  syncModel(dt);
  updateCamera(dt);
  sky.position.copy(camera.position);
  updateHud(dt); updateAudio();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function flipUpright() {
  const fwd = _tmp.set(0, 0, 1).applyQuaternion(car.q), yaw = Math.atan2(fwd.x, fwd.z);
  const x = car.p.x, z = car.p.z;
  resetCar(x, z, yaw); car.p.y = height(x, z) + 2.2;
}
requestAnimationFrame(frame);

// ======================= BEMENET =======================
function bind(id, key) {
  const el = $(id);
  const on = e => { e.preventDefault(); input[key] = true; el.classList.add('on'); };
  const off = e => { e.preventDefault(); input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, off));
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bind('gas', 'gas'); bind('brake', 'brake'); bind('left', 'left'); bind('right', 'right');
const keyMap = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
addEventListener('keydown', e => {
  const k = keyMap[e.code]; if (k) { input[k] = true; e.preventDefault(); }
  if (e.code === 'KeyC') camMode ^= 1;
  if (e.code === 'KeyR' && mode === 'play') flipUpright();
});
addEventListener('keyup', e => { const k = keyMap[e.code]; if (k) { input[k] = false; e.preventDefault(); } });
const tap = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); fn(); });
tap('cam', () => { camMode ^= 1; });
tap('flip', () => { if (mode === 'play') flipUpright(); });
tap('snd', () => { muted = !muted; $('snd').textContent = muted ? '🔇' : '🔊'; });

$('stats').textContent = coins ? `Összegyűjtött érmék: ${coins}` : '';
$('start').addEventListener('click', () => {
  mode = 'play'; startAudio(); if (audio) audio.ac.resume();
  $('overlay').classList.add('hide');
  if (document.documentElement.requestFullscreen && matchMedia('(pointer:coarse)').matches)
    document.documentElement.requestFullscreen().catch(() => {});
  if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
});
window.__game = { car, input, height, chunks, get mode() { return mode; }, set mode(v) { mode = v; }, WHEELS, set camMode(v) { camMode = v; } };
