// 그리기를 적어 두었다가(Tape) 일꾼에서 다시 그린 것(Player)이 바로 그린 것(GL2D)과 똑같은 점 기록을 내는지: 섞은 전투를 돌리며 비교.  node tools/tape-check/check.mjs [장면 수] [시드]
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, out = root + 'tools/tape-check/.check.' + process.pid + '.mjs';
await build({ stdin: { contents: `import './tools/det-check/stubs.js'; export { World } from './src/core/World.js'; export { Tape } from './src/gfx/Tape.js'; export { Player } from './src/gfx/Player.js'; export { GL2D } from './src/gfx/GL2D.js'; export { seed, simRun, installDeterminism } from './src/core/rng.js';`, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
  plugins: [{ name: 'glob', setup(b) { b.onLoad({ filter: /Sfx\.js$/ }, async (a) => ({ contents: [...(await import('node:fs')).readFileSync(a.path, 'utf8').matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => `export const ${m[1]} = () => {};`).join('\n') })); } }] });
const { World, Tape, Player, GL2D, seed, simRun, installDeterminism } = await import(out); rmSync(out);
const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true }); document.createElement = () => ({ width: 1, height: 1, getContext: () => any });
const F = +process.argv[2] || 300, mix = { soulmage: 3, soldier: 12, viking: 6, tanker: 5, ape: 5, rhino: 3, dog: 9, chicken: 14, trex: 2, mammoth: 2, dragon: 2, golem: 2, saber: 4, icewitch: 3, eagle: 3, ballista: 2, grenadier: 4 };
installDeterminism(); seed(+process.argv[3] || 5); const w = new World(); w.bounds = { x0: 40, y0: 100, x1: 1900, y1: 1150 }; w.midX = 970; w.setTeamMode(true);
simRun(() => { let i = 0; for (const T in mix) for (let k = 0; k < mix[T]; k++, i++) w.spawn(T, i % 2 ? 1750 - (i * 97) % 700 : 190 + (i * 97) % 700, 100 + 1050 * ((i * 0.381966) % 1)); }); w.start();
// 그래픽카드 대신 아무것도 안 하는 canvas. 넘기기 직전(flush)의 기록과 묶음만 베껴 둠
const dry = (C) => class extends C { flush() { this.cut(); if (this.n || this.vn) this.got.push(this.U.slice(0, this.n * 4), this.V.slice(0, this.vn * 4), Uint32Array.from(this.runs.slice(0, this.rn).flatMap((r) => [r.kind, r.start, r.count, r.ref]))); super.flush(); } };
const cv = () => ({ width: 1500, height: 900, getContext: () => any, addEventListener() {} });
globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return any; } transferToImageBitmap() { return { close() {} }; } };
const A = new (dry(GL2D))(cv()), P = new (dry(Player))(cv()); await A.boost(); await P.boost();
const paths = new Map(), imgs = new Map(); let took = [0, 0, 0], words = 0;
const T = new Tape({ width: 1500, height: 900, transferControlToOffscreen: () => null }, { postMessage(m) {
  if (!m.buf) return; const s = performance.now(); for (const q of m.imgs) imgs.set(q.id, q); P.got = []; P.begin(); P.play(new Float64Array(m.buf), m.n, paths, imgs); P.end(); took[2] += performance.now() - s; words += m.n; T.got({ seq: m.seq, buf: m.buf });
} });
let bad = 0, big = 0, recs = 0;
for (const r of [A, P]) { const p = r.paint; r.paint = function (c) { this.topo.clear(); this.K?.x.setHeap(this.K.base, this.K.base + (2 << 20)); p.call(this, c); }; const q = r.raw; r.raw = function (...a) { this.topo.clear(); q.apply(this, a); }; }   // 다각형 나눔을 외워 두는 순서는 달라도 되므로 매번 잊게 함
const scene = (r) => { r.begin(); r.setTransform(0.75, 0, 0, 0.75, 0, 0); w.render(r, 0.5, false); r.end(); };
for (let f = 0; f < F; f++) {
  simRun(() => w.update(1 / 60)); if (f % 3) continue;
  scene(T);   // 한 번 그리면 달라지는 떨림(난수)을 줄이려고 먼저 한 번
  const R = Math.random; let s = 9; const fix = () => { s = 9; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  A.got = []; fix(); let t = performance.now(); scene(A); took[0] += performance.now() - t; const a = A.got;
  fix(); t = performance.now(); const u = took[2]; scene(T); took[1] += performance.now() - t - (took[2] - u); const b = P.got; Math.random = R;
  if (a.length !== b.length || a.some((x, i) => x.length !== b[i].length)) { bad++; if (bad < 4) console.log('개수 다름', f, a.map((x) => x.length / 4).join(), b.map((x) => x.length / 4).join()); continue; }
  a.forEach((x, i) => { recs += x.length / 4; for (let q = 0; q < x.length; q++) if (x[q] !== b[i][q]) big++; });
}
console.log(`기록 ${recs}개 중 다른 칸 ${big}, 개수 다른 장면 ${bad} | 한 장면 평균 숫자 ${Math.round(words / (F / 3) / 2)}개`);
process.exit(bad || big > recs / 1000 ? 1 : 0);
