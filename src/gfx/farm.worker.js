// 그리기 일꾼: 본체와 똑같은 전투를 따라 돌리면서 맡은 유닛만 그려 기록을 넘김 (gfx/Farm.js)
import './shim.js';
import { World } from '../core/World.js';
import { resetUnitIds } from '../units/Unit.js';
import { resetDodgeIds } from '../ai/Dodge.js';
import { installDeterminism, uninstallDeterminism, setMirror, setRngState, rngState, simRun } from '../core/rng.js';
import { Rec } from './Rec.js';
import { check, putFields } from './mirror.js';

setMirror(true);
let w = new World();
const rec = new Rec(), run = {
  // 필드 맞추기 / 한 걸음 / 밖에서 지운 유닛 / 밖에서 부른 명령 / 처음부터
  f(e) { putFields(w, e[1]); },
  s(e) { setRngState(e[1]); simRun(() => w.update(1 / 60)); },
  r(e) { const S = new Set(e[1]); for (const u of w.units) if (S.has(u.id)) u.remove = true; },
  c(e) { resetUnitIds(e[4][0]); resetDodgeIds(e[4][1]); setRngState(e[3]); simRun(() => w[e[1]](...e[2])); },
  m(e) { if (e[1]) installDeterminism(); else uninstallDeterminism(); },
  z() { w = new World(); },
};
onmessage = ({ data: m }) => {
  const t0 = performance.now(), out = { k: m.k, seq: m.seq };
  try {
    for (const e of m.log) run[e[0]](e);
    if (!m.draw) return;
    if (check(w, rngState()) !== m.chk) { out.bad = '전투가 어긋남'; postMessage(out); return; }
    const t1 = performance.now(), d = m.draw, cost = new Float32Array(d.to - d.from + 2); let n = 0;   // cost: 바닥 | 유닛마다 | 맨 위
    d.lap = (i) => { cost[i < 0 ? 0 : i === 1e6 ? cost.length - 1 : i - d.from + 1] = rec.n - n; n = rec.n; };
    rec.take(d.W, d.H, m.buf); rec.setTransform(d.k, 0, 0, d.k, d.vx, d.vy); w.render(rec, d.a, false, d);
    const p = rec.give();
    p.U = p.U.buffer; Object.assign(out, p, { cost, sim: t1 - t0, ms: performance.now() - t1 });
    postMessage(out, [p.U, ...p.imgs.map((i) => i.d)]); rec.U = new Uint32Array(0);
  } catch (e) { out.bad = String(e && e.message || e); postMessage(out); }
};
rec.boost().then(() => postMessage({ up: true }));
