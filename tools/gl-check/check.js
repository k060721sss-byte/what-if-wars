// WebGL 그리기(gfx/GL2D.js)가 캔버스 2D와 같은 그림을 내는지 자세 시트의 모든 칸으로 비교
//  npm run dev 후 /tools/gl-check/?u=trex&s=0.75  (일부 칸만 &only=이름, 칸 크기 &w=·&h=) → 가장 많이 다른 칸들을 [2D | GL | 차이]로 보여 줌. 결과 숫자는 window.__done
import { World } from '../../src/core/World.js';
import { GL2D } from '../../src/gfx/GL2D.js';
import { installDeterminism, seed, simRun } from '../../src/core/rng.js';
import { SHEETS } from '../pose-sheet/scenes.js';

const q = new URLSearchParams(location.search), type = q.get('u') || 'soldier', S = +(q.get('s') || 1.2), top = +(q.get('n') || 4);
const sheet = SHEETS[type], CW = Math.ceil(+(q.get('w') || sheet.w || 150) * S), CH = Math.ceil(+(q.get('h') || sheet.h || 130) * S);
const mk = () => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; return c; };
const g2 = mk().getContext('2d', { willReadFrequently: true }), gl = (GL2D.AA = q.has('aa'), new GL2D(mk(), true)), rd = mk().getContext('2d', { willReadFrequently: true });
if (!q.has('js')) await gl.boost();   // js: 웹어셈블리 없이
installDeterminism();
const res = [], fail = [];
for (const c of sheet.cells) {
  seed(c.seed || 7);
  const w = new World(); w.bounds = { x0: -3000, y0: -3000, x1: 3000, y1: 3000 };
  let u, t;
  simRun(() => {
    u = w.spawn(type, 0, 0, 0); u.variance.scale = 1;
    if (c.at) { t = w.spawn(c.foe || 'dummy', c.at[0], c.at[1], 1); t.hp = t.maxHp = c.foeHp || 1e9; if (c.hold !== false) { const x = c.at[0], y = c.at[1]; t.update = function () { this.prevX = this.x = x; this.prevY = this.y = y; this.kx = this.ky = 0; }; } }
    if (u.popT !== undefined) u.popT = 9;
    c.init?.(u, t, w);
  });
  let ok = false;
  try { for (let k = 0; k < (c.max || 900) && !ok; k++) { simRun(() => { c.tick?.(u, t, w, k); w.update(1 / 60); }); ok = c.when(u, t, w, k); } } catch (e) { fail.push(c.n + ': ' + e.message + ' x=' + u.x + ' t=' + t?.x + ' ' + u.state + ' ' + u.atk); continue; }
  if (q.has('chill')) u.chill = 0.8;
  const draw = (g) => { g.save(); g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, CW, CH); g.translate(CW * (c.cx ?? sheet.cx ?? 0.5), CH * (c.cy ?? sheet.cy ?? 0.85)); g.scale(S, S); g.translate(-u.x, -u.y); w.render(g, 1, false); g.restore(); };
  draw(g2); gl.begin(); draw(gl); gl.end(); rd.drawImage(gl.canvas, 0, 0);
  const A = g2.getImageData(0, 0, CW, CH), B = rd.getImageData(0, 0, CW, CH), D = new ImageData(CW, CH);
  let sum = 0, big = 0, ink = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (Math.abs(A.data[i] - 244) + Math.abs(A.data[i + 1] - 240) > 4) ink++;
    sum += d; if (d > 64) big++; D.data[i] = D.data[i + 1] = D.data[i + 2] = 255 - Math.min(255, d * 2); D.data[i + 3] = 255;
  }
  res.push({ n: c.n, A, B, D, big: big / Math.max(1, ink) * 100, avg: sum / Math.max(1, ink), st: { ...gl.stats } });
}
if(q.has("only"))for(let i=res.length;i--;)if(!res[i].n.includes(q.get("only")))res.splice(i,1);
res.sort((a, b) => b.big - a.big);
const cv = document.getElementById('c'), g = cv.getContext('2d'), k = Math.min(top, res.length);
cv.width = CW * 3 + 8; cv.height = (CH + 18) * k; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
for (let i = 0; i < k; i++) { const r = res[i], y = i * (CH + 18); g.fillStyle = '#000'; g.font = '13px sans-serif'; g.fillText(`${r.n}  크게 다른 점 ${r.big.toFixed(2)}%`, 4, y + 13); g.putImageData(r.A, 0, y + 18); g.putImageData(r.B, CW + 4, y + 18); g.putImageData(r.D, CW * 2 + 8, y + 18); }
const m = (f) => res.reduce((s, r) => s + f(r), 0) / res.length;
window.__done = { type, fail, cells: res.length, big: +m((r) => r.big).toFixed(2), worst: res[0].n + ' ' + res[0].big.toFixed(2), avg: +m((r) => r.avg).toFixed(2), exact: +m((r) => r.st.exact).toFixed(1), ear: +m((r) => r.st.ear).toFixed(1), draws: +m((r) => r.st.draws).toFixed(0), verts: +m((r) => r.st.verts).toFixed(0) };
