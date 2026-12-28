// 썸네일 PNG: node tools/shorts/thumb.mjs <out.png> [insta] (vite 5199 필요)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5199/tools/shorts/dolly.html'); await p.waitForFunction(() => window.R?.ready, null, { timeout: 30000 });
fs.writeFileSync(process.argv[2], Buffer.from((await p.evaluate((i) => R.thumb(i), process.argv[3] === 'insta')).split(',')[1], 'base64')); await b.close();
