// 유닛마다 전투 중에 생기는 칸(필드)을 모아 src/units/fields.js를 만듦.  node tools/fields/build.mjs
//  칸이 생기는 순서가 유닛마다 다르면 브라우저가 유닛을 저마다 다른 모양으로 보고 느리게 읽음 (전투 계산 1.4배, 그림 코드 1.15배 차이).
//  그래서 태어날 때 모두 같은 순서로 미리 만들어 둠. 목록에 없는 칸이 생겨도 결과는 같고 조금 느려질 뿐. 유닛을 새로 넣거나 크게 고치면 다시 돌릴 것
import { build } from 'esbuild';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, out = root + 'tools/fields/.run.' + process.pid + '.mjs', dest = root + 'src/units/fields.js';
const src = `import './tools/det-check/stubs.js'; export { World } from './src/core/World.js'; export { DEFS } from './src/units/defs.js'; export { seed, simRun, installDeterminism } from './src/core/rng.js';`;
if (!existsSync(dest)) writeFileSync(dest, '');
await build({ stdin: { contents: src, resolveDir: root }, bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', plugins: [{ name: 'pre', setup(b) {
  b.onLoad({ filter: /Sfx\.js$/ }, (a) => ({ contents: [...readFileSync(a.path, 'utf8').matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => `export const ${m[1]} = () => {};`).join('\n') }));
  b.onLoad({ filter: /units\/fields\.js$/ }, () => ({ contents: 'export const settle = () => {};' }));
} }] });
const { World, seed, simRun, installDeterminism } = await import(out); rmSync(out);
const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, set: () => true });
document.createElement = () => ({ width: 1, height: 1, getContext: () => any }); globalThis.Path2D = function () { return any; };
const mix = { soldier: 6, viking: 5, tanker: 4, ape: 4, rhino: 3, dog: 6, chicken: 6, trex: 2, mammoth: 2, dragon: 2, golem: 2, saber: 5, soulmage: 3, icewitch: 3, eagle: 4, ballista: 3, grenadier: 4 };
const seen = {};
installDeterminism();
for (let s = 1; s <= 8; s++) {
  seed(s * 77); const w = new World(); w.bounds = { x0: 40, y0: 100, x1: 1900, y1: 1150 }; w.midX = 970; w.setTeamMode(s % 2 === 1); let i = s;
  simRun(() => { for (const T in mix) for (let k = 0; k < mix[T]; k++, i++) w.spawn(T, i % 2 ? 1750 - (i * 97) % 700 : 190 + (i * 97) % 700, 100 + 1050 * ((i * 0.381966) % 1)); }); w.start();
  for (let f = 0; f < 1800; f++) { simRun(() => w.update(1 / 60)); if (f % 4 === 0) w.render(any, 0.5, false); for (const u of w.units) { const q = (seen[u.type] ||= new Set()); for (const k of Object.keys(u)) q.add(k); } }
}
const born = {}; { const w = new World(); w.bounds = { x0: 40, y0: 100, x1: 1900, y1: 1150 }; for (const T in mix) born[T] = new Set(Object.keys(w.spawn(T, 500, 500))); }
let js = '// tools/fields/build.mjs가 만든 파일. 직접 고치지 말 것. 왜 필요한지도 거기에\nconst F = {\n';
for (const T in mix) js += `  ${T}(u) {${[...seen[T]].filter((k) => !born[T].has(k)).sort().map((k) => ` if (u.${k} === undefined) u.${k} = undefined;`).join('')} },\n`;
js += '};\nexport const settle = (u) => { const f = F[u.type]; if (f !== undefined) f(u); };\n';
writeFileSync(dest, js); for (const T in mix) console.log(T, born[T].size, '→', seen[T].size);
process.exit(0);
