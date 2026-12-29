// 릴스 "공룡이 멸종한 진짜 이유" 장면표. 촬영: LIST=dino.js OUT=/tmp/dino node tools/showreel/shoot.mjs → dino.py 로 합성
import { freezeDead, chill } from '../../src/core/Frost.js';
import { STAND } from '../../src/units/trexArt.js';
import * as FX from '../../src/fx/effects.js';
import { mist, chips } from '../../src/fx/frost.js';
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
    u.scared = !!o.scared; u.mv = o.walk ? 1 : 0; if (o.walk) { u.x += (o.walk[0] || 0) * dt; u.y += (o.walk[1] || 0) * dt; u.phase += dt * (o.walk[2] || 1.4); }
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
// 받힌 적: 빙글 돌며 하늘로 날아감 (그림만)
const toss = (e) => { const d = e.draw.bind(e); e.update = (dt) => { const f = e.fly; e.prevX = e.x; e.prevY = e.y; e.x += f[0] * dt; e.y += f[1] * dt; e.z0 += f[2] * dt; f[2] -= 900 * dt; e.rot += f[3] * dt; if (e.z0 < 0) e.remove = true; }; e.drawShadow = () => {};
  e.draw = (g, a) => { g.save(); g.translate(e.x, e.y - e.z0 - 40); g.rotate(e.rot); g.translate(-e.x, -e.y + 40); d(g, a); g.restore(); }; };
const HERD = [[1500, 1690, 1], [1370, 1590, 1], [1640, 1585, -1], [1505, 1500, -1], [1350, 1420, 1], [1650, 1410, -1]];
const FEAR = { scared: 1, shake: 1 };

export const SCENES = [
  // 카메라에 대고 포효
  { id: 'roar', dur: 1.15, setup(w) { const u = rex(w, 1500, 1500, 1, [[0, 'roar', 9, { a: .62, shake: .8 }]]); this.u = u; say('ROAR', 1.2); return { u }; },
    cam: (t) => ({ x: 1564 + Math.sin(t * 71) * 1.2, y: 1402 + Math.sin(t * 83) * 1.2, z: lerp(6.8, 9.6, out(t / 1.1)), r: -.05 }), over(ctx, t, W, H) { rays(ctx, W, H, t, 1); } },
  // 덩치 큰 적들을 날려 버리며 돌격
  { id: 'smash', dur: 1.5, warm: 0, speed: (t) => (t > .42 && t < .72 ? .3 : 1), setup(w, { rnd }) {
      const T = [[1500, 1330], [1380, 1250], [1625, 1240], [1290, 1330], [1710, 1330], [1500, 1160]].map(([x, y], i) => rex(w, x, y, x > 1500 ? -1 : 1, [[0, i % 2 ? 'roar' : 'prowl', 12, { a: .95, walk: [0, 330, 2.3] }], [.3, 'roar', 10, { a: .95, walk: [0, 330, 2.3], shake: .5 }]]));
      const E = []; for (let i = 0; i < 13; i++) { const e = w.spawn(i % 5 === 2 ? 'rhino' : 'ape', 1500 + (i < 7 ? (i - 3) * 82 : (i - 9.5) * 82) + rnd(-14, 14), 1500 + (i < 7 ? 0 : 110) + rnd(-10, 10), 1); const up = e.update.bind(e); e.update = (dt) => { if (e.alive) { e.prevX = e.x; e.prevY = e.y; } else up(dt); }; E.push(e); }
      return { T, E, n: 0 };
    }, tick(w, o) { for (const e of o.E) if (e.alive) for (const u of o.T) if (u.y > e.y - 46 && Math.abs(u.x - e.x) < 62) { const dx = (e.x - u.x) * 2 + (Math.random() - .5) * 80; e.fly = [dx * 3.2, 90 + Math.random() * 120, 520 + Math.random() * 260, (dx > 0 ? 1 : -1) * (6 + Math.random() * 5)]; e.hp = 0; e.z0 = 0; e.rot = 0; toss(e); w.camera.shake(9); if (o.n++ % 3 === 0) say('SLAM', .8); FX.dust(w.particles, e.x, e.y, 8, 1.6); break; } if (Math.random() < .5) { const u = o.T[Math.floor(Math.random() * 6)]; FX.dust(w.particles, u.x, u.y, 3, 1.2); } },
    cam: (t) => ({ x: 1500, y: lerp(1300, 1440, t / 1.5), z: lerp(2.5, 2.75, t / 1.5), r: .035 }) },
  // 무리 전체의 포효
  { id: 'herd', dur: 1.45, setup(w) { const T = HERD.map(([x, y, f], i) => rex(w, x, y, f, [[0, 'coil', 14, { a: .55 }], [.12 + i * .02, 'roar', 16, { a: .55, shake: .7 }]])); return { T }; },
    tick(w, o, g) { if (g > .14 && !o.z) { o.z = 1; say('ROAR2', 1.1); w.camera.shake(12); for (const u of o.T) FX.dust(w.particles, u.x, u.y, 7, 1.4); } }, cam: (t) => ({ x: 1500, y: 1440, z: t < .14 ? 2.5 : lerp(2.75, 2.95, (t - .14) / 1.3) }), over(ctx, t, W, H) { if (t > .14) rays(ctx, W, H, t, .55 * (1 - t / 2), .55); } },
  // 하늘이 붉어지고 한 마리가 올려다봄
  { id: 'look', dur: 1.7, setup(w) { const u = rex(w, 1470, 1520, 1, [[0, 'prowl', 9, { a: .3 }], [.38, 'up', 6, { a: .3, ...FEAR }]]); return { u }; },
    tick(w, o, g) { if (g > .3 && !o.z) { o.z = 1; say('GASP', .8); } }, cam: (t) => ({ x: 1545, y: lerp(1420, 1396, sm((t - .3) / .6)), z: lerp(5.6, 7, sm((t - .4) / 1.2)) }),
    over(ctx, t, W, H, { o, c }) { tint(ctx, W, H, .75 * sm(t / .7), '#c96a3a'); const k = sm(t / 1.6), g = ctx.createRadialGradient(W * .9, -60, 20, W * .9, -60, H * .62); g.addColorStop(0, `rgba(255,214,130,${.95 * k})`); g.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); if (t > .6) sweat(ctx, o.u, c, W, H, t); } },
  // 무리가 모두 하늘을 보며 벌벌 떨고 뒷걸음질
  { id: 'fear', dur: 2.1, setup(w) { const T = HERD.map(([x, y, f], i) => { const X = f > 0 ? x - 10 : x + 10; return rex(w, X, y + 40, i === 0 || i === 3 ? 1 : f, [[0, 'up', 9, { a: .3, ...FEAR }], [.75 + i * .1, 'cower', 7, { a: .3, scared: 1, shake: 1.7, walk: [f > 0 ? -16 : 16, 5, -.8] }]]); }); say('FALL', 1); return { T }; },
    cam: (t) => ({ x: 1500 + Math.sin(t * 60) * t * .9, y: 1400 + Math.sin(t * 73) * t * .9, z: lerp(2.35, 2.5, t / 2) }),
    over(ctx, t, W, H, { o, c }) { tint(ctx, W, H, .85, '#c2592c'); const k = (t / 2.1) ** 2; for (const u of o.T) sweat(ctx, u, c, W, H, t); flame(ctx, lerp(W * .98, W * .5, k), lerp(H * .2, H * .47, k), lerp(34, 330, k * k), Math.PI * .72, t); white(ctx, W, H, (t - 1.95) / .13); } },
  // 연기가 걷히면 마녀 하나
  { id: 'witch', dur: 2.5, setup(w) {
      crater(w, 1500, 1532); smoke(w, 1500, 1520, 60, 190, 1.15); say('BOOM', 1.2);
      const s = w.spawn('icewitch', 1500, 1530, 1); let t = 0; s.update = (dt) => { t += dt; s.prevX = s.x; s.prevY = s.y; s.time += dt; s.stateTime += dt; if (t < 1.25) s.view.look(dt, 0, 0); else s.view.look(dt, t < 1.65 ? -1 : 1, .25, 14); s.computePose(dt); };
      const T = [[1345, 1520, 1], [1655, 1515, -1], [1390, 1415, 1], [1620, 1405, -1]].map(([x, y, f], i) => rex(w, x, y, f, [[0, 'cower', 9, { a: .3, ...FEAR }], [1.15 + i * .1, 'huh', 5, { a: .3, scared: i % 2 }], [1.75 + i * .06, 'huh', 5, { a: .3 }]])); return { T, s };
    }, cam: (t) => ({ x: 1500 + (t < .5 ? Math.sin(t * 80) * 5 * (1 - t * 2) : 0), y: lerp(1375, 1405, sm((t - .8) / .9)), z: lerp(2.9, 3.7, sm((t - .8) / .9)) }), over(ctx, t, W, H) { white(ctx, W, H, 1 - t / .3); } },
  // 카메라가 빠지면 뒤에 대군 → 얼음 창 → 모두 얼음상
  { id: 'army', dur: 5.1, setup(w) {
      const T = [[1500, 1330], [1375, 1290], [1625, 1290], [1290, 1210], [1710, 1210], [1500, 1190]].map(([x, y], i) => { const u = w.spawn('trex', x, y, 0); u.hp = [230, 260, 270, 250, 260, 300][i]; u.maxHp = 710; u.roarCD = 9; u.onDie = () => { freezeDead(u); u.iced = i === 0 ? .55 : 99; say('FREEZE', .9); }; return u; });
      const M = [w.spawn('icewitch', 1500, 1560, 1)]; for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) M.push(w.spawn('icewitch', 1500 + (c - 4) * 50 + (r % 2) * 25 - 12, 1650 + r * 48, 1));
      for (const m of M) { m.cooldown = .75 + Math.random() * .35; const q = T.slice().sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x)), mu = m.update.bind(m); m.update = (dt) => { m.target = q.find((u) => u.alive) || null; m.retarget = 9; mu(dt); }; m.def = { ...m.def, range: 12, nearR: 0, nearFar: 0, novaR: 0 }; m.novaCD = 99; } for (const u of T) { const up = u.update.bind(u); u.update = (dt) => { u.vx *= .9; u.vy *= .9; up(dt); }; } return { T, M };
    }, cam: (t) => { const k = out((t - .12) / .75); return { x: 1500, y: lerp(1425, 1480, k) - 30 * sm((t - 2) / 2.5), z: lerp(4.1, 1.95, k) + .1 * sm((t - 2) / 3) }; } },
  // 매머드
  { id: 'mammoth', dur: 3.6, setup(w) {
      const T = [[1360, 1440, 1], [1665, 1450, -1], [1500, 1345, 1]].map(([x, y, f], i) => { const u = rex(w, x, y, f, [[0, i === 1 ? 'roar' : 'up', 99, { a: .3, scared: i !== 1 }]]); u.update(1 / 60); u.hp = 0; u.iced = 99; u.ghosted = true; u.chill = 1; u.takeHit = () => {}; return u; });
      const m = w.spawn('mammoth', 1225, 1610, 1), far = w.spawn('dummy', 3600, 1560, 0); far.update = () => {}; m.def = { ...m.def, speed: 150, runSpeed: 150 }; m.choose = () => false; m.trample = () => {}; m.called = true; m.think = () => { m.target = null; m.retarget = 9; }; m.facing = 1; let mt = 0; const mu = m.update.bind(m); m.update = (dt) => { const go = 1 - sm((mt - 1.75) / .5), x = m.x; mt += dt; m.vx = 125 * go; m.vy = 0; m.facing = 1; mu(dt); m.prevX = x; m.x = x + 125 * go * dt; m.y = m.prevY = 1610; }; return { T, m };
    }, tick(w, o, g) { o.m.mo = 0; if (!o.call && g > 2.05) { o.call = 1; o.m.callT = 1.3; say('mammoth_call_1', 1); } if (g > 1.75 && !o.z) { o.z = 1; const u = o.T[1]; u.iced = .02; say('BREAK', 1); } if (Math.random() < .5) w.particles.spawn({ kind: 'custom', x: 1500 + (Math.random() - .5) * 460, y: 1700, z: 640, vx: -40, vy: 0, vz: -170, size: 1.5 + Math.random() * 2, maxLife: 3.4, layer: 'top', drawFn: (c, p) => { c.beginPath(); c.arc(p.x, p.y - p.z, p.size, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.lineWidth = .5; c.strokeStyle = '#9fc6d6'; c.stroke(); } }); },
    cam: () => ({ x: 1500, y: 1440, z: 2.4 }), over(ctx, t, W, H) { tint(ctx, W, H, .55, '#cfe6f2'); white(ctx, W, H, (t - 3.3) / .28); } },
].map((s) => ({ ...s, reel: 'dino', over(ctx, t, W, H, x) { s.over?.(ctx, t, W, H, x); ctx.setTransform(1, 0, 0, 1, 0, 0); MG[s.id]?.(ctx, t, W, H, x); } }));
