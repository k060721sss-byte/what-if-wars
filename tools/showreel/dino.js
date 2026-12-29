// 릴스 "공룡이 멸종한 진짜 이유" 장면표. 촬영: LIST=dino.js OUT=/tmp/dino node tools/showreel/shoot.mjs → dino.py 로 합성
import { freezeDead, chill } from '../../src/core/Frost.js';
import { STAND } from '../../src/units/trexArt.js';
import * as FX from '../../src/fx/effects.js';
import { mist, chips, frostRing } from '../../src/fx/frost.js';
import { log } from './sfxrec.js';
import { MG } from './dino-mg.js';
import * as M3 from './dino3d.js';
const cl = (k) => Math.max(0, Math.min(1, k)), lerp = (a, b, k) => a + (b - a) * cl(k), sm = (k) => { k = cl(k); return k * k * (3 - 2 * k); }, out = (k) => 1 - (1 - cl(k)) ** 3;
const TAU = Math.PI * 2, at = (o) => ({ ...STAND, ...o }), say = (name, gain = 1) => log.push({ t: globalThis.__vt || 0, name, gain, x: 1500 });
const POSE = {
  prowl: at({ pitch: -6, hy: -.05, tail: 6, curl: .8, neck: 22, reach: .06, head: -7, jaw: 7, arm: 6 }),
  coil: at({ pitch: -13, hy: -.13, tail: 6, curl: 1, neck: 18, reach: -.06, head: -22, jaw: 6, Nx: -.2, Fx: .34 }),
  roar: at({ pitch: 9, hy: -.05, tail: 1, curl: 2, neck: 38, reach: .16, head: 10, jaw: 54, arm: 36, Nx: -.24, Fx: .38 }),
  up: at({ pitch: 13, hy: -.12, tail: -4, curl: 1, neck: 66, reach: -.02, head: 40, jaw: 20, arm: 42, Nx: -.2, Fx: .32 }),
  cower: at({ pitch: 3, hy: -.3, tail: -2, curl: 0, neck: 54, reach: -.2, head: 42, jaw: 15, arm: 58, Nx: -.24, Fx: .3 }),
  duck: at({ pitch: -9, hy: -.44, tail: 3, curl: -1, neck: -2, reach: -.24, head: -16, jaw: 2, arm: 74, Nx: -.2, Fx: .34 }),
  peek: at({ pitch: -5, hy: -.34, tail: 2, curl: 0, neck: 20, reach: -.16, head: -12, jaw: 5, arm: 64, Nx: -.2, Fx: .34 }),
  gape: at({ pitch: 6, hy: -.12, tail: 0, curl: 1, neck: 46, reach: -.06, head: -4, jaw: 24, arm: 44, Nx: -.2, Fx: .32 }),
  low: at({ pitch: -13, hy: -.13, tail: 6, curl: 1, neck: 18, reach: -.06, head: -24, jaw: 4, Nx: -.2, Fx: .34 }),
  huh: at({ pitch: -10, hy: -.06, tail: 6, curl: 1, neck: 12, reach: .1, head: -26, jaw: 0, arm: 8 }),
};
// 싸우지 않고 연기만 하는 티라노. acts: [[시각, 자세, 속도, {scared, shake, a(보는 각도), walk}]]
const act = (u, acts) => {
  const cur = { ...POSE.prowl }; let t = -1 / 60, k = -1, A = acts[0], first = true;
  u.act = (T) => { t = T; }; u.pose = { to: () => cur };
  u.update = (dt) => {
    t += dt; u.prevX = u.x; u.prevY = u.y; u.time += dt; u.state = 'acting'; u.atk = null; u.target = null;
    while (k + 1 < acts.length && t >= acts[k + 1][0]) A = acts[++k];
    const o = A[3] || {}, g = POSE[A[1]]; for (const i in cur) cur[i] = first ? g[i] : cur[i] + (g[i] - cur[i]) * Math.min(1, dt * A[2]);
    const a = o.a ?? 0.3, dir = u.facing > 0 ? a : Math.PI - a; if (first) { u.base.a = u.base.t = dir; u.base.f = u.facing; } u.look(dt, dir); first = false;
    u.scared = o.scared === 1 ? 'fear' : o.scared || ''; u.mv = o.walk ? 1 : 0; if (o.walk) { u.x += (o.walk[0] || 0) * dt; u.y += (o.walk[1] || 0) * dt; u.phase += dt * (o.walk[2] || 1.4); }
    u.computePose(dt);
    if (o.shake) { const s = Math.sin(u.time * 53 + u.id) * o.shake; u.P.yaw += s * 3; u.P.jaw += Math.sin(u.time * 61 + u.id) * o.shake * 2.2; u.P.neck += s * 1.2; u.P.arm += s * 6; }
  };
};
const rex = (w, x, y, f, acts, scale) => { const u = w.spawn('trex', x, y, 0); u.facing = f; if (scale) u.H = u.def.height * scale; act(u, acts); return u; };
const scr = (c, W, H, x, y) => [(x - c.x) * c.z + W / 2, (y - c.y) * c.z + H / 2];
const head = (u) => { const m = u.mouth, H = u.H, q = u.view.p((m.x - .25) * H, -(m.h + .28) * H, m.s * H); return [u.x + q.x, u.y + q.y]; };
// 식은땀
const sweat = (ctx, u, c, W, H, t) => { const [hx, hy] = head(u); for (let i = 0; i < 3; i++) { const k = (t * 1.5 + i / 3 + u.id * .37) % 1, d = u.facing, [x, y] = scr(c, W, H, hx - d * (6 + i * 9 + k * 12), hy - 6 + i * 5 - Math.sin(k * Math.PI) * 10 + k * k * 18), r = 2.6 * c.z * (1 - k * .5);
  ctx.globalAlpha = 1 - k * k; ctx.beginPath(); ctx.moveTo(x + d * r * .3, y - r * 2); ctx.quadraticCurveTo(x + r * 1.3, y, x, y + r); ctx.quadraticCurveTo(x - r * 1.3, y, x + d * r * .3, y - r * 2); ctx.fillStyle = '#a9dcf2'; ctx.fill(); ctx.lineWidth = .7 * c.z; ctx.strokeStyle = '#2a2524'; ctx.stroke(); } ctx.globalAlpha = 1; };
// 땅에 닿는 순간의 폭발: 번쩍 → 뭉게뭉게 불덩이 + 바닥 충격파 + 튀는 돌
const HIT = 2.5, rn = (i, n) => { const x = Math.sin(i * 91.7 + n * 47.3) * 43758.5; return x - Math.floor(x); };
const blast = (ctx, W, H, q) => {
  const X = 540, Y = 1240, e = out(q / .5), R = 150 + 900 * e, blob = (r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X, Y, r * .82, 0, TAU); ctx.fill(); for (let i = 0; i < 15; i++) { const a = i / 15 * TAU + q * .5, b = .74 + rn(i, 1) * .16, s = r * (.2 + rn(i, 2) * .13); ctx.beginPath(); ctx.arc(X + Math.cos(a) * r * b, Y + Math.sin(a) * r * b, s, 0, TAU); ctx.fill(); } };
  ctx.save();
  for (const [d, w, col] of [[0, 34, '#fff3cf'], [.05, 18, '#ffb347']]) { const s = out((q - d) / .4); if (s > 0) { ctx.globalAlpha = 1 - s * .7; ctx.lineWidth = w * (1 - s * .6); ctx.strokeStyle = col; ctx.beginPath(); ctx.ellipse(X, 1290, 200 + 1100 * s, 70 + 420 * s, 0, 0, TAU); ctx.stroke(); } } ctx.globalAlpha = 1;
  blob(R + 14, '#221a1a'); blob(R, '#d9431a'); blob(R * .86, '#ff7f22'); blob(R * .68, '#ffc648'); blob(R * .46, '#fff4d2');
  for (let i = 0; i < 26; i++) { const a = rn(i, 3) * TAU, v = 500 + rn(i, 4) * 1100, d = 90 + v * out(q / .7), x = X + Math.cos(a) * d, y = Y + Math.sin(a) * d * .9 + 900 * q * q, s = 16 + rn(i, 5) * 38; ctx.save(); ctx.translate(x, y); ctx.rotate(a + q * (8 * rn(i, 6) - 4) * 2); ctx.beginPath(); for (let j = 0; j < 6; j++) { const b = j / 6 * TAU, r = s * (.75 + .4 * rn(i * 7 + j, 7)); ctx.lineTo(Math.cos(b) * r, Math.sin(b) * r); } ctx.closePath(); ctx.fillStyle = i % 3 ? '#5b4338' : '#ff9a33'; ctx.fill(); ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.strokeStyle = '#221a1a'; ctx.stroke(); ctx.restore(); }
  ctx.restore(); if (q < .034) white(ctx, W, H, .85);
};
const tint = (ctx, W, H, k, c = '#7a2408') => { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = k; ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.restore(); };
const white = (ctx, W, H, k, c = '#fffdf6') => { if (k > 0) { ctx.globalAlpha = cl(k); ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; } };
// ── 후반부 배경 ──
const WAVE = 6.35, HERD2 = [[1230, 1235], [1500, 1215], [1770, 1230], [1160, 1080], [1420, 1055], [1700, 1070], [1880, 1130], [1240, 910], [1540, 895], [1810, 900], [1120, 760], [1410, 745], [1700, 740], [1260, 1665], [1530, 1690], [1790, 1660], [1140, 1800], [1430, 1840], [1720, 1830], [1900, 1740], [1230, 1980], [1540, 1995], [1840, 1970], [1360, 2140], [1690, 2130]];
// 그을린 땅·불씨 금·불길, 그 위로 번지는 얼음 바닥
const flameP = (g, r) => { g.beginPath(); g.moveTo(0, -r * 2.3); g.quadraticCurveTo(r * 1.1, -r * .9, r * .8, -r * .25); g.quadraticCurveTo(r * .5, r * .3, 0, r * .3); g.quadraticCurveTo(-r * .5, r * .3, -r * .8, -r * .25); g.quadraticCurveTo(-r, -r, 0, -r * 2.3); };
const scorch = (w, o) => { const FIRE = [[1405, 1290], [1590, 1265], [1330, 1610], [1640, 1625], [1470, 1660], [1560, 1735], [1385, 1735], [1700, 1300], [1300, 1310], [1510, 1330]], R = (x, y) => Math.hypot(x - 1500, (y - 1500) / .85);
  w.particles.spawn({ kind: 'custom', x: 1500, y: 1500, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => {
    const X = 1500, Y = 1537; if (o.t < 5) for (let i = 0; i < 11; i++) { let a = i / 11 * TAU + rn(i, 20) * .4; if (Math.sin(a) < -.35) continue; let x = X + Math.cos(a) * 60, y = Y + Math.sin(a) * 26; const P = [[x, y]]; for (let j = 0; j < 5; j++) { a += (rn(i * 9 + j, 21) - .5) * 1.1; x += Math.cos(a) * 38; y += Math.sin(a) * 26; P.push([x, y]); } for (const [lw, c] of [[8, '#5a4334'], [4, '#ff7a22']]) { g.lineCap = 'round'; for (let j = 1; j < P.length; j++) { g.beginPath(); g.moveTo(...P[j - 1]); g.lineTo(...P[j]); g.lineWidth = lw * (1 - j / 6.5); g.strokeStyle = c; g.stroke(); } } }
    if (o.ice > 0) { const path = (r) => { g.beginPath(); for (let i = 0; i < 90; i++) { const a = i / 90 * TAU, q = r * (1 + .07 * Math.sin(i * 7.3) + .05 * Math.sin(i * 2.9)); g.lineTo(1500 + Math.cos(a) * q, 1510 + Math.sin(a) * q * .85); } g.closePath(); }; path(o.ice + 9); g.fillStyle = '#7fc4e2'; g.fill(); path(o.ice); g.fillStyle = '#d6effa'; g.fill();
      g.save(); g.clip(); g.lineCap = 'round'; for (let i = 0; i < 150; i++) { const x = 900 + rn(i, 22) * 1200, y = 600 + rn(i, 23) * 1750, l = 30 + rn(i, 24) * 90, m = i % 3; g.beginPath(); if (m) { g.moveTo(x, y); g.lineTo(x + l, y - l * .35); g.lineWidth = m === 1 ? 5 : 2; g.strokeStyle = '#f7fdff'; } else { g.moveTo(x, y); g.lineTo(x + l * .5, y + l * .16); g.lineTo(x + l * .8, y - l * .1); g.lineTo(x + l * 1.2, y + l * .12); g.lineWidth = 1.8; g.strokeStyle = '#9ed3ea'; } g.stroke(); } g.restore(); } } });
  FIRE.forEach(([x, y], i) => w.particles.spawn({ kind: 'custom', x, y, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => { if (o.ice > R(x, y)) return; const f = o.t * 9 + i * 2, r = 13 + rn(i, 25) * 8; g.save(); g.translate(x, y); g.fillStyle = 'rgba(60,35,22,.35)'; g.beginPath(); g.ellipse(0, 2, r * 1.6, r * .5, 0, 0, TAU); g.fill(); g.transform(1, 0, Math.sin(f) * .14, 1, 0, 0); g.scale(1 + Math.sin(f * 1.3) * .06, 1 + Math.sin(f * 1.7) * .13); g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#2a1c18'; const TG = [[-.85, .62, 0], [.9, .7, 2], [0, 1, 4]], each = (fn) => TG.forEach(([dx, k, ph]) => { g.save(); g.translate(dx * r, 0); g.scale(k, k * (1 + .22 * Math.sin(f * 1.4 + ph))); fn(); g.restore(); }); each(() => { flameP(g, r); g.stroke(); }); for (const [k, c] of [[1, '#e4481d'], [.7, '#ff9230'], [.4, '#ffdf7a']]) each(() => { flameP(g, r * k); g.fillStyle = c; g.fill(); }); g.restore(); } })); };
// 땅에서 솟는 얼음 기둥
const spikes = (w, x, y, k, layer, seed) => w.particles.spawn({ kind: 'custom', x, y, z: 0, size: 1, maxLife: 1e9, layer, drawFn: (g, p) => { const n = 7, L = [...Array(n).keys()].sort((a, b) => Math.abs(b - 3) - Math.abs(a - 3)); for (const i of L) { const q = out((p.life - Math.abs(i - 3) * .025) / .14), over = 1 + .25 * Math.exp(-p.life * 9), h = (105 - Math.abs(i - 3) * 20 + rn(seed + i, 30) * 34) * k * q * over, b = (13 + rn(seed + i, 31) * 7) * k, A = (i - 3) * .27 + (rn(seed + i, 32) - .5) * .12; if (h < 2) continue; g.save(); g.translate(x + (i - 3) * 17 * k, y + 4 * k); g.rotate(A); g.beginPath(); g.moveTo(-b, 0); g.lineTo(-b * .8, -h * .72); g.lineTo(b * .1, -h); g.lineTo(b * .9, -h * .66); g.lineTo(b, 0); g.closePath(); g.lineWidth = 3.4 * Math.max(.7, k); g.lineJoin = 'round'; g.strokeStyle = '#2b4b5c'; g.stroke(); g.fillStyle = '#c9eefb'; g.fill(); g.beginPath(); g.moveTo(b * .15, 0); g.lineTo(b * .1, -h); g.lineTo(b * .9, -h * .66); g.lineTo(b, 0); g.closePath(); g.fillStyle = '#7cc6e8'; g.fill(); g.beginPath(); g.moveTo(-b * .55, -h * .12); g.lineTo(-b * .45, -h * .62); g.lineWidth = 2.2 * k; g.strokeStyle = '#fff'; g.stroke(); g.restore(); } } });
// 눈보라: 화면을 비스듬히 가로지르는 눈
const blizzard = (ctx, W, H, t, k) => { if (k <= 0) return; ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; const n = Math.floor(150 * k); for (let i = 0; i < n; i++) { const d = .35 + rn(i, 40) ** 2 * 1.3, v = 900 * d + 250, x = ((rn(i, 41) * 1500 - t * v * .75) % 1500 + 1500) % 1500 - 200, y = (rn(i, 42) * 2200 + t * v) % 2200 - 140, l = .022 * v * d; ctx.globalAlpha = .55 + .4 * Math.min(1, d); ctx.lineWidth = 4 + 9 * d; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - l * .75, y + l); ctx.stroke(); } ctx.globalAlpha = 1; };
// 만화 집중선
const rays = (ctx, W, H, t, k, cy = .5) => { const s = Math.floor(t * 20); ctx.fillStyle = '#2a2524'; ctx.globalAlpha = .8 * k; for (let i = 0; i < 64; i++) { const r = Math.abs(Math.sin(i * 91.7 + s * 13.1)), a = (i + r) / 64 * TAU, d = .0045 + .009 * r, R0 = H * (.44 + .12 * r), R = H, X = W / 2, Y = H * cy; ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * R0 * .8, Y + Math.sin(a) * R0); ctx.lineTo(X + Math.cos(a - d) * R, Y + Math.sin(a - d) * R); ctx.lineTo(X + Math.cos(a + d) * R, Y + Math.sin(a + d) * R); ctx.fill(); } ctx.globalAlpha = 1; };
const smoke = (w, x, y, n, spread, life) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * spread, s = 26 + Math.random() * 34, L = life * (.55 + Math.random() * .6), c = ['#d9cfbd', '#c9bda8', '#e8e0d0'][i % 3];
  w.particles.spawn({ kind: 'custom', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * .5 + 30, z: 20 + Math.random() * 60, vx: Math.cos(a) * 60, vy: Math.sin(a) * 25, vz: 20 + Math.random() * 25, drag: 1.4, size: s, maxLife: L, layer: 'top',
    drawFn: (g, p) => { const k = p.life / p.maxLife, X = p.x, Y = p.y - p.z; g.globalAlpha = (1 - k) ** .7; g.beginPath(); g.arc(X, Y, p.size * (1 + k * .7), 0, TAU); g.fillStyle = c; g.fill(); g.globalAlpha = 1; } }); } };
const crater = (w, x, y) => w.particles.spawn({ kind: 'custom', x, y, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => { for (const [r, c] of [[70, '#b9a88c'], [58, '#8f7d64'], [44, '#75654f']]) { g.beginPath(); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, q = r * (1 + .09 * Math.sin(i * 7.3)); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * .4); } g.closePath(); g.fillStyle = c; g.fill(); } } });
const FEAR = { scared: 1, shake: 1 };

const HERD = [[1352, 1530, 1], [1662, 1500, -1], [1335, 1405, 1], [1530, 1325, 1], [1500, 1640, 1]];
export const SCENES = [
  // 한 컷: 고릴라를 물어 패대기쳐 던지고, 달려드는 코뿔소까지 물어 내팽개침 (게임 속 실제 동작)
  { id: 'hunt', seed: 2, dur: 251 / 60, warm: .22, setup(w) {
      const u = w.spawn('trex', 1400, 1500, 0), a = w.spawn('ape', 1532, 1502, 1), r = w.spawn('rhino', 1790, 1504, 1); for (const e of [a, r]) { e.def = { ...e.def, mass: 1 }; e.mass = 1; } for (const e of [u, a, r]) Object.defineProperty(e, 'flash', { get: () => 0, set() {} }); u.takeHit = () => {}; u.stun = () => {}; u.facing = 1; u.roarCD = 99; u.stompCD = 99; u.tailCD = 99; u.pounceCD = 99; a.hp = 60; r.hp = 95; u.target = a; u.retarget = 1; u.start('bite'); u.won = true;
      const ua = a.update.bind(a); a.update = (dt) => { a.target = null; a.retarget = 9; ua(dt); };
      return { u, a, r };
    }, cam(t, w, o) { const X = o.u.x + 106; o.cx = o.cx == null ? X : o.cx + (X - o.cx) * .05; return { x: o.cx, y: 1368, z: 4.05 }; } },
  // 한 컷: 최강의 포식자 한 마리 포효 → 하늘이 붉어지고 → 올려다보며 겁먹음
  { id: 'king', dur: 4.2, setup(w) { const u = rex(w, 1455, 1520, 1, [[0, 'roar', 15, { a: .12, shake: .8 }], [1.35, 'prowl', 5, { a: .12 }], [2.05, 'gape', 5, { a: .12 }], [2.3, 'up', 4, { a: .12, ...FEAR }]]); return { u }; },
    tick(w, o, g) { if (!o.z) { o.z = 1; say('ROAR2', 1.1); w.camera.shake(9); FX.dust(w.particles, 1500, 1522, 10, 1.6); } if (g > 2.2 && !o.y) { o.y = 1; say('GASP', .8); } },
    cam: (t) => ({ x: 1541, y: lerp(1424, 1404, sm((t - 2.1) / 1)), z: lerp(5.3, 5.6, sm(t / 4.2)) + .5 * Math.exp(-t * 11) }),
    over(ctx, t, W, H, { o, c }) { if (t < 1.4) rays(ctx, W, H, t, .8 * (1 - sm((t - 1.1) / .3)), .55); const k = sm((t - 1.65) / 1); tint(ctx, W, H, .75 * k, '#c96a3a'); const q = sm((t - 1.65) / 2.2), g = ctx.createRadialGradient(W * .9, -60, 20, W * .9, -60, H * .62); g.addColorStop(0, `rgba(255,214,130,${.95 * q})`); g.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); if (t > 2.5) sweat(ctx, o.u, c, W, H, t); } },
  // 무리가 하늘을 보며 떨다가 눈을 질끈 감고 웅크림
  { id: 'fear', dur: 3.1, setup(w) { const T = HERD.map(([x, y, f], i) => rex(w, x, y, f, [[0, 'up', 9, { a: .12, ...FEAR }], [1.15 + i * .09, 'cower', 6, { a: .12, scared: 1, shake: 1.6, walk: [f > 0 ? -14 : 14, 4, -.7] }], [2.2 + i * .05, 'duck', 11, { a: .12, scared: 'shut', shake: 1.6 }]])); say('FALL', 1); return { T }; },
    tick(w, o, g) { if (g > HIT) for (const u of o.T) { const dx = u.x - 1500, dy = u.y - 1475, l = Math.hypot(dx, dy) || 1, v = 9 * Math.exp((HIT - g) * 4); u.x += dx / l * v; u.y += dy / l * v * .5; } },
    cam: (t) => { const q = t - HIT, j = q > 0 ? 16 * Math.exp(-q * 5) : 0; return { x: 1500 + Math.sin(q * 95) * j, y: 1345 + Math.cos(q * 81) * j, z: 2.5 }; },
    over(ctx, t, W, H, { o, c }) { tint(ctx, W, H, .85, '#c2592c'); for (const u of o.T) sweat(ctx, u, c, W, H, t); },
    top(ctx, t, W, H) { const k = cl(t / HIT); if (t < HIT) { ctx.fillStyle = `rgba(40,14,8,${.5 * k ** 3})`; ctx.beginPath(); ctx.ellipse(540, 1272, 60 + 190 * k ** 3, 22 + 62 * k ** 3, 0, 0, TAU); ctx.fill(); M3.draw(ctx, k, t); } else blast(ctx, W, H, t - HIT); white(ctx, W, H, (t - 2.96) / .13); } },
  // 한 컷: 불타는 폐허 → 눈을 뜸 → 마녀 → 날아다니며 얼림 → 카메라가 빠지며 무리 전체가 얼음 물결에 얼어붙음 → 매머드 떼
  { id: 'witch', dur: 11.2, setup(w) {
      const o = { t: 0, ice: 0 }; scorch(w, o); crater(w, 1500, 1537); smoke(w, 1500, 1520, 60, 190, 1.1);
      const FZ = [3.9, 4.4, 4.95, 5.5], sh = { a: .12, scared: 'shut', shake: 2 }, turn = [];
      const T = [[1335, 1515, 1], [1350, 1385, 1], [1655, 1370, -1], [1668, 1508, -1]].map(([x, y, f], i) => rex(w, x, y, f, [[0, 'duck', 12, sh], [[1.6, 1.85, 1.75, 1.35][i], 'peek', 5, { a: .12, scared: 1, shake: .7 }], [2.25 + i * .06, 'huh', 5, { a: .12, scared: 0 }], [3.2 + i * .07, 'gape', 9, { a: .12, ...FEAR }], ...(i === 3 ? [[4.6, 'cower', 7, { a: .12, scared: 1, shake: 1, walk: [-66, 58, 2.2] }]] : [])]));
      // 뒤쪽 무리: 겁먹고 바깥으로 달아나다가 한꺼번에 얼어붙음
      HERD2.forEach(([x, y], i) => { const f = x < 1500 || (x === 1500 && i % 2) ? 1 : -1, X = x + (rn(i, 8) - .5) * 60, Y = y + (rn(i, 9) - .5) * 40, a = Math.atan2(Y - 1500, X - 1500), v = 48 + rn(i, 10) * 25, t0 = 3.9 + rn(i, 11) * .6;
        const u = rex(w, X, Y, f, [[0, 'duck', 12, sh], [1.5 + rn(i, 12) * .7, 'peek', 5, { a: .12, scared: 1, shake: .7 }], [3.2 + rn(i, 13) * .3, 'gape', 9, { a: .12, ...FEAR }], [t0, 'cower', 7, { a: .12, scared: 1, shake: 1, walk: [Math.cos(a) * v - f * 40, Math.sin(a) * v * .7, 2.4] }]]); turn.push([t0, u, -f]); T.push(u); });
      const s = w.spawn('icewitch', 1500, 1535, 1), PATH = [[3.1, 1500, 1535, 0], [3.4, 1500, 1545, 60], [3.65, 1430, 1560, 85], [3.95, 1380, 1530, 125], [4.4, 1400, 1400, 140], [4.7, 1500, 1330, 150], [4.95, 1600, 1375, 145], [5.25, 1690, 1470, 130], [5.55, 1620, 1590, 145], [5.95, 1470, 1560, 180], [6.3, 1500, 1500, 175], [7.6, 1500, 1500, 185], [8.3, 1660, 1560, 240], [8.9, 1600, 1740, 190]];
      const pos = (t) => { let i = 0; while (i < PATH.length - 2 && t >= PATH[i + 1][0]) i++; const P = (j) => PATH[Math.max(0, Math.min(PATH.length - 1, j))], [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)], k = cl((t - b[0]) / (c[0] - b[0])), r = [1, 2, 3].map((n) => .5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k ** 3)); const m = o.M[0], q = sm((t - 8.5) / .8); return [lerp(r[0], m.x - 12, q), lerp(r[1], m.y + 2, q), lerp(r[2], 110, q)]; };
      let t = 0; s.alt2 = 0; s.trail2 = []; const d0 = s.draw.bind(s);
      const ice1 = (u, big) => { u.hp = 0; u.chill = 1; u.iced = 99; u.ghosted = true; u.takeHit = () => {}; spikes(w, u.x, u.y - 8, big ? 1.25 : .9, 'ground', u.id); if (big) { spikes(w, u.x + u.facing * 30, u.y + 26, .5, 'top', u.id + 5); say('FREEZE', 1); frostRing(w.particles, u.x, u.y, 125, 12); mist(w.particles, u.x, u.y, 70, 12, 34); } chips(w.particles, u.x, u.y, 70, big ? 18 : 6, 1.3, 6); };
      s.update = (dt) => { t += dt; o.t = t; s.prevX = s.x; s.prevY = s.y; s.time += dt; s.stateTime += dt;
        if (t < 3.1) { s.view.look(dt, t < 2.1 ? 0 : t < 2.5 ? -1 : 1, t < 2.1 ? 0 : .25, 12); s.vx = s.vy = 0; }
        else { const [x, y, z] = pos(t), q = Math.max(dt, 1e-4), sit = t > 9.3; s.vx = (x - s.x) / q; s.vy = (y - s.y) / q; s.x = x; s.y = y; o.sx = x; o.sy = y; s.alt2 = z; if (Math.abs(s.vx) > 20) s.facing = Math.sign(s.vx); if (Math.abs(s.vx) + Math.abs(s.vy) > 25) s.view.look(dt, s.vx, s.vy * .4, 10); else s.view.look(dt, .3, .6, 6); s.tilt = (s.tilt || 0) + (Math.max(-.6, Math.min(.6, sit ? 0 : s.vx / 420)) - (s.tilt || 0)) * Math.min(1, dt * 7); s.state = 'move'; if (!sit) { s.trail2.push([x, y - z - 34, t]); mist(w.particles, x, y, z + 14, 1, 13); chips(w.particles, x, y, z + 20, 1, .4, 2.6); } while (s.trail2.length && t - s.trail2[0][2] > .75) s.trail2.shift(); }
        const vx = s.vx, vy = s.vy, m = s.def.speed * 1.4, l = Math.hypot(vx, vy); if (l > m) { s.vx *= m / l; s.vy *= m / l; } s.computePose(dt); s.vx = vx; s.vy = vy;
        if (!o.up && t > 3.1) { o.up = 1; frostRing(w.particles, 1500, 1537, 170, 20); chips(w.particles, 1500, 1537, 60, 30, 1.6, 7); spikes(w, 1500, 1530, .9, 'ground', 3); }
        if (!o.wave && t > WAVE) { o.wave = 1; say('WAVE', 1); w.camera.shake(7); s.glowK = 2; for (const r of [200, 420, 700]) frostRing(w.particles, 1500, 1500, r, 26); }
        o.ice = t < WAVE ? 40 + 330 * sm((t - 3.1) / 2.6) : 370 + 1350 * out((t - WAVE) / 1.1); if (t < 3.1) o.ice = 0;
        for (const e of turn) if (e[1] && t > e[0]) { const u = e[1]; u.facing = u.base.f = e[2]; u.base.a = u.base.t = e[2] > 0 ? .12 : Math.PI - .12; e[1] = null; }   // 돌 때 정면 얼굴이 안 보이게 바로 뒤집음
        T.forEach((u, i) => { if (u.iced) return; if (i < 4 ? t > FZ[i] : t > WAVE && Math.hypot(u.x - 1500, (u.y - 1500) / .85) < o.ice - 330) { ice1(u, i < 4); if (i < 4) s.glowK = 1.6; } }); };
      s.draw = (g, a) => { g.save(); g.translate(0, -s.alt2); g.translate(o.sx ?? s.x, o.sy ?? s.y); g.rotate(s.tilt || 0); g.scale(1.3, 1.3); g.translate(-s.x, -s.y); d0(g, a); g.restore(); };
      // 매머드 셋: 얼어붙은 티라노를 부수며 걸어 들어옴
      o.M = [[800, 1735, 7.55, 700], [760, 1575, 7.75, 560], [700, 1905, 7.7, 690]].map(([x, y, t0, go]) => { const m = w.spawn('mammoth', x, y, 0); Object.assign(m, { choose: () => false, trample: () => {}, called: true, think() { m.target = null; m.retarget = 9; }, facing: 1 }); const mu = m.update.bind(m); let mt = 0, gone = 0;
        m.update = (dt) => { mt += dt; const v = 390 * sm((mt - t0) / .1) * sm((go - gone) / 120 + .06), px = m.x; m.vx = Math.min(215, v); m.vy = 0; m.mo = 0; m.facing = 1; mu(dt); if (gone < go) gone += v * dt; m.prevX = px; m.x = x + gone; m.y = m.prevY = y; for (const u of T) if (u.iced > 1 && !u.brk && Math.abs(u.y - y) < 75 && u.x < m.x + 95 && u.x > x) { u.brk = 1; u.iced = .02; say('BREAK', 1); w.camera.shake(3); chips(w.particles, u.x, u.y, 60, 22, 1.8, 8); } }; return m; });
      return Object.assign(o, { T, s, m: o.M[0] });
    }, tick(w, o, g) { if (g > 9.75 && !o.call) { o.call = 1; o.M.forEach((m) => { m.callT = 1.4; }); say('mammoth_call_1', 1); }
      if (g < 3.4 && Math.random() < .5) w.particles.spawn({ kind: 'custom', x: 1500 + (Math.random() - .5) * 420, y: 1300 + Math.random() * 420, z: 0, vx: 14, vy: 0, vz: 60 + Math.random() * 50, size: 1.2 + Math.random() * 1.8, maxLife: 1.6, layer: 'top', drawFn: (c, p) => { c.globalAlpha = 1 - p.life / p.maxLife; c.beginPath(); c.arc(p.x + Math.sin(p.life * 6 + p.size * 9) * 5, p.y - p.z, p.size, 0, TAU); c.fillStyle = '#ff9a3c'; c.fill(); c.globalAlpha = 1; } }); },
    cam: (t) => { const a = sm((t - 1.2) / 1.5), b = sm((t - 3) / .9), p = sm((t - 5.7) / 1), d = sm((t - 7.7) / 1.3), j = t < .5 ? Math.sin(t * 80) * 5 * (1 - t * 2) : 0; let z = lerp(2.75, 3.7, a), y = lerp(1440, 1480, a); z = lerp(z, 2.55, b); y = lerp(y, 1430, b); z = z * (lerp(1.2, 1.08, (t - 6.4) / 1.6) / z) ** p; y = lerp(y, 1470, p); z = z * (1.95 / z) ** d; y = lerp(y, 1640, d); return { x: 1500 + j, y, z }; },
    over(ctx, t, W, H, { o, c }) {
      const L = o.s.trail2; if (L.length > 2) { ctx.lineCap = 'round'; for (let i = 1; i < L.length; i++) { const k = i / L.length, a = scr(c, W, H, L[i - 1][0], L[i - 1][1]), b = scr(c, W, H, L[i][0], L[i][1]); for (const [w, col] of [[56, 'rgba(120,205,245,.28)'], [24, 'rgba(190,238,255,.6)'], [8, '#fff']]) { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineWidth = w * k * Math.min(1, c.z / 2.2); ctx.strokeStyle = col; ctx.globalAlpha = k * k * (i > L.length - 6 ? .35 : 1); ctx.stroke(); } } ctx.globalAlpha = 1; }
      tint(ctx, W, H, .62 * (1 - sm((t - 3.1) / 1.3)), '#d9905f'); tint(ctx, W, H, .5 * sm((t - 3.6) / 2.5), '#b9d8ea'); blizzard(ctx, W, H, t, sm((t - 4) / 2.6)); if (t > WAVE) white(ctx, W, H, .75 * Math.exp(-(t - WAVE) * 9), '#e6f8ff');
      white(ctx, W, H, 1 - t / .35); white(ctx, W, H, (t - 10.95) / .22); } },
].map((s) => ({ ...s, reel: 'dino', over(ctx, t, W, H, x) { s.over?.(ctx, t, W, H, x); ctx.setTransform(1, 0, 0, 1, 0, 0); MG[s.id]?.(ctx, t, W, H, x); s.top?.(ctx, t, W, H, x); } }));
