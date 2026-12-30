// 웹어셈블리 계산(kernel.c)이 JS 계산과 똑같은 점 기록을 내는지, 얼마나 빠른지: 섞은 전투를 돌리며 둘로 기록해 비교.  node tools/kernel/check.mjs
import { build } from 'esbuild';
import { rmSync } from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, out = root + 'tools/kernel/.check.' + process.pid + '.mjs';
await build({ stdin: { contents: `import './tools/det-check/stubs.js'; export { World } from './src/core/World.js'; export { GL2D } from './src/gfx/GL2D.js'; export { seed, simRun, installDeterminism } from './src/core/rng.js';`, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
  plugins: [{ name: 'glob', setup(b) { b.onLoad({ filter: /Sfx\.js$/ }, async (a) => ({ contents: [...(await import('node:fs')).readFileSync(a.path, 'utf8').matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => `export const ${m[1]} = () => {};`).join('\n') })); } }] });
const { World, GL2D, seed, simRun, installDeterminism } = await import(out); rmSync(out);
const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true }); document.createElement = () => ({ width: 1, height: 1, getContext: () => any });
const F = +process.argv[2] || 300, mix = { soldier: 12, viking: 6, tanker: 5, ape: 5, rhino: 3, dog: 9, chicken: 14, trex: 2, mammoth: 2, dragon: 2, golem: 2, saber: 4, icewitch: 3, eagle: 3, ballista: 2, grenadier: 4 };
installDeterminism(); seed(5); const w = new World(); w.bounds = { x0: 40, y0: 100, x1: 1900, y1: 1150 }; w.midX = 970; w.setTeamMode(true);
simRun(() => { let i = 0; for (const T in mix) for (let k = 0; k < mix[T]; k++, i++) w.spawn(T, i % 2 ? 1750 - (i * 97) % 700 : 190 + (i * 97) % 700, 100 + 1050 * ((i * 0.381966) % 1)); }); w.start();
// 그래픽카드 대신 아무것도 안 하는 canvas. 넘기기 직전(flush)의 기록만 베껴 둠
class Dry extends GL2D { flush() { this.cut(); if (this.n || this.vn) this.got.push(this.U.slice(0, this.n * 4), this.V.slice(0, this.vn * 4)); super.flush(); } }
const A = new Dry({ width: 1500, height: 900, getContext: () => any, addEventListener() {} }), B = new Dry({ width: 1500, height: 900, getContext: () => any, addEventListener() {} });
if (process.env.SMALL) { const K = B; const b = K.boost; K.boost = async function () { await b.call(this); this.next.V = this.next.V.subarray(0, 400); const r = this.next.reserve; r(4096); this.next.V = this.next.V.subarray(0, 400); }; }   // SMALL=1: 자리가 넘쳐 JS로 돌아가는 길도 확인
if (!process.env.SAME) await B.boost();
// 오목한 다각형을 나눈 방식을 외워 두는 순서는 둘이 달라도 됨(모양은 같음). FRESH=1이면 매번 잊게 해서 나머지 계산이 완전히 같은지 봄
// (같은 장면을 두 번 그리면 불꽃 떨림 같은 난수 때문에 0.02%쯤은 원래 다름: SAME=1이면 둘 다 JS)
if (process.env.FRESH) for (const r of [A, B]) { const p = r.paint; r.paint = function (c) { this.topo.clear(); this.K?.x.setHeap(this.K.base, this.K.base + (2 << 20)); p.call(this, c); }; const q = r.raw; r.raw = function (...a) { this.topo.clear(); q.apply(this, a); }; }
const t = [0, 0]; let bad = 0, big = 0, recs = 0;
for (let f = 0; f < F; f++) {
  simRun(() => w.update(1 / 60)); if (f % 3) continue; const out = [];
  [A, B].forEach((r, k) => {
    r.got = []; if (process.env.ONLY && +process.env.ONLY !== k) return out.push([]);
    const s = performance.now(); r.begin(); r.setTransform(0.75, 0, 0, 0.75, 0, 0); w.render(r, 0.5, false); r.end(); if (f > F / 3) t[k] += performance.now() - s; out.push(r.got);
  });
  const [a, b] = out; if (a.length !== b.length || a.some((x, i) => x.length !== b[i].length)) { bad++; if (bad < 4) console.log('개수 다름', f, a.map((x) => x.length / 4).join(), b.map((x) => x.length / 4).join()); continue; }
  a.forEach((x, i) => { recs += x.length / 4; for (let q = 0; q < x.length; q++) if (x[q] !== b[i][q]) big++; });
}
console.log(`기록 ${recs}개 중 다른 칸 ${big}, 개수 다른 장면 ${bad} | JS ${t[0].toFixed(0)}ms, 웹어셈블리 ${t[1].toFixed(0)}ms`);
process.exit(process.env.FRESH && (bad || big > recs / 1000) ? 1 : 0);
