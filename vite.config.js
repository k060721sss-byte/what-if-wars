import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
// 쌍둥이 일꾼(src/gfx/twin.worker.js)은 소리를 안 내므로 소리 파일 묶음을 빼고 빈 함수로 바꿔 넣음 (받는 용량 절약)
const quiet = {
  name: 'quiet-worker', enforce: 'pre',
  load(id) {
    if (!/\/audio\/Sfx\.js$/.test(id)) return null;
    const names = [...readFileSync(id, 'utf8').matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => m[1]);
    return 'const f = () => {};\n' + names.map((n) => `export const ${n} = f;`).join('\n');
  },
};
export default defineConfig({ base: './', worker: { format: 'es', plugins: () => [quiet] } });
