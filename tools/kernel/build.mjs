// kernel.c → src/gfx/kernel.js (웹어셈블리를 글자로 바꿔 넣음). clang(wasm32) 필요:  node tools/kernel/build.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const dir = new URL('.', import.meta.url).pathname, out = dir + 'kernel.wasm';
execFileSync('clang', ['--target=wasm32', '-O3', '-nostdlib', '-ffreestanding', '-fno-builtin-memset', '-mnontrapping-fptoint', '-mbulk-memory', '-ffp-contract=off', '-Wl,--no-entry', '-Wl,--strip-all', '-Wl,--import-memory', '-Wl,-z,stack-size=16384', '-o', out, dir + 'kernel.c'], { stdio: 'inherit' });
const b = readFileSync(out); rmSync(out);
writeFileSync(dir + '../../src/gfx/kernel.js', `// 자동으로 만들어진 파일. 고치려면 tools/kernel/kernel.c를 고치고 node tools/kernel/build.mjs\nexport default '${b.toString('base64')}';\n`);
console.log('kernel', b.length, 'bytes');
