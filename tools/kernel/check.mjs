// 웹어셈블리 계산(kernel.c)이 JS 계산과 똑같은 점 기록을 내는지, 얼마나 빠른지: 섞은 전투를 돌리며 둘로 기록해 비교.  node tools/kernel/check.mjs
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, out = root + 'tools/kernel/.check.tmp.mjs';
await build({ stdin: { contents: `import './tools/det-check/stubs.js'; export { World } from './src/core/World.js'; export { Rec } from './src/gfx/Rec.js'; export { seed, simRun, setMirror } from './src/core/rng.js';`, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
  plugins: [{ name: 'glob', setup(b) { b.onLoad({ filter: /Sfx\.js$/ }, async (a) => ({ contents: [...(await import('node:fs')).readFileSync(a.path, 'utf8').matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => `export const ${m[1]} = () => {};`).join('\n') })); } }] });
const { World, Rec, seed, simRun, setMirror } = await import(out); rmSync(out);
const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true }); document.createElement = () => ({ width: 1, height: 1, getContext: () => any });
const F = +process.argv[2] || 300, mix = { soldier: 12, viking: 6, tanker: 5, ape: 5, rhino: 3, dog: 9, chicken: 14, trex: 2, mammoth: 2, dragon: 2, golem: 2, saber: 4, icewitch: 3, eagle: 3, ballista: 2, grenadier: 4 };
setMirror(true); seed(5); const w = new World(); w.bounds = { x0: 40, y0: 100, x1: 1900, y1: 1150 }; w.midX = 970; w.setTeamMode(true);
simRun(() => { let i = 0; for (const T in mix) for (let k = 0; k < mix[T]; k++, i++) w.spawn(T, i % 2 ? 1750 - (i * 97) % 700 : 190 + (i * 97) % 700, 100 + 1050 * ((i * 0.381966) % 1)); }); w.start();
const A = new Rec(), B = new Rec(); for (const r of [A, B]) r.slot = () => ({ t: r, x: 1, y: 1, w: 2048, h: 512 }); await B.boost();
// 오목한 다각형을 나눈 방식을 외워 두는 순서는 둘이 달라도 됨(모양은 같음). FRESH=1이면 매번 잊게 해서 나머지 계산이 완전히 같은지 봄
if (process.env.FRESH) for (const r of [A, B]) { const p = r.paint; r.paint = function (c) { this.topo.clear(); this.K?.x.setHeap(this.K.base, this.K.base + (2 << 20)); p.call(this, c); }; const q = r.raw; r.raw = function (...a) { this.topo.clear(); q.apply(this, a); }; }
const t = [0, 0]; let bad = 0, big = 0, recs = 0;
for (let f = 0; f < F; f++) {
  simRun(() => w.update(1 / 60)); if (f % 3) continue; const out = [];
  [A, B].forEach((r, k) => { if (process.env.ONLY && +process.env.ONLY !== k) { out.push({ n: 0, U: [] }); return; } const s = performance.now(); r.take(1500, 900); r.mark(0); r.setTransform(0.75, 0, 0, 0.75, 0, 0); for (const u of w.units) if (!u.wraith) { u.drawShadow(r, 0.5); w.drawUnit(r, u, 0.5); } w.drawTop(r, 0.5); const o = r.give(); if (f > F / 3) t[k] += performance.now() - s; out.push(o); });
  const [a, b] = out; if (a.n !== b.n) { bad++; if (bad < 4) console.log('개수 다름', f, a.n, b.n); continue; }
  recs += a.n; for (let i = 0; i < a.n * 4; i++) if (a.U[i] !== b.U[i]) big++;
}
console.log(`기록 ${recs}개 중 다른 칸 ${big}, 개수 다른 장면 ${bad} | JS ${t[0].toFixed(0)}ms, 웹어셈블리 ${t[1].toFixed(0)}ms`);
process.exit(process.env.FRESH && (bad || big) ? 1 : 0);
