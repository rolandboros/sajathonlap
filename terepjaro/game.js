'use strict';
(() => {
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
}
addEventListener('resize', resize); resize();

// ---------- terep ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function ground(x) {
  const s = clamp((x - 250) / 900, 0, 1);
  const d = clamp(x / 14000, 0, 0.9);
  const h = Math.sin(x * 0.0030) * 55 + Math.sin(x * 0.0077 + 1.3) * 28 + Math.sin(x * 0.0171 + 0.4) * 9;
  return 500 - h * s * (0.5 + d);
}
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

// ---------- jármű ----------
const WR = 17;                       // keréksugár
const WHEELS = [{ lx: -38, ly: 14 }, { lx: 38, ly: 14 }];
const HEADS = [{ lx: 8, ly: -32 }, { lx: -30, ly: -14 }];
const G = 900, K = 95, C = 13, MU = 1.3, POWER = 540, VMAX = 560, VREV = 260, INERTIA = 1900;

const best = () => +localStorage.getItem('terepjaro_best') || 0;
const wallet = () => +localStorage.getItem('terepjaro_coins') || 0;

let S = null;
function reset() {
  S = {
    mode: 'menu', x: 100, y: ground(100) - 40, vx: 0, vy: 0, a: 0, w: 0,
    fuel: 100, coins: 0, maxX: 100, taken: new Set(), spin: [0, 0], pen: [0, 0],
    cam: { x: 0, y: 0 }, idle: 0, grounded: false, t: 0
  };
  S.cam.x = S.x - 150; S.cam.y = S.y - 200;
}
reset();

const input = { gas: false, brake: false };

function step(dt) {
  const u = (input.gas ? 1 : 0) - (input.brake ? 1 : 0);
  const canDrive = S.fuel > 0;
  const cs = Math.cos(S.a), sn = Math.sin(S.a);
  let fx = 0, fy = G, torque = 0, contacts = 0;

  for (let i = 0; i < 2; i++) {
    const wl = WHEELS[i];
    const rx0 = wl.lx * cs - wl.ly * sn, ry0 = wl.lx * sn + wl.ly * cs;
    const rx = rx0, ry = ry0 + WR;                 // érintkezési pont a test közepéhez képest
    const px = S.x + rx, py = S.y + ry;
    const ty = ground(px);
    const slope = (ground(px + 1) - ground(px - 1)) / 2;
    const len = Math.hypot(slope, 1);
    const nx = slope / len, ny = -1 / len, tx = 1 / len, ty_ = slope / len;
    const pen = py - ty;
    S.pen[i] = clamp(pen, 0, 12);
    if (pen <= 0) continue;
    contacts++;
    const vpx = S.vx - S.w * ry, vpy = S.vy + S.w * rx;
    const vn = vpx * nx + vpy * ny, vt = vpx * tx + vpy * ty_;
    const Fn = Math.max(0, K * Math.min(pen, 30) - C * vn);
    let ft;
    if (u !== 0 && canDrive) {
      const vmax = u > 0 ? VMAX : VREV;
      ft = u * POWER * (1 - (u * vt) / vmax);
      if (u * vt > vmax) ft = Math.max(ft, -200);
    } else ft = -vt * 1.6;
    ft = clamp(ft, -MU * Fn, MU * Fn);
    const Fx = Fn * nx + ft * tx, Fy = Fn * ny + ft * ty_;
    fx += Fx; fy += Fy;
    torque += rx * Fy - ry * Fx;
    torque += ft * ty_ * 0;                         // (tartalék)
    // a hajtóerő nyomatékát csökkentjük, hogy ne bukjon fel túl könnyen
    torque -= (rx * (ft * ty_) - ry * (ft * tx)) * 0.7;
    S.spin[i] += vt / WR * dt;
  }
  S.grounded = contacts > 0;
  if (!S.grounded && canDrive) torque += (u > 0 ? -1 : u < 0 ? 1 : 0) * 4200;   // légi dőlés
  if (!S.grounded) S.w *= 1 - 0.6 * dt;

  S.vx += fx * dt; S.vy += fy * dt; S.w += (torque / INERTIA) * dt;
  S.w = clamp(S.w, -7, 7);
  S.vx = clamp(S.vx, -900, 900); S.vy = clamp(S.vy, -1400, 1400);
  S.x += S.vx * dt; S.y += S.vy * dt; S.a += S.w * dt;
  if (S.x < 40) { S.x = 40; S.vx = Math.max(0, S.vx); }

  // üzemanyag
  if (u > 0 && canDrive) S.fuel = Math.max(0, S.fuel - 2.2 * dt);
  else if (u < 0 && canDrive) S.fuel = Math.max(0, S.fuel - 1.0 * dt);
  else S.fuel = Math.max(0, S.fuel - 0.12 * dt);

  // fej érintkezés = baleset
  for (const h of HEADS) {
    const hx = S.x + h.lx * cs - h.ly * sn, hy = S.y + h.lx * sn + h.ly * cs;
    if (hy > ground(hx) - 2) { return gameOver('Felborultál!'); }
  }
  S.maxX = Math.max(S.maxX, S.x);
  if (S.y > 3000) return gameOver('Lezuhantál!');
}

// ---------- tárgyak ----------
const CELL = 170;
function pickupAt(i) {
  const r = hash(i);
  if (i < 4) return null;
  if (r < 0.10) return { type: 'fuel', x: i * CELL + hash(i + .5) * 60 };
  if (r < 0.62) return { type: 'coin', x: i * CELL + hash(i + .7) * 80 };
  return null;
}
function collect() {
  const i0 = Math.floor((S.x - 60) / CELL), i1 = Math.floor((S.x + 60) / CELL);
  for (let i = i0; i <= i1; i++) {
    if (S.taken.has(i)) continue;
    const p = pickupAt(i); if (!p) continue;
    const py = ground(p.x) - 42;
    if (Math.hypot(p.x - S.x, py - S.y) < 42) {
      S.taken.add(i);
      if (p.type === 'fuel') S.fuel = Math.min(100, S.fuel + 45);
      else { S.coins++; localStorage.setItem('terepjaro_coins', wallet() + 1); }
    }
  }
}

function dist() { return Math.max(0, Math.floor((S.maxX - 100) / 20)); }

function gameOver(reason) {
  if (S.mode !== 'play') return;
  S.mode = 'over';
  const d = dist(), b = best();
  if (d > b) localStorage.setItem('terepjaro_best', d);
  $('title').textContent = reason;
  $('msg').innerHTML = `Megtett távolság: <b>${d} m</b> · érmék: <b>${S.coins}</b>`;
  $('stats').textContent = `Rekord: ${Math.max(d, b)} m · Összes érme: ${wallet()}`;
  $('start').textContent = 'Újra';
  setTimeout(() => $('overlay').classList.remove('hide'), 700);
}

// ---------- rajzolás ----------
function drawWorld() {
  const zoom = H / 430;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#6cb7e8'); g.addColorStop(0.7, '#cfe9f5'); g.addColorStop(1, '#f2e7c4');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  // távoli hegyek
  for (let layer = 0; layer < 2; layer++) {
    const par = layer ? 0.35 : 0.15;
    ctx.fillStyle = layer ? '#8aa98f' : '#a7bfb0';
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let sx = 0; sx <= W + 20; sx += 20) {
      const wx = sx / zoom + S.cam.x * par;
      const hh = (Math.sin(wx * 0.004 + layer * 2) * 50 + Math.sin(wx * 0.011) * 20 + 120) * zoom;
      ctx.lineTo(sx, H * (layer ? 0.62 : 0.5) - hh * 0.6 + 30 * zoom);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }

  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-S.cam.x, -S.cam.y);
  const x0 = S.cam.x - 20, x1 = S.cam.x + W / zoom + 20;

  // dísz: fák, sziklák
  for (let i = Math.floor(x0 / 90); i <= Math.floor(x1 / 90); i++) {
    const r = hash(i * 3.3);
    if (r < 0.35) {
      const x = i * 90 + r * 80, y = ground(x);
      ctx.fillStyle = '#5a3d27'; ctx.fillRect(x - 3, y - 34, 6, 36);
      ctx.fillStyle = '#2f6d3a'; ctx.beginPath();
      ctx.moveTo(x, y - 78); ctx.lineTo(x + 20, y - 24); ctx.lineTo(x - 20, y - 24); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y - 58); ctx.lineTo(x + 24, y - 10); ctx.lineTo(x - 24, y - 10); ctx.fill();
    } else if (r > 0.88) {
      const x = i * 90 + r * 60, y = ground(x);
      ctx.fillStyle = '#7b7b78'; ctx.beginPath(); ctx.ellipse(x, y - 4, 16, 11, 0, Math.PI, 0); ctx.fill();
    }
  }

  // talaj
  ctx.beginPath(); ctx.moveTo(x0, ground(x0) );
  for (let x = x0; x <= x1; x += 8) ctx.lineTo(x, ground(x));
  ctx.lineTo(x1, S.cam.y + H / zoom + 50); ctx.lineTo(x0, S.cam.y + H / zoom + 50); ctx.closePath();
  const gg = ctx.createLinearGradient(0, S.cam.y, 0, S.cam.y + H / zoom);
  gg.addColorStop(0, '#8a5a34'); gg.addColorStop(1, '#4a2f1b');
  ctx.fillStyle = gg; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x0, ground(x0));
  for (let x = x0; x <= x1; x += 8) ctx.lineTo(x, ground(x));
  ctx.strokeStyle = '#4fa24a'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();

  // tárgyak
  const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL);
  for (let i = i0; i <= i1; i++) {
    if (S.taken.has(i)) continue;
    const p = pickupAt(i); if (!p) continue;
    const y = ground(p.x) - 42 + Math.sin(S.t * 3 + i) * 3;
    if (p.type === 'coin') {
      ctx.fillStyle = '#f7c531'; ctx.strokeStyle = '#b78b0e'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, y, 10, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#b78b0e'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('$', p.x, y + 4);
    } else {
      ctx.fillStyle = '#d33'; ctx.fillRect(p.x - 10, y - 13, 20, 26);
      ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 6, y - 6, 12, 5);
      ctx.fillStyle = '#933'; ctx.fillRect(p.x - 4, y - 18, 8, 6);
    }
  }

  drawTruck();
  ctx.restore();
}

function drawTruck() {
  ctx.save();
  ctx.translate(S.x, S.y); ctx.rotate(S.a);
  // kerekek
  for (let i = 0; i < 2; i++) {
    const wl = WHEELS[i];
    ctx.save(); ctx.translate(wl.lx, wl.ly - S.pen[i] * 0.8); ctx.rotate(S.spin[i]);
    ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(0, 0, WR, 0, 7); ctx.fill();
    ctx.fillStyle = '#9aa0a6'; ctx.beginPath(); ctx.arc(0, 0, WR * 0.55, 0, 7); ctx.fill();
    ctx.strokeStyle = '#555'; ctx.lineWidth = 3;
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(k * 1.571) * WR * 0.5, Math.sin(k * 1.571) * WR * 0.5); ctx.stroke(); }
    ctx.strokeStyle = '#333'; ctx.lineWidth = 3;
    for (let k = 0; k < 8; k++) { const q = k * 0.785; ctx.beginPath(); ctx.moveTo(Math.cos(q) * WR, Math.sin(q) * WR); ctx.lineTo(Math.cos(q) * (WR + 2), Math.sin(q) * (WR + 2)); ctx.stroke(); }
    ctx.restore();
  }
  // karosszéria
  ctx.fillStyle = '#c0392b';
  ctx.beginPath(); ctx.roundRect(-56, -14, 112, 30, 6); ctx.fill();
  ctx.fillStyle = '#a93226';
  ctx.beginPath(); ctx.moveTo(-6, -14); ctx.lineTo(4, -34); ctx.lineTo(34, -34); ctx.lineTo(48, -14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#bfe3f2';
  ctx.beginPath(); ctx.moveTo(2, -16); ctx.lineTo(8, -30); ctx.lineTo(30, -30); ctx.lineTo(40, -16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#222'; ctx.fillRect(-56, -14, 40, 6);                 // platóperem
  ctx.fillStyle = '#ffe9a8'; ctx.fillRect(52, -8, 5, 8);                  // fényszóró
  ctx.restore();
}

function hud() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(10, 10, 190, 66); ctx.fillRect(W - 160, 10, 150, 34);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(dist() + ' m', 20, 34);
  ctx.font = '13px sans-serif'; ctx.fillText('Rekord: ' + Math.max(best(), dist()) + ' m', 20, 54);
  ctx.fillStyle = '#444'; ctx.fillRect(20, 60, 170, 8);
  ctx.fillStyle = S.fuel < 20 ? '#e53' : '#4c4'; ctx.fillRect(20, 60, 170 * S.fuel / 100, 8);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('🪙 ' + S.coins, W - 20, 33);
}

// ---------- fő ciklus ----------
let last = 0, acc = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
  S.t += dt;
  if (S.mode === 'play') {
    acc += dt;
    const h = 1 / 240;
    while (acc >= h && S.mode === 'play') { step(h); acc -= h; }
    collect();
    // elfogyott az üzemanyag és megállt
    if (S.fuel <= 0 && Math.hypot(S.vx, S.vy) < 15) { S.idle += dt; if (S.idle > 1.5) gameOver('Elfogyott az üzemanyag!'); }
    else S.idle = 0;
  }
  const zoom = H / 430;
  const tx = S.x - W / zoom * 0.32 + clamp(S.vx, 0, 600) * 0.18, ty = S.y - H / zoom * 0.58;
  S.cam.x += (tx - S.cam.x) * Math.min(1, dt * 6);
  S.cam.y += (ty - S.cam.y) * Math.min(1, dt * 3);
  drawWorld();
  if (S.mode !== 'menu') hud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- bemenet ----------
function bindPedal(el, key) {
  const on = e => { e.preventDefault(); input[key] = true; el.classList.add('on'); };
  const off = e => { e.preventDefault(); input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => el.addEventListener(n, off));
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bindPedal($('gas'), 'gas'); bindPedal($('brake'), 'brake');
const keyMap = { ArrowRight: 'gas', KeyD: 'gas', ArrowLeft: 'brake', KeyA: 'brake' };
addEventListener('keydown', e => { const k = keyMap[e.code]; if (k) { input[k] = true; e.preventDefault(); } });
addEventListener('keyup', e => { const k = keyMap[e.code]; if (k) { input[k] = false; e.preventDefault(); } });

$('stats').textContent = best() ? `Rekord: ${best()} m · Összes érme: ${wallet()}` : '';
$('start').addEventListener('click', () => {
  reset(); S.mode = 'play'; acc = 0;
  $('overlay').classList.add('hide');
  if (document.documentElement.requestFullscreen && matchMedia('(pointer:coarse)').matches)
    document.documentElement.requestFullscreen().catch(() => {});
  if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
});
window.__game = { get S() { return S; }, input, ground };
})();
