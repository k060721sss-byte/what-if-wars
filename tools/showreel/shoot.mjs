// 전 장면 프레임 촬영: OUT=/tmp/reel node tools/showreel/shoot.mjs [장면,장면]  → OUT/<장면>/00000.jpg… + OUT/reel.json(길이·효과음)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const LIST = process.env.LIST || 'scenes.js';   // 장면표 파일 (릴스는 dino.js)
const OUT = process.env.OUT || '/tmp/reel', only = process.argv[2]?.split(',');
fs.mkdirSync(OUT, { recursive: true });
const srv = spawn('npx', ['vite', '--config', 'tools/showreel/vite.config.js'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch();
// 장면 시작 프레임을 누적 시간에서 반올림 (박자가 밀리지 않게)
const t0 = await b.newPage(); await t0.goto('http://localhost:5198/tools/showreel/render.html?scene=ape'); const SCENES = await t0.evaluate(async (f) => (await import(`/tools/showreel/${f}`)).SCENES.map((s) => ({ id: s.id, dur: s.dur, punch: s.punch })), LIST); await t0.close();
let acc = 0; const plan = SCENES.map((s) => { const f0 = Math.round(acc * 60); acc += s.dur; return { id: s.id, f0, n: Math.round(acc * 60) - f0, punch: (s.punch || []).map((t) => Math.round(t * 60)) }; });
const jobs = plan.filter((p) => !only || only.includes(p.id));
await Promise.all([0, 1, 2, 3].map(async () => {
  while (jobs.length) {
    const j = jobs.shift(), dir = `${OUT}/${j.id}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    const p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); p.on('pageerror', (e) => console.log(j.id, e.message));
    await p.goto(`http://localhost:5198/tools/showreel/render.html?scene=${j.id}`); await p.waitForFunction(() => window.R?.ready, null, { timeout: 120000 });
    const start = await p.evaluate(() => R.counts());
    for (let i = 0; i < j.n; i++) {
      const u = await p.evaluate(() => { R.advance(); return R.render(0.95); });
      fs.writeFileSync(`${dir}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
    }
    fs.writeFileSync(`${dir}/meta.json`, JSON.stringify({ sfx: await p.evaluate(() => R.sfx()), start })); await p.close();
    console.log(j.id, j.n, JSON.stringify(start));
  }
}));
fs.writeFileSync(`${OUT}/reel.json`, JSON.stringify(plan));
await b.close(); process.kill(-srv.pid);
