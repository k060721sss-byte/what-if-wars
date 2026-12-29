// 릴스 "공룡이 멸종한 진짜 이유" 장면 (사용: sheet.mjs / shoot.mjs 와 같음)
import { freezeDead } from '../../src/core/Frost.js';
const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
const sm = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const SPOT = [[1480, 1640, 1], [1375, 1540, 1], [1625, 1535, -1], [1500, 1440, 1], [1385, 1345, 1], [1620, 1335, -1]];
const herd = (w) => SPOT.map(([x, y, f]) => { const u = w.spawn('trex', x, y, 0); u.facing = f; u.base.set?.(f > 0 ? 0.25 : Math.PI - 0.25); return u; });
// 싸우지 않고 자세만 잡는 배우. mode: 'roar' | 'watch' | 'idle'
const actor = (u, mode, delay = 0) => {
  const sky = { alive: true, airborne: true, alt: 500, x: u.x + u.facing * 60, y: u.y - 40, H: 40 }; let t = 0, on = false;
  u.update = (dt) => {
    u.prevX = u.x; u.prevY = u.y; u.time += dt; u.stateTime += dt; t += dt;
    if (mode === 'roar' && t > delay && !on) { on = true; u.start('roar'); }
    if (on && u.atk) { u.at += dt; if (u.at > 1.4) { u.atk = null; } }
    u.target = mode === 'watch' && t > delay ? sky : null; if (!u.atk) u.state = 'watching';
    u.look(dt, u.facing > 0 ? 0.25 : Math.PI - 0.25); u.computePose(dt);
  };
};
const statue = (u, hold) => { u.onDie = () => { freezeDead(u); u.iced = hold; }; };
const fire = (ctx, x, y, r) => {   // 떨어지는 불덩이
  for (let i = 12; i >= 0; i--) { const k = i / 12, X = x + k * r * 3.4, Y = y - k * r * 5.2, R = r * (1 - k * 0.72);
    ctx.globalAlpha = 0.85 - k * 0.7; ctx.fillStyle = ['#ffe9a8', '#ffc247', '#ff8a2b', '#e4531c'][Math.min(3, Math.floor(k * 5))]; ctx.beginPath(); ctx.arc(X, Y, R, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.fillStyle = '#fff6d8'; ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, 7); ctx.fill();
};
export const SCENES = [
  { id: 'd1', dur: 2, warm: 0.2, setup(w) { herd(w).forEach((u, i) => actor(u, 'roar', 0.05 + i * 0.05)); }, cam: (t) => ({ x: 1500, y: 1375, z: lerp(2.7, 3, t / 2), r: 0.02 }) },
  { id: 'd2', dur: 2.2, warm: 0.2, setup(w) { herd(w).forEach((u, i) => actor(u, 'watch', 0.1 + i * 0.12)); }, cam: (t) => ({ x: 1500, y: lerp(1420, 1330, sm(t / 2)), z: 2.7 }),
    over(ctx, t, W, H) { const k = t / 2.2; ctx.globalAlpha = 0.42 * sm(k * 1.4); ctx.fillStyle = '#5a2410'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; fire(ctx, lerp(W * 1.0, W * 0.6, k * k), lerp(-80, H * 0.3, k * k), lerp(20, 150, k * k)); } },
  { id: 'd3', dur: 1.8, warm: 0.3, setup(w) {
      const s = w.spawn('icewitch', 1500, 1530, 1); s.facing = 1; s.update = (dt) => { s.time += dt; s.view.look(dt, 0, 0); s.computePose(dt); };
      for (const [x, y, f] of [[1360, 1500, 1], [1650, 1500, -1], [1400, 1420, 1], [1610, 1400, -1]]) { const u = w.spawn('trex', x, y, 0); u.facing = f; actor(u, 'idle'); }
    }, cam: (t) => ({ x: 1500, y: 1420, z: lerp(2.9, 3.3, sm(t / 1.6)) }) },
  { id: 'd4', dur: 9, warm: 0, setup(w) {
      const T = [[1500, 1200], [1360, 1120], [1640, 1120], [1430, 1010], [1580, 1000], [1500, 900]].map(([x, y]) => { const u = w.spawn('trex', x, y, 0); statue(u, 1.6); return u; });
      const M = []; for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) M.push(w.spawn('icewitch', 1500 + (c - 4) * 52 + (r % 2) * 26, 1560 + r * 52, 1));
      return { T, M };
    }, cam: (t) => ({ x: 1500, y: lerp(1500, 1290, sm(t / 1.5)), z: lerp(3, 1.75, sm(t / 1.5)) }) },
  { id: 'd5', dur: 3, warm: 0.6, setup(w) {
      const m = w.spawn('mammoth', 1300, 1580, 0); w.spawn('icewitch', 2600, 1560, 1); const s = [[1400, 1330, 1], [1620, 1400, -1]].map(([x, y, f]) => { const u = w.spawn('trex', x, y, 0); u.facing = f; actor(u, 'roar', 0); u.computePose(1 / 60); return u; });
      return { m, s };
    }, tick(w, o, g) { if (g > 0.45 && !o.z) { o.z = 1; for (const u of o.s) { u.hp = 0; u.iced = 99; u.ghosted = true; } } }, cam: () => ({ x: 1500, y: 1395, z: 2.6 }) },
];
