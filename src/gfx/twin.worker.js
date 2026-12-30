// 쌍둥이 일꾼: 본체와 똑같은 전투를 따라 돌리면서 맡은 유닛의 그리기 명령을 적어 그림 일꾼에게 바로 넘김 (gfx/Twin.js)
import './shim.js';
import { World } from '../core/World.js';
import { resetUnitIds } from '../units/Unit.js';
import { resetDodgeIds } from '../ai/Dodge.js';
import { installDeterminism, uninstallDeterminism, setMirror, setRngState, rngState, simRun } from '../core/rng.js';
import { Pen } from './Tape.js';
import { useGLPaths } from './paths.js';
import { check, putFields } from './mirror.js';

setMirror(true); useGLPaths(true);
let w = new World(), port = null;
const pen = new Pen(1 << 20), run = {
  // 필드 맞추기 / 한 걸음 / 밖에서 지운 유닛 / 밖에서 부른 명령 / 수학 함수 바꾸기 / 처음부터
  f(e) { putFields(w, e[1]); },
  s(e) { setRngState(e[1]); simRun(() => w.update(1 / 60)); },
  r(e) { const S = new Set(e[1]); for (const u of w.units) if (S.has(u.id)) u.remove = true; },
  c(e) { resetUnitIds(e[4][0]); resetDodgeIds(e[4][1]); setRngState(e[3]); simRun(() => w[e[1]](...e[2])); },
  m(e) { if (e[1]) installDeterminism(); else uninstallDeterminism(); },
  z() { w = new World(); },
};
onmessage = ({ data: m }) => {
  if (m.port) { port = m.port; port.onmessage = (e) => pen.recycle(e.data); return; }
  const t0 = performance.now(), d = m.draw;
  try {
    for (const e of m.log) run[e[0]](e);
    if (!d) return;
    if (check(w, rngState()) !== m.chk) throw new Error('전투가 어긋남');
    pen.open(); pen.setTransform(d.k, 0, 0, d.k, d.vx, d.vy); w.render(pen, d.a, false, { base: false, top: true, from: d.from, to: 1e9, lap() {} });
    const [p, move] = pen.pack(); p.seq = m.seq; port.postMessage(p, move);
    postMessage({ seq: m.seq, ms: performance.now() - t0 });
  } catch (e) { if (d) port.postMessage({ seq: m.seq, bad: true }); postMessage({ seq: m.seq, bad: String(e && e.message || e) }); }
};
postMessage({ up: true });
