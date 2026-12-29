// 릴스 "공룡이 멸종한 진짜 이유" 장면표. 촬영: LIST=dino.js OUT=/tmp/dino node tools/showreel/shoot.mjs → dino.py 로 합성
import { freezeDead, chill } from '../../src/core/Frost.js';
import { STAND } from '../../src/units/trexArt.js';
import * as FX from '../../src/fx/effects.js';
import { mist, chips, frostRing } from '../../src/fx/frost.js';
import { log } from './sfxrec.js';
import { MG } from './dino-mg.js';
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
// 불덩이: 화면 좌표, 진행 방향 각도 a
const flame = (ctx, x, y, r, a, t) => {
  ctx.save(); ctx.translate(x, y); const g = ctx.createRadialGradient(0, 0, r * .5, 0, 0, r * 5); g.addColorStop(0, 'rgba(255,190,80,.75)'); g.addColorStop(1, 'rgba(255,120,30,0)'); ctx.fillStyle = g; ctx.fillRect(-r * 5, -r * 5, r * 10, r * 10);
  ctx.rotate(a); ctx.lineJoin = 'round';
  const drop = (R, L, c, lw) => { ctx.beginPath(); ctx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2); const n = 5; for (let i = 0; i <= n; i++) { const k = 1 - i / n * 2, y0 = k * R, e = L * (1 - .45 * Math.abs(k)) * (.86 + .14 * Math.sin(t * 38 + i * 2.1)); ctx.lineTo(-e * (i % 2 ? .62 : 1), y0 * .55); } ctx.closePath(); if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = '#2a2524'; ctx.stroke(); } ctx.fillStyle = c; ctx.fill(); };
  drop(r, r * 5.2, '#e4531c', Math.min(12, r * .16)); drop(r * .8, r * 3.8, '#ff8a2b'); drop(r * .6, r * 2.5, '#ffc93f'); drop(r * .38, r * 1.2, '#fff3c4'); ctx.restore();
};
const tint = (ctx, W, H, k, c = '#7a2408') => { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = k; ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.restore(); };
const white = (ctx, W, H, k, c = '#fffdf6') => { if (k > 0) { ctx.globalAlpha = cl(k); ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; } };
// 만화 집중선
const rays = (ctx, W, H, t, k, cy = .5) => { const s = Math.floor(t * 20); ctx.fillStyle = '#2a2524'; ctx.globalAlpha = .8 * k; for (let i = 0; i < 64; i++) { const r = Math.abs(Math.sin(i * 91.7 + s * 13.1)), a = (i + r) / 64 * TAU, d = .0045 + .009 * r, R0 = H * (.44 + .12 * r), R = H, X = W / 2, Y = H * cy; ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * R0 * .8, Y + Math.sin(a) * R0); ctx.lineTo(X + Math.cos(a - d) * R, Y + Math.sin(a - d) * R); ctx.lineTo(X + Math.cos(a + d) * R, Y + Math.sin(a + d) * R); ctx.fill(); } ctx.globalAlpha = 1; };
const smoke = (w, x, y, n, spread, life) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * spread, s = 26 + Math.random() * 34, L = life * (.55 + Math.random() * .6), c = ['#d9cfbd', '#c9bda8', '#e8e0d0'][i % 3];
  w.particles.spawn({ kind: 'custom', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * .5 + 30, z: 20 + Math.random() * 60, vx: Math.cos(a) * 60, vy: Math.sin(a) * 25, vz: 20 + Math.random() * 25, drag: 1.4, size: s, maxLife: L, layer: 'top',
    drawFn: (g, p) => { const k = p.life / p.maxLife, X = p.x, Y = p.y - p.z; g.globalAlpha = (1 - k) ** .7; g.beginPath(); g.arc(X, Y, p.size * (1 + k * .7), 0, TAU); g.fillStyle = c; g.fill(); g.globalAlpha = 1; } }); } };
const crater = (w, x, y) => w.particles.spawn({ kind: 'custom', x, y, z: 0, size: 1, maxLife: 1e9, layer: 'ground', drawFn: (g) => { for (const [r, c] of [[70, '#b9a88c'], [58, '#8f7d64'], [44, '#75654f']]) { g.beginPath(); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, q = r * (1 + .09 * Math.sin(i * 7.3)); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * .4); } g.closePath(); g.fillStyle = c; g.fill(); } } });
const FEAR = { scared: 1, shake: 1 };

const HERD = [[1395, 1500, 1], [1610, 1440, -1], [1360, 1335, 1], [1640, 1290, -1], [1490, 1615, 1]];
export const SCENES = [
  // 한 컷: 고릴라를 물어 패대기쳐 던지고, 달려드는 코뿔소까지 물어 내팽개침 (게임 속 실제 동작)
  { id: 'hunt', seed: 2, dur: 4.05, warm: .22, setup(w) {
      const u = w.spawn('trex', 1400, 1500, 0), a = w.spawn('ape', 1532, 1502, 1), r = w.spawn('rhino', 1790, 1504, 1); for (const e of [a, r]) { e.def = { ...e.def, mass: 1 }; e.mass = 1; } for (const e of [u, a, r]) Object.defineProperty(e, 'flash', { get: () => 0, set() {} }); u.takeHit = () => {}; u.stun = () => {}; u.facing = 1; u.roarCD = 99; u.stompCD = 99; u.tailCD = 99; u.pounceCD = 99; a.hp = 60; r.hp = 95; u.target = a; u.retarget = 1; u.start('bite'); u.won = true;
      const ua = a.update.bind(a); a.update = (dt) => { a.target = null; a.retarget = 9; ua(dt); };
      return { u, a, r };
    }, cam(t, w, o) { const X = o.u.x + 106; o.cx = o.cx == null ? X : o.cx + (X - o.cx) * .05; return { x: o.cx, y: 1368, z: 4.05 }; } },
  // 한 컷: 최강의 포식자 한 마리 포효 → 하늘이 붉어지고 → 올려다보며 겁먹음
  { id: 'king', dur: 4.5, setup(w) { const u = rex(w, 1455, 1520, 1, [[0, 'low', 10, { a: .12 }], [.32, 'roar', 15, { a: .12, shake: .7 }], [1.65, 'prowl', 5, { a: .12 }], [2.35, 'gape', 5, { a: .12 }], [2.6, 'up', 4, { a: .12, ...FEAR }]]); return { u }; },
    tick(w, o, g) { if (g > .4 && !o.z) { o.z = 1; say('ROAR2', 1.1); w.camera.shake(9); FX.dust(w.particles, 1500, 1522, 10, 1.6); } if (g > 2.5 && !o.y) { o.y = 1; say('GASP', .8); } },
    cam: (t) => ({ x: 1541, y: lerp(1424, 1404, sm((t - 2.4) / 1)), z: lerp(5.1, 5.6, sm(t / 4.5)) }),
    over(ctx, t, W, H, { o, c }) { if (t > .42 && t < 1.7) rays(ctx, W, H, t, .7 * (1 - sm((t - 1.4) / .3)), .55); const k = sm((t - 1.95) / 1); tint(ctx, W, H, .75 * k, '#c96a3a'); const q = sm((t - 1.95) / 2.2), g = ctx.createRadialGradient(W * .9, -60, 20, W * .9, -60, H * .62); g.addColorStop(0, `rgba(255,214,130,${.95 * q})`); g.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); if (t > 2.8) sweat(ctx, o.u, c, W, H, t); } },
  // 무리가 하늘을 보며 떨다가 눈을 질끈 감고 웅크림
  { id: 'fear', dur: 2.4, setup(w) { const T = HERD.map(([x, y, f], i) => rex(w, x, y, f, [[0, 'up', 9, { a: .12, ...FEAR }], [.8 + i * .09, 'cower', 6, { a: .12, scared: 1, shake: 1.6, walk: [f > 0 ? -14 : 14, 4, -.7] }], [1.55 + i * .05, 'duck', 11, { a: .12, scared: 'shut', shake: 1.6 }]])); say('FALL', 1); return { T }; },
    cam: () => ({ x: 1500, y: 1345, z: 2.5 }),
    over(ctx, t, W, H, { o, c }) { tint(ctx, W, H, .85, '#c2592c'); const k = (t / 2.4) ** 2; for (const u of o.T) sweat(ctx, u, c, W, H, t); flame(ctx, lerp(W * .98, W * .5, k), lerp(H * .2, H * .47, k), lerp(34, 330, k * k), Math.PI * .72, t); white(ctx, W, H, (t - 2.25) / .13); } },
  // 한 컷: 쾅 → 웅크려 떨다가 하나씩 눈을 뜸 → 마녀 → 날아다니며 전부 얼림 → 매머드
  { id: 'witch', dur: 12, setup(w) {
      crater(w, 1500, 1537); smoke(w, 1500, 1520, 60, 190, 1.3); say('BOOM', 1.2);
      const FZ = [4.95, 5.6, 6.4, 7.35], sh = { a: .12, scared: 'shut', shake: 2 };
      const T = [[1352, 1515, 1], [1375, 1385, 1], [1628, 1370, -1], [1650, 1508, -1]].map(([x, y, f], i) => rex(w, x, y, f, [[0, 'duck', 12, sh], [[2.35, 2.75, 2.6, 2][i], 'peek', 4, { a: .12, scared: 1, shake: .7 }], [3.1 + i * .06, 'huh', 4, { a: .12, scared: 0 }], [4.15 + i * .07, 'gape', 9, { a: .12, ...FEAR }], ...(i === 3 ? [[6.35, 'cower', 7, { a: .12, scared: 1, shake: 1, walk: [-66, 58, 2.2] }]] : [])]));
      const s = w.spawn('icewitch', 1500, 1535, 1), PATH = [[3.75, 1500, 1535, 0], [4.15, 1500, 1545, 70], [4.55, 1440, 1560, 95], [4.95, 1400, 1530, 150], [5.55, 1415, 1400, 165], [6, 1500, 1330, 175], [6.4, 1590, 1380, 170], [6.9, 1690, 1470, 150], [7.35, 1625, 1580, 165], [7.8, 1480, 1610, 120], [8.2, 1340, 1500, 190], [8.7, 1180, 1300, 330]];
      const pos = (t) => { let i = 0; while (i < PATH.length - 2 && t >= PATH[i + 1][0]) i++; const P = (j) => PATH[Math.max(0, Math.min(PATH.length - 1, j))], [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)], k = cl((t - b[0]) / (c[0] - b[0])); return [1, 2, 3].map((n) => .5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k ** 3)); };
      let t = 0; s.alt2 = 0; s.trail2 = []; const d0 = s.draw.bind(s);
      s.update = (dt) => { t += dt; s.prevX = s.x; s.prevY = s.y; s.time += dt; s.stateTime += dt;
        if (t < 3.75) { s.view.look(dt, t < 2.9 ? 0 : t < 3.3 ? -1 : 1, t < 2.9 ? 0 : .25, 12); s.vx = s.vy = 0; }
        else { const [x, y, z] = pos(t), q = Math.max(dt, 1e-4); s.vx = (x - s.x) / q; s.vy = (y - s.y) / q; s.x = x; s.y = y; s.alt2 = z; s.facing = Math.sign(s.vx) || 1; s.view.look(dt, s.vx, s.vy * .4, 10); s.tilt = (s.tilt || 0) + (Math.max(-.6, Math.min(.6, s.vx / 420)) - (s.tilt || 0)) * Math.min(1, dt * 7); s.state = 'move'; s.trail2.push([x, y - z - 26, t]); while (s.trail2.length && t - s.trail2[0][2] > .75) s.trail2.shift(); mist(w.particles, x, y, z + 14, 1, 13); chips(w.particles, x, y, z + 20, 1, .4, 2.6); }
        const vx = s.vx, vy = s.vy, m = s.def.speed * 1.4, l = Math.hypot(vx, vy); if (l > m) { s.vx *= m / l; s.vy *= m / l; } s.computePose(dt); s.vx = vx; s.vy = vy;
        T.forEach((u, i) => { if (!u.iced && t > FZ[i]) { u.hp = 0; u.chill = 1; u.iced = 99; u.ghosted = true; u.takeHit = () => {}; say('FREEZE', 1); frostRing(w.particles, u.x, u.y, 105, 12); mist(w.particles, u.x, u.y, 60, 12, 34); chips(w.particles, u.x, u.y, 70, 16, 1.2, 6); s.glowK = 1.6; } }); };
      s.draw = (g, a) => { g.save(); g.translate(0, -s.alt2); g.translate(s.x, s.y); g.rotate(s.tilt || 0); g.translate(-s.x, -s.y); d0(g, a); g.restore(); };
      const m = w.spawn('mammoth', 1040, 1650, 0); Object.assign(m, { choose: () => false, trample: () => {}, called: true, think() { m.target = null; m.retarget = 9; }, facing: 1 }); const mu = m.update.bind(m); let mt = 0;
      m.update = (dt) => { mt += dt; const go = sm((mt - 8.1) / .1) * (1 - sm((mt - 10.1) / .5)), x = m.x; m.vx = 215 * go; m.vy = 0; m.mo = 0; m.facing = 1; mu(dt); m.prevX = x; m.x = x + 215 * go * dt; m.y = m.prevY = 1650; };
      return { T, s, m };
    }, tick(w, o, g) { if (g > 10.35 && !o.call) { o.call = 1; o.m.callT = 1.4; say('mammoth_call_1', 1); } if (g > 9.9 && !o.brk) { o.brk = 1; o.T[3].iced = .02; say('BREAK', 1); }
      if (g > 5 && Math.random() < .5) w.particles.spawn({ kind: 'custom', x: 1500 + (Math.random() - .5) * 460, y: 1720, z: 640, vx: -40, vy: 0, vz: -170, size: 1.5 + Math.random() * 2, maxLife: 3.4, layer: 'top', drawFn: (c, p) => { c.beginPath(); c.arc(p.x, p.y - p.z, p.size, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.lineWidth = .5; c.strokeStyle = '#9fc6d6'; c.stroke(); } }); },
    cam: (t) => { const k = sm((t - 3.6) / 1.4), j = t < .5 ? Math.sin(t * 80) * 5 * (1 - t * 2) : 0; return { x: 1500 + j, y: lerp(1405, 1450, k), z: lerp(lerp(2.75, 3, sm(t / 3.5)), 2.42, k) }; },
    over(ctx, t, W, H, { o, c }) {
      const L = o.s.trail2; if (L.length > 2) { ctx.lineCap = 'round'; for (let i = 1; i < L.length; i++) { const k = i / L.length, a = scr(c, W, H, L[i - 1][0], L[i - 1][1]), b = scr(c, W, H, L[i][0], L[i][1]); for (const [w, col] of [[46, 'rgba(120,205,245,.28)'], [20, 'rgba(190,238,255,.6)'], [7, '#fff']]) { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineWidth = w * k; ctx.strokeStyle = col; ctx.globalAlpha = k * k * (i > L.length - 6 ? .35 : 1); ctx.stroke(); } } ctx.globalAlpha = 1; }
      tint(ctx, W, H, .55 * sm((t - 4.6) / 3), '#cfe6f2'); white(ctx, W, H, 1 - t / .35); white(ctx, W, H, (t - 11.7) / .28); } },
].map((s) => ({ ...s, reel: 'dino', over(ctx, t, W, H, x) { s.over?.(ctx, t, W, H, x); ctx.setTransform(1, 0, 0, 1, 0, 0); MG[s.id]?.(ctx, t, W, H, x); } }));
