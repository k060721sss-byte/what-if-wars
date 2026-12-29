// 릴스 "공룡이 멸종한 진짜 이유" 장면표. 촬영: LIST=dino.js OUT=/tmp/dino node tools/showreel/shoot.mjs → dino.py 로 합성
import { freezeDead, chill } from '../../src/core/Frost.js';
import { STAND } from '../../src/units/trexArt.js';
import * as FX from '../../src/fx/effects.js';
import { mist, chips, frostRing } from '../../src/fx/frost.js';
import { log } from './sfxrec.js';
import { MG, G } from './dino-mg.js';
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
const HIT = 2.1, rn = (i, n) => { const x = Math.sin(i * 91.7 + n * 47.3) * 43758.5; return x - Math.floor(x); };
const blast = (ctx, W, H, q) => {
  const X = 540, Y = 1240, e = out(q / .24), R = 170 + 880 * e, blob = (r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X, Y, r * .82, 0, TAU); ctx.fill(); for (let i = 0; i < 15; i++) { const a = i / 15 * TAU + q * .5, b = .74 + rn(i, 1) * .16, s = r * (.2 + rn(i, 2) * .13); ctx.beginPath(); ctx.arc(X + Math.cos(a) * r * b, Y + Math.sin(a) * r * b, s, 0, TAU); ctx.fill(); } };
  ctx.save();
  for (const [d, w, col] of [[0, 34, '#fff3cf'], [.03, 18, '#ffb347']]) { const s = out((q - d) / .22); if (s > 0) { ctx.globalAlpha = 1 - s * .7; ctx.lineWidth = w * (1 - s * .6); ctx.strokeStyle = col; ctx.beginPath(); ctx.ellipse(X, 1290, 200 + 1100 * s, 70 + 420 * s, 0, 0, TAU); ctx.stroke(); } } ctx.globalAlpha = 1;
  blob(R + 14, '#221a1a'); blob(R, '#d9431a'); blob(R * .86, '#ff7f22'); blob(R * .68, '#ffc648'); blob(R * .46, '#fff4d2');
  for (let i = 0; i < 26; i++) { const a = rn(i, 3) * TAU, v = 500 + rn(i, 4) * 1100, d = 90 + v * out(q / .32), x = X + Math.cos(a) * d, y = Y + Math.sin(a) * d * .9 + 900 * q * q, s = 16 + rn(i, 5) * 38; ctx.save(); ctx.translate(x, y); ctx.rotate(a + q * (8 * rn(i, 6) - 4) * 2); ctx.beginPath(); for (let j = 0; j < 6; j++) { const b = j / 6 * TAU, r = s * (.75 + .4 * rn(i * 7 + j, 7)); ctx.lineTo(Math.cos(b) * r, Math.sin(b) * r); } ctx.closePath(); ctx.fillStyle = i % 3 ? '#5b4338' : '#ff9a33'; ctx.fill(); ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.strokeStyle = '#221a1a'; ctx.stroke(); ctx.restore(); }
  ctx.restore(); if (q < .034) white(ctx, W, H, .85);
};
const tint = (ctx, W, H, k, c = '#7a2408') => { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = k; ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.restore(); };
const white = (ctx, W, H, k, c = '#fffdf6') => { if (k > 0) { ctx.globalAlpha = cl(k); ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; } };
// ── 후반부 배경 ──
const SNOW = 8.95, GONE = 11, LAND = 12.85, STARE = 16.6, HERD2 = [[1230, 1235], [1500, 1215], [1770, 1230], [1160, 1080], [1420, 1055], [1700, 1070], [1880, 1130], [1240, 910], [1540, 895], [1810, 900], [1120, 760], [1410, 745], [1700, 740], [1260, 1665], [1530, 1690], [1790, 1660], [1140, 1800], [1430, 1840], [1720, 1830], [1900, 1740], [1230, 1980], [1540, 1995], [1840, 1970], [1360, 2140], [1690, 2130]];
// 그을린 땅·불씨 금·불길, 그 위로 번지는 얼음 바닥
const flameP = (g, r) => { g.beginPath(); g.moveTo(0, -r * 2.3); g.quadraticCurveTo(r * 1.1, -r * .9, r * .8, -r * .25); g.quadraticCurveTo(r * .5, r * .3, 0, r * .3); g.quadraticCurveTo(-r * .5, r * .3, -r * .8, -r * .25); g.quadraticCurveTo(-r, -r, 0, -r * 2.3); };
const scorch = (w, o) => { const FIRE = [[1405, 1290], [1590, 1265], [1330, 1610], [1640, 1625], [1470, 1660], [1560, 1735], [1385, 1735], [1700, 1300], [1300, 1310], [1510, 1330]], R = (x, y) => Math.hypot(x - 1500, (y - 1500) / .85);
  w.particles.spawn({ kind: 'custom', x: 1500, y: 1500, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => {
    const X = 1500, Y = 1537; if (o.t < 5) for (let i = 0; i < 11; i++) { let a = i / 11 * TAU + rn(i, 20) * .4; if (Math.sin(a) < -.35) continue; let x = X + Math.cos(a) * 60, y = Y + Math.sin(a) * 26; const P = [[x, y]]; for (let j = 0; j < 5; j++) { a += (rn(i * 9 + j, 21) - .5) * 1.1; x += Math.cos(a) * 38; y += Math.sin(a) * 26; P.push([x, y]); } for (const [lw, c] of [[8, '#5a4334'], [4, '#ff7a22']]) { g.lineCap = 'round'; for (let j = 1; j < P.length; j++) { g.beginPath(); g.moveTo(...P[j - 1]); g.lineTo(...P[j]); g.lineWidth = lw * (1 - j / 6.5); g.strokeStyle = c; g.stroke(); } } }
    if (o.ice > 0) { const path = (r) => { g.beginPath(); for (let i = 0; i < 90; i++) { const a = i / 90 * TAU, q = r * (1 + .07 * Math.sin(i * 7.3) + .05 * Math.sin(i * 2.9)); g.lineTo(1500 + Math.cos(a) * q, 1510 + Math.sin(a) * q * .85); } g.closePath(); for (const [px, py, pt] of o.pts) { const q = (r - o.ice) + 275 * out((o.t - pt) / .45), n = 26; for (let i = 0; i <= n; i++) { const a = i / n * TAU, k = q * (1 + .08 * Math.sin((i % n) * 5.1 + px)); g[i ? 'lineTo' : 'moveTo'](px + Math.cos(a) * k, py + Math.sin(a) * k * .82); } g.closePath(); } }; path(o.ice + 9); g.fillStyle = '#7fc4e2'; g.fill(); path(o.ice); g.fillStyle = '#d6effa'; g.fill();
      g.save(); g.clip(); g.lineCap = 'round'; for (let i = 0; i < 150; i++) { const x = 900 + rn(i, 22) * 1200, y = 600 + rn(i, 23) * 1750, l = 30 + rn(i, 24) * 90, m = i % 3; g.beginPath(); if (m) { g.moveTo(x, y); g.lineTo(x + l, y - l * .35); g.lineWidth = m === 1 ? 5 : 2; g.strokeStyle = '#f7fdff'; } else { g.moveTo(x, y); g.lineTo(x + l * .5, y + l * .16); g.lineTo(x + l * .8, y - l * .1); g.lineTo(x + l * 1.2, y + l * .12); g.lineWidth = 1.8; g.strokeStyle = '#9ed3ea'; } g.stroke(); } g.restore(); }
    const sn = sm((o.t - SNOW - .2) / 1.6); if (sn > 0) { g.globalAlpha = sn; g.fillStyle = '#f3f9fc'; g.fillRect(0, 0, 3000, 3000); g.lineCap = 'round'; g.lineWidth = 3; g.strokeStyle = '#cfe1eb'; for (let i = 0; i < 90; i++) { const x = 950 + rn(i, 53) * 1100, y = 650 + rn(i, 54) * 1650, l = 26 + rn(i, 55) * 60; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - l * .16, x + l, y); g.stroke(); } g.globalAlpha = 1; } } });
  FIRE.forEach(([x, y], i) => w.particles.spawn({ kind: 'custom', x, y, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => { if (o.ice > R(x, y) || o.t > 8.4) return; const f = o.t * 9 + i * 2, r = 13 + rn(i, 25) * 8; g.save(); g.translate(x, y); g.fillStyle = 'rgba(60,35,22,.35)'; g.beginPath(); g.ellipse(0, 2, r * 1.6, r * .5, 0, 0, TAU); g.fill(); g.transform(1, 0, Math.sin(f) * .14, 1, 0, 0); g.scale(1 + Math.sin(f * 1.3) * .06, 1 + Math.sin(f * 1.7) * .13); g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#2a1c18'; const TG = [[-.85, .62, 0], [.9, .7, 2], [0, 1, 4]], each = (fn) => TG.forEach(([dx, k, ph]) => { g.save(); g.translate(dx * r, 0); g.scale(k, k * (1 + .22 * Math.sin(f * 1.4 + ph))); fn(); g.restore(); }); each(() => { flameP(g, r); g.stroke(); }); for (const [k, c] of [[1, '#e4481d'], [.7, '#ff9230'], [.4, '#ffdf7a']]) each(() => { flameP(g, r * k); g.fillStyle = c; g.fill(); }); g.restore(); } })); };
// 땅에서 솟는 얼음 기둥
const spikes = (w, x, y, k, layer, seed) => w.particles.spawn({ kind: 'custom', x, y, z: 0, size: 1, maxLife: 1e9, layer, drawFn: (g, p) => { const sink = 1 - sm(((globalThis.__vt || 0) - SNOW - .4 - rn(seed, 50) * .7) / .9); if (sink <= .02) return; const n = 7, L = [...Array(n).keys()].sort((a, b) => Math.abs(b - 3) - Math.abs(a - 3)); for (const i of L) { const q = out((p.life - Math.abs(i - 3) * .025) / .14), over = 1 + .25 * Math.exp(-p.life * 9), h = (105 - Math.abs(i - 3) * 20 + rn(seed + i, 30) * 34) * k * q * over * sink, b = (13 + rn(seed + i, 31) * 7) * k, A = (i - 3) * .27 + (rn(seed + i, 32) - .5) * .12; if (h < 2) continue; g.save(); g.translate(x + (i - 3) * 17 * k, y + 4 * k); g.rotate(A); g.beginPath(); g.moveTo(-b, 0); g.lineTo(-b * .8, -h * .72); g.lineTo(b * .1, -h); g.lineTo(b * .9, -h * .66); g.lineTo(b, 0); g.closePath(); g.lineWidth = 3.4 * Math.max(.7, k); g.lineJoin = 'round'; g.strokeStyle = '#2b4b5c'; g.stroke(); g.fillStyle = '#c9eefb'; g.fill(); g.beginPath(); g.moveTo(b * .15, 0); g.lineTo(b * .1, -h); g.lineTo(b * .9, -h * .66); g.lineTo(b, 0); g.closePath(); g.fillStyle = '#7cc6e8'; g.fill(); g.beginPath(); g.moveTo(-b * .55, -h * .12); g.lineTo(-b * .45, -h * .62); g.lineWidth = 2.2 * k; g.strokeStyle = '#fff'; g.stroke(); g.restore(); } } });
// 눈 밖으로 삐죽 나온 꼬리 끝 [둔덕 번호: x, y, 기울기]
const TIP = { 14: [-22, -8, -.35], 15: [-70, -14, .4], 13: [48, -12, .3], 2: [30, -20, -.3] };
const tailTip = (g, x, y, r, a) => { if (a <= 0) return; g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(r); const p = () => { g.beginPath(); g.moveTo(-9, 6); g.quadraticCurveTo(-8, -18, 5, -40); g.quadraticCurveTo(9, -14, 10, 6); g.closePath(); }; p(); g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#2a2524'; g.stroke(); g.fillStyle = '#8fb4c9'; g.fill(); g.save(); p(); g.clip(); g.fillStyle = '#6f8fa3'; for (const k of [-4, -20, -34]) g.fillRect(-12, k, 26, 7); g.restore(); g.beginPath(); g.ellipse(0, 6, 17, 6, 0, 0, TAU); g.fillStyle = '#fbfeff'; g.fill(); g.restore(); };
// 눈 둔덕
const mound = (g, x, y, w, h) => { const top = (k) => { g.beginPath(); g.moveTo(x - w, y); g.bezierCurveTo(x - w * .6, y - h * .3 * k, x - w * .5, y - h * 1.5 * k, x - w * .05, y - h * 1.35 * k); g.bezierCurveTo(x + w * .45, y - h * 1.25 * k, x + w * .55, y - h * .25 * k, x + w, y); g.quadraticCurveTo(x, y + h * .35, x - w, y); }; top(1); g.fillStyle = '#c6dce8'; g.fill(); g.save(); g.clip(); g.translate(-w * .1, -h * .22); top(1.02); g.fillStyle = '#fbfeff'; g.fill(); g.restore(); top(1); g.lineWidth = 1.6; g.strokeStyle = '#a9c6d6'; g.stroke(); };
// 눈보라: 화면을 비스듬히 가로지르는 눈
const blizzard = (ctx, W, H, t, k) => { if (k <= 0) return; ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; const n = Math.floor(150 * k); for (let i = 0; i < n; i++) { const d = .35 + rn(i, 40) ** 2 * 1.3, v = 900 * d + 250, x = ((rn(i, 41) * 1500 - t * v * .75) % 1500 + 1500) % 1500 - 200, y = (rn(i, 42) * 2200 + t * v) % 2200 - 140, l = .022 * v * d; ctx.globalAlpha = .55 + .4 * Math.min(1, d); ctx.lineWidth = 4 + 9 * d; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - l * .75, y + l); ctx.stroke(); } if (k > 1) { ctx.fillStyle = '#fff'; for (let i = 0; i < 95 * (k - 1); i++) { const d = .5 + rn(i, 43), v = 700 * d + 300, x = ((rn(i, 44) * 1400 - t * v * .4) % 1400 + 1400) % 1400 - 150, y = (rn(i, 45) * 2100 + t * v) % 2100 - 90; ctx.globalAlpha = .9; ctx.beginPath(); ctx.arc(x, y, 5 + 15 * d * rn(i, 46), 0, TAU); ctx.fill(); } } ctx.globalAlpha = 1; };
// 만화 집중선
const rays = (ctx, W, H, t, k, cy = .5) => { const s = Math.floor(t * 20); ctx.fillStyle = '#2a2524'; ctx.globalAlpha = .8 * k; for (let i = 0; i < 64; i++) { const r = Math.abs(Math.sin(i * 91.7 + s * 13.1)), a = (i + r) / 64 * TAU, d = .0045 + .009 * r, R0 = H * (.44 + .12 * r), R = H, X = W / 2, Y = H * cy; ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * R0 * .8, Y + Math.sin(a) * R0); ctx.lineTo(X + Math.cos(a - d) * R, Y + Math.sin(a - d) * R); ctx.lineTo(X + Math.cos(a + d) * R, Y + Math.sin(a + d) * R); ctx.fill(); } ctx.globalAlpha = 1; };
const smoke = (w, x, y, n, spread, life) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * spread, s = 26 + Math.random() * 34, L = life * (.55 + Math.random() * .6), c = ['#d9cfbd', '#c9bda8', '#e8e0d0'][i % 3];
  w.particles.spawn({ kind: 'custom', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * .5 + 30, z: 20 + Math.random() * 60, vx: Math.cos(a) * 60, vy: Math.sin(a) * 25, vz: 20 + Math.random() * 25, drag: 1.4, size: s, maxLife: L, layer: 'top',
    drawFn: (g, p) => { const k = p.life / p.maxLife, X = p.x, Y = p.y - p.z; g.globalAlpha = (1 - k) ** .7; g.beginPath(); g.arc(X, Y, p.size * (1 + k * .7), 0, TAU); g.fillStyle = c; g.fill(); g.globalAlpha = 1; } }); } };
const crater = (w, x, y, al = () => 1) => w.particles.spawn({ kind: 'custom', x, y, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => { g.globalAlpha = al(); for (const [r, c] of [[70, '#b9a88c'], [58, '#8f7d64'], [44, '#75654f']]) { g.beginPath(); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, q = r * (1 + .09 * Math.sin(i * 7.3)); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * .4); } g.closePath(); g.fillStyle = c; g.fill(); } g.globalAlpha = 1; } });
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
  { id: 'fear', dur: 2.38, setup(w) { const T = HERD.map(([x, y, f], i) => rex(w, x, y, f, [[0, 'up', 9, { a: .12, ...FEAR }], [.95 + i * .08, 'cower', 6, { a: .12, scared: 1, shake: 1.6, walk: [f > 0 ? -14 : 14, 4, -.7] }], [1.75 + i * .05, 'duck', 11, { a: .12, scared: 'shut', shake: 1.6 }]])); say('FALL', 1); return { T }; },
    tick(w, o, g) { if (g > HIT) for (const u of o.T) { const dx = u.x - 1500, dy = u.y - 1475, l = Math.hypot(dx, dy) || 1, v = 9 * Math.exp((HIT - g) * 6); u.x += dx / l * v; u.y += dy / l * v * .5; } },
    cam: (t) => { const q = t - HIT, j = q > 0 ? 16 * Math.exp(-q * 5) : 0; return { x: 1500 + Math.sin(q * 95) * j, y: 1345 + Math.cos(q * 81) * j, z: 2.5 }; },
    over(ctx, t, W, H, { o, c }) { tint(ctx, W, H, .85, '#c2592c'); for (const u of o.T) sweat(ctx, u, c, W, H, t); },
    top(ctx, t, W, H) { const k = cl(t / HIT); if (t < HIT) { ctx.fillStyle = `rgba(40,14,8,${.5 * k ** 3})`; ctx.beginPath(); ctx.ellipse(540, 1272, 60 + 190 * k ** 3, 22 + 62 * k ** 3, 0, 0, TAU); ctx.fill(); M3.draw(ctx, k, t); } else blast(ctx, W, H, t - HIT); white(ctx, W, H, (t - 2.26) / .11); } },
  // 한 컷: 불타는 폐허 → 눈을 뜸 → 마녀 → 날아다니며 얼림 → 카메라가 빠지며 무리 전체가 얼음 물결에 얼어붙음 → 폭설에 묻힘 → 눈밭 위로 매머드 한 마리
  { id: 'witch', dur: 17.45, setup(w) {
      const o = { t: 0, ice: 0, pts: [] }; scorch(w, o); crater(w, 1500, 1537, () => 1 - cl((o.t - SNOW - .4) / .8)); smoke(w, 1500, 1520, 60, 190, 1.1);
      const FZ = [3.9, 4.4, 4.95, 5.5], sh = { a: .12, scared: 'shut', shake: 2 }, turn = [];
      const T = [[1335, 1515, 1], [1350, 1385, 1], [1655, 1370, -1], [1668, 1508, -1]].map(([x, y, f], i) => rex(w, x, y, f, [[0, 'duck', 12, sh], [[1.6, 1.85, 1.75, 1.35][i], 'peek', 5, { a: .12, scared: 1, shake: .7 }], [2.25 + i * .06, 'huh', 5, { a: .12, scared: 0 }], [3.2 + i * .07, 'gape', 9, { a: .12, ...FEAR }], ...(i === 3 ? [[4.6, 'cower', 7, { a: .12, scared: 1, shake: 1, walk: [-66, 58, 2.2] }]] : [])]));
      // 뒤쪽 무리: 겁먹고 바깥으로 달아나다가 한꺼번에 얼어붙음
      HERD2.forEach(([x, y], i) => { const f = x < 1500 || (x === 1500 && i % 2) ? 1 : -1, X = x + (rn(i, 8) - .5) * 60, Y = y + (rn(i, 9) - .5) * 40, a = Math.atan2(Y - 1500, X - 1500), v = 48 + rn(i, 10) * 25, t0 = 3.9 + rn(i, 11) * .6;
        const u = rex(w, X, Y, f, [[0, 'duck', 12, sh], [1.5 + rn(i, 12) * .7, 'peek', 5, { a: .12, scared: 1, shake: .7 }], [3.2 + rn(i, 13) * .3, 'gape', 9, { a: .12, ...FEAR }], [t0, 'cower', 7, { a: .12, scared: 1, shake: 1, walk: [Math.cos(a) * v - f * 40, Math.sin(a) * v * .7, 2.4] }]]); turn.push([t0, u, -f]); T.push(u); });
      const s = w.spawn('icewitch', 1500, 1535, 1), PATH = [[3.1, 1500, 1535, 0], [3.4, 1500, 1545, 60], [3.65, 1430, 1560, 85], [3.95, 1380, 1530, 125], [4.4, 1400, 1400, 140], [4.7, 1500, 1330, 150], [4.95, 1600, 1375, 145], [5.25, 1690, 1470, 130], [5.55, 1620, 1590, 145], [5.85, 1740, 1480, 150], [6.15, 1750, 1230, 160], [6.45, 1590, 1040, 160], [6.8, 1330, 1030, 160], [7.1, 1240, 1240, 160], [7.45, 1235, 1640, 160], [7.75, 1330, 1880, 160], [8.05, 1560, 1920, 165], [8.35, 1740, 1770, 170], [8.8, 1500, 1500, 180], [11.4, 1500, 1500, 205], [12, 1500, 1500, 205]];
      const pos = (t) => { let i = 0; while (i < PATH.length - 2 && t >= PATH[i + 1][0]) i++; const P = (j) => PATH[Math.max(0, Math.min(PATH.length - 1, j))], [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)], k = cl((t - b[0]) / (c[0] - b[0])), r = [1, 2, 3].map((n) => .5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k ** 3)); return r; };
      let t = 0; s.alt2 = 0; s.trail2 = []; const d0 = s.draw.bind(s);
      const ice1 = (u, big) => { u.hp = 0; u.chill = 1; u.iced = 99; u.ghosted = true; u.takeHit = () => {}; spikes(w, u.x, u.y - 8, big ? 1.25 : .9, 'ground', u.id); if (big) { spikes(w, u.x + u.facing * 30, u.y + 26, .5, 'top', u.id + 5); say('FREEZE', 1); frostRing(w.particles, u.x, u.y, 125, 12); mist(w.particles, u.x, u.y, 70, 12, 34); } chips(w.particles, u.x, u.y, 70, big ? 18 : 6, 1.3, 6); };
      s.update = (dt) => { t += dt; o.t = t; s.prevX = s.x; s.prevY = s.y; s.time += dt; s.stateTime += dt;
        if (t < 3.1) { s.view.look(dt, t < 2.1 ? 0 : t < 2.5 ? -1 : 1, t < 2.1 ? 0 : .25, 12); s.vx = s.vy = 0; }
        else { const [x, y, z] = pos(t), q = Math.max(dt, 1e-4), sit = t > 9.1; s.vx = (x - s.x) / q; s.vy = (y - s.y) / q; s.x = x; s.y = y; o.sx = x; o.sy = y; s.alt2 = z; if (Math.abs(s.vx) > 20) s.facing = Math.sign(s.vx); if (Math.abs(s.vx) + Math.abs(s.vy) > 25) s.view.look(dt, s.vx, s.vy * .4, 10); else s.view.look(dt, .3, .6, 6); s.tilt = (s.tilt || 0) + (Math.max(-.6, Math.min(.6, sit ? 0 : s.vx / 420)) - (s.tilt || 0)) * Math.min(1, dt * 7); s.state = 'move'; if (!sit) { s.trail2.push([x, y - z - 34, t]); mist(w.particles, x, y, z + 14, 1, 13); chips(w.particles, x, y, z + 20, 1, .4, 2.6); } while (s.trail2.length && t - s.trail2[0][2] > .75) s.trail2.shift(); }
        const vx = s.vx, vy = s.vy, m = s.def.speed * 1.4, l = Math.hypot(vx, vy); if (l > m) { s.vx *= m / l; s.vy *= m / l; } s.computePose(dt); s.vx = vx; s.vy = vy;
        if (!o.up && t > 3.1) { o.up = 1; frostRing(w.particles, 1500, 1537, 170, 20); chips(w.particles, 1500, 1537, 60, 30, 1.6, 7); spikes(w, 1500, 1530, .9, 'ground', 3); }
        o.ice = t < 3.1 ? 0 : 40 + 330 * sm((t - 3.1) / 2.6);
        if (t > 5.6 && t < 8.8) { const l = o.pts[o.pts.length - 1]; if (!l || Math.hypot(s.x - l[0], s.y - l[1]) > 75) o.pts.push([s.x, s.y, t]); }
        if (!o.snow && t > SNOW) { o.snow = 1; say('SNOW', 1); s.glowK = 2; frostRing(w.particles, 1500, 1500, 260, 24); }
        if (!o.bye && t > GONE) { o.bye = 1; say('BYE', 1); mist(w.particles, 1500, 1500, 215, 26, 60); chips(w.particles, 1500, 1500, 225, 34, 1.6, 7); }
        for (const e of turn) if (e[1] && t > e[0]) { const u = e[1]; u.facing = u.base.f = e[2]; u.base.a = u.base.t = e[2] > 0 ? .12 : Math.PI - .12; e[1] = null; }   // 돌 때 정면 얼굴이 안 보이게 바로 뒤집음
        T.forEach((u, i) => { if (u.iced) return; if (i < 4 ? t > FZ[i] : t > 5.6 && (t > 8.3 || Math.hypot(u.x - s.x, (u.y - s.y) * 1.15) < 255)) { ice1(u, i < 4); if (i >= 4) { say('FREEZE', 1); frostRing(w.particles, u.x, u.y, 110, 9); } s.glowK = 1.6; } }); };
      { const h = s.drawShadow.bind(s); s.drawShadow = (g, a) => { if (t < GONE) h(g, a); }; }
      s.draw = (g, a) => { const v = 1 - sm((t - GONE) / .22); if (v < .03) return; g.save(); g.translate(0, -s.alt2); g.translate(o.sx ?? s.x, o.sy ?? s.y); g.rotate(s.tilt || 0); { const z = 1.3 + .75 * sm((t - 5.5) / .9); g.scale(z * v, z * (2 - v)); } g.translate(-s.x, -s.y); d0(g, a); g.restore(); };
      // 눈에 묻히기: 얼어붙은 뒤 바닥 눈이 차오르며 가라앉고, 그 자리엔 눈 둔덕만 남음
      T.forEach((u, i) => { const d = u.draw.bind(u), sh = u.drawShadow.bind(u), t0 = SNOW + .4 + rn(i, 50) * .85; u.bury = () => sm((o.t - t0) / 1.35);
        u.drawShadow = (g, a) => { if (u.bury() < .15) sh(g, a); };
        u.draw = (g, a) => { const b = u.bury(); if (b <= 0) return d(g, a); if (b < 1) { g.save(); g.beginPath(); g.rect(u.x - 260, u.y - 300, 520, 306); g.clip(); g.translate(0, b * 112); d(g, a); g.restore(); } };
        // 둔덕은 유닛의 얼음 빛깔이 묻지 않게 따로 그림. 매머드가 나오기 전엔 공룡 앞, 나온 뒤엔 바닥에
        const M = () => [u.x0 ?? u.x, u.y]; for (const [L, on] of [['top', () => o.t < LAND], ['ground', () => o.t >= LAND]]) w.particles.spawn({ kind: 'custom', x: 0, y: 0, z: 0, size: 1, maxLife: 1e9, layer: L, drawFn: (g) => { const b = u.bury(), [X, Y] = M(); if (b <= 0 || !on()) return; mound(g, X - u.facing * 8, Y + 8, 98 + rn(i, 51) * 16, (17 + rn(i, 52) * 9) * Math.min(1, b * 2.2)); if (TIP[i]) tailTip(g, X + TIP[i][0], Y + TIP[i][1], TIP[i][2], cl((b - .7) / .3)); } });
      });
      o.gone = () => { for (const u of T) if (u.x0 == null && o.t >= LAND) { u.x0 = u.x; u.x += 9000; u.prevX = u.x; } };
      // 매머드 한 마리: 말없이 눈밭 위를 걸어와 멈춤
      const m = w.spawn('mammoth', 600, 1622, 0); Object.assign(m, { choose: () => false, trample: () => {}, called: true, think() { m.target = null; m.retarget = 9; }, facing: 1 }); const mu = m.update.bind(m); let mt = 0, gone = 0, foot = 0; m.stride = () => .23;   // 보폭을 넓혀 천천히 성큼성큼
      m.update = (dt) => { mt += dt; const v = 103 * (1 - sm((mt - STARE + .45) / .5)), px = m.x; m.vx = v; m.vy = 0; m.mo = 0; m.facing = 1; mu(dt); if (mt > 13.3) gone += v * dt; m.x = mt < 13.3 ? 600 : 1075 + gone; m.prevX = mt < 13.35 ? m.x : px; m.y = m.prevY = 1622;
        { const k = sm((mt - STARE) / .28); if (k > 0) { m.view.set(lerp(m.view.a, 1.12, k)); m.P.yaw = lerp(m.P.yaw, 12, k); m.P.head = lerp(m.P.head, 3, k); m.P.ear = lerp(m.P.ear, .9 * Math.exp(-(mt - STARE) * 5), k); } }   // 걷다가 고개를 돌려 카메라를 똑바로 봄
        if (gone - foot > 33) { foot = gone; const n = Math.round(gone / 33), X = m.x + (n % 2 ? 42 : -42), Y = 1622 + (n % 4 < 2 ? 5 : -7); say('SNOWSTEP', 1); w.particles.spawn({ kind: 'custom', x: X, y: Y, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => { g.fillStyle = '#b4cfde'; g.beginPath(); g.ellipse(X, Y, 11, 5, 0, 0, TAU); g.fill(); g.fillStyle = '#93b6ca'; g.beginPath(); g.ellipse(X, Y - 1.2, 9, 3.4, 0, 0, TAU); g.fill(); } }); mist(w.particles, X, Y, 4, 2, 16); } };
      o.M = [m];
      return Object.assign(o, { T, s, m: o.M[0] });
    }, tick(w, o, g) { o.gone(); if (g > STARE && !o.call) { o.call = 1; say('STARE', 1); }
      if (g < 3.4 && Math.random() < .5) w.particles.spawn({ kind: 'custom', x: 1500 + (Math.random() - .5) * 420, y: 1300 + Math.random() * 420, z: 0, vx: 14, vy: 0, vz: 60 + Math.random() * 50, size: 1.2 + Math.random() * 1.8, maxLife: 1.6, layer: 'top', drawFn: (c, p) => { c.globalAlpha = 1 - p.life / p.maxLife; c.beginPath(); c.arc(p.x + Math.sin(p.life * 6 + p.size * 9) * 5, p.y - p.z, p.size, 0, TAU); c.fillStyle = '#ff9a3c'; c.fill(); c.globalAlpha = 1; } }); },
    cam: (t) => { const a = sm((t - 1.2) / 1.5), b = sm((t - 3) / .9), p = sm((t - 5.35) / 1), d = sm((t - 12) / 1.6), j = t < .5 ? Math.sin(t * 80) * 5 * (1 - t * 2) : 0; let z = lerp(2.75, 3.7, a), y = lerp(1440, 1480, a); z = lerp(z, 2.55, b); y = lerp(y, 1430, b); z = z * (lerp(1.36, 1.2, (t - 6.2) / 6.5) / z) ** p; y = lerp(y, 1470, p); z = z * (3.3 / z) ** d; y = lerp(y, 1590, d); return { x: lerp(1500, 1452, d) + j, y, z }; },
    over(ctx, t, W, H, { o, c }) {
      const L = o.s.trail2; if (L.length > 2) { ctx.lineCap = 'round'; for (let i = 1; i < L.length; i++) { const k = i / L.length, a = scr(c, W, H, L[i - 1][0], L[i - 1][1]), b = scr(c, W, H, L[i][0], L[i][1]); for (const [w, col] of [[56, 'rgba(120,205,245,.28)'], [24, 'rgba(190,238,255,.6)'], [8, '#fff']]) { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineWidth = w * k * Math.min(1, c.z / 2.2); ctx.strokeStyle = col; ctx.globalAlpha = k * k * (i > L.length - 6 ? .35 : 1); ctx.stroke(); } } ctx.globalAlpha = 1; }
      tint(ctx, W, H, .62 * (1 - sm((t - 3.1) / 1.3)), '#d9905f'); tint(ctx, W, H, .5 * sm((t - 3.6) / 2.5) -   .3 * sm((t - SNOW - .6) / 1.2), '#b9d8ea'); blizzard(ctx, W, H, t, sm((t - 4) / 2.6) + 4.6 * sm((t - SNOW) / .8) * (1 - sm((t - 11) / 1)) - .55 * sm((t - 11.3) / 1)); white(ctx, W, H, .34 * sm((t - SNOW - .2) / 1) * (1 - sm((t - 11) / .9)), '#f4fbff'); if (t > SNOW) white(ctx, W, H, .5 * Math.exp(-(t - SNOW) * 9), '#e6f8ff');
      white(ctx, W, H, 1 - t / .35); } },
].map((s) => ({ ...s, reel: 'dino', over(ctx, t, W, H, x) { s.over?.(ctx, t, W, H, x); ctx.setTransform(1, 0, 0, 1, 0, 0); MG[s.id]?.(ctx, t, W, H, x); s.top?.(ctx, t, W, H, x); } }));

// ── 릴스 커버 (글자는 프로필 격자 3:4 안쪽 y 240~1680에만) ──
const cover = (id, setup, cam, over) => ({ id, dur: 1, reel: 'dino', setup, cam: () => cam, over(ctx, t, W, H, x) { over(ctx, W, H, x); ctx.setTransform(1, 0, 0, 1, 0, 0); } });
SCENES.push(
  // A: 하늘을 보고 겁먹은 티라노 + 3D 운석
  cover('coverA', (w) => ({ u: rex(w, 1448, 1545, 1, [[0, 'up', 60, { a: .12, ...FEAR }]]) }), { x: 1543, y: 1386, z: 6.5 }, (ctx, W, H, { o, c }) => {
    tint(ctx, W, H, .55, '#d0602f'); const g = ctx.createRadialGradient(900, 720, 60, 900, 720, 1100); g.addColorStop(0, 'rgba(255,190,90,.35)'); g.addColorStop(1, 'rgba(255,120,40,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    sweat(ctx, o.u, c, W, H, .55); ctx.save(); const p = M3.place(.84); ctx.translate(925, 775); ctx.scale(1.75, 1.75); ctx.translate(-p.x, -p.y); M3.draw(ctx, .84, 1.3, .3); ctx.restore();
    G.txt(ctx, '범인은', 540, 385, 150, '#fff', { r: -.03 }); G.txt(ctx, '운석이 아니다', 540, 560, 172, G.YEL, { r: -.03 }); }),
  // B: 꽁꽁 언 티라노 얼굴
  cover('coverB', (w) => { const u = rex(w, 1440, 1562, 1, [[0, 'gape', 60, { a: .12, ...FEAR }]]); u.update(1 / 60); Object.assign(u, { hp: 0, chill: 1, iced: 99, ghosted: true }); spikes(w, 1405, 1560, 1.25, 'ground', 4); spikes(w, 1590, 1572, 1.05, 'ground', 9); spikes(w, 1500, 1602, .62, 'top', 6); spikes(w, 1412, 1608, .5, 'top', 13); spikes(w, 1590, 1606, .5, 'top', 17); return { u }; }, { x: 1528, y: 1444, z: 6.9 }, (ctx, W, H) => {
    tint(ctx, W, H, .75, '#a9d6f0'); blizzard(ctx, W, H, 1.7, .5); G.frost(ctx, W, H, .62);
    G.txt(ctx, '공룡이 멸종한', 540, 385, 136, '#fff'); G.txt(ctx, '진짜 이유', 540, 555, 210, G.YEL, { r: -.03 }); }),
  // C: 눈밭에 꼬리만 남은 티라노와 카메라를 보는 매머드
  cover('coverC', (w) => { const m = w.spawn('mammoth', 1462, 1590, 0); Object.assign(m, { choose: () => false, called: true, think() { m.target = null; m.retarget = 9; } }); const mu = m.update.bind(m); m.update = (dt) => { m.vx = m.vy = 0; mu(dt); m.x = m.prevX = 1462; m.y = m.prevY = 1590; m.view.set(1.12); m.P.yaw = 12; m.P.head = 3; };
    w.particles.spawn({ kind: 'custom', x: 0, y: 0, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => { g.fillStyle = '#eef7fb'; g.fillRect(0, 0, 3000, 3000); for (const [x, y, a, b] of [[1400, 1420, 90, 20], [1610, 1400, 100, 22], [1590, 1508, 80, 22], [1390, 1690, 80, 20]]) mound(g, x, y, a, b); g.save(); g.translate(1578, 1492); g.scale(1.35, 1.35); tailTip(g, 0, 0, .3, 1); g.restore(); } }); return { m }; }, { x: 1510, y: 1500, z: 5 }, (ctx, W, H) => {
    tint(ctx, W, H, .25, '#b9d8ea'); blizzard(ctx, W, H, 2.3, .4); G.txt(ctx, '공룡', 540, 385, 170, '#fff'); G.txt(ctx, '어디 갔어?', 540, 565, 200, G.YEL, { r: -.03 }); }),
);
