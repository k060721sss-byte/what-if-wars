// 그림 일꾼: 본체(gfx/Tape.js)가 적어 보낸 그리기 명령을 GL2D로 그림. 도형 계산과 그래픽카드 일이 본체(전투·입력)와 동시에 돌아감
import { Player } from './Player.js';

let g = null, lost = false, port = null, over = 0; const imgs = new Map(), fences = [], Q = [], his = new Map();   // Q: 그릴 차례를 기다리는 장면, his: 쌍둥이(gfx/Twin.js)가 먼저 보낸 몫, over: 여기까지는 끝난 장면
const later = typeof requestAnimationFrame === 'function' ? (f) => requestAnimationFrame(f) : (f) => setTimeout(f, 4);
// 그래픽카드가 밀리면 다 그렸다는 답을 늦춰, 본체가 더 보내지 않고 기다리게 함
function done(out, move) {
  const gl = g.gl; while (fences.length && gl.clientWaitSync(fences[0], 0, 0) !== gl.TIMEOUT_EXPIRED) gl.deleteSync(fences.shift());
  if (fences.length < 3 || g.lost) postMessage(out, move); else later(() => done(out, move));
}
function keep(list) { for (const q of list) { const o = imgs.get(q.id); if (o) { o.bmp.close(); Object.assign(o, q); } else imgs.set(q.id, q); } }
function next() {
  while (Q.length) {
    const m = Q[0], h = his.get(m.seq); if (m.parts > 1 && !h && !m.skip) return;
    Q.shift(); his.delete(m.seq); over = m.seq; keep(m.imgs); const two = h && !h.bad; if (two) keep(h.imgs);
    if (m.parts > 1 && !two) done({ seq: m.seq, buf: m.buf, skip: true }, [m.buf]);   // 쌍둥이 몫이 없는 장면은 버림 (화면엔 앞 장면이 남음)
    else draw(m, two ? h : null);
    if (two) port.postMessage(h.buf, [h.buf]);
  }
}
function draw(m, h) {
  const t0 = performance.now(), c = g.canvas, parts = [m]; let bad = null; if (h) parts.push(h); for (const p of parts) p.B = new Float64Array(p.buf);
  if (c.width !== m.W || c.height !== m.H) { c.width = m.W; c.height = m.H; }
  g.begin(); try { g.play(parts, imgs); } catch (e) { bad = String(e.stack || e); } finally { g.end(); }
  if (!g.lost) { fences.push(g.gl.fenceSync(g.gl.SYNC_GPU_COMMANDS_COMPLETE, 0)); g.gl.flush(); }
  done({ seq: m.seq, buf: m.buf, ms: performance.now() - t0, stats: g.stats, bad }, [m.buf]);
}
onmessage = ({ data: m }) => {
  if (m.canvas) {
    try { g = new Player(m.canvas, m.any); } catch (e) { postMessage({ lost: true, why: e.message }); return; }
    const say = () => { if (g.lost !== lost) postMessage({ lost: lost = g.lost }); };
    m.canvas.addEventListener('webglcontextlost', () => { fences.length = 0; say(); }); m.canvas.addEventListener('webglcontextrestored', say);
    (m.js ? Promise.resolve() : g.boost()).then(() => postMessage({ up: true }));
  } else if (m.port) {
    port = m.port; port.onmessage = ({ data: h }) => { if (h.seq <= over) { if (!h.bad) { keep(h.imgs); port.postMessage(h.buf, [h.buf]); } } else { his.set(h.seq, h); next(); } };
  } else if (m.drop !== undefined) { for (const q of Q) if (q.seq <= m.drop) q.skip = true; next(); } else { Q.push(m); next(); }
};
// 이 브라우저의 일꾼이 WebGL을 쓸 수 있는지 먼저 알려 줌 (캔버스는 한 번 넘기면 못 돌려받으므로)
let ok = false; try { const t = new OffscreenCanvas(1, 1).getContext('webgl2'); ok = !!t; t?.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { /* 못 씀 */ }
postMessage({ ok });
