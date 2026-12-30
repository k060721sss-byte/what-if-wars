// 도형 계산을 웹어셈블리로 (tools/kernel/kernel.c). GL2D 하나마다 메모리를 하나씩 가짐. 못 쓰는 브라우저면 GL2D의 JS 계산을 그대로 씀
import B64 from './kernel.js';

const HEAP = 2 << 20;   // 오목한 다각형을 나눈 방식을 외워 두는 자리
let mod = null;
const load = () => (mod ||= WebAssembly.compile(Uint8Array.from(atob(B64), (c) => c.charCodeAt(0))));

export async function makeKernel() {
  const mem = new WebAssembly.Memory({ initial: 256, maximum: 2048 }), x = (await WebAssembly.instantiate(await load(), { env: { memory: mem, sin: Math.sin, cos: Math.cos, acos: Math.acos, fmod: (a, b) => a % b } })).exports;
  const K = { mem, x, base: x.at(9), cap: 0, tcap: 1 << 16 };
  // 버퍼를 (다시) 잡고 보기 창들을 새로 만듦. cap = 기록 수, tcap = 명령 묶음의 숫자 수
  K.reserve = (cap, tcap = K.tcap) => {
    const tb = (K.base + HEAP + 15) & ~15, ub = tb + tcap * 8, need = ub + cap * 16 - mem.buffer.byteLength; if (need > 0) mem.grow(Math.ceil(need / 65536));
    const b = mem.buffer; K.cap = cap; K.tcap = tcap; K.T = new Float64Array(b, tb, tcap); K.tb = tb; K.G = new Float64Array(b, x.state(), 24); K.U = new Uint32Array(b, ub, cap * 4); K.ub = ub;
    K.px = new Float64Array(b, x.at(0), 16384); K.py = new Float64Array(b, x.at(1), 16384); K.ss = new Int32Array(b, x.at(2), 4096); K.sc = new Int32Array(b, x.at(3), 4096); K.po = new Int32Array(b, x.at(4), 16384);
    K.V = new Uint32Array(b, x.at(5), 1 << 18); K.tmp = new Uint16Array(b, x.tmpAt(), 1800);
  };
  K.reserve(1 << 18); x.setHeap(K.base, K.base + HEAP);
  return K;
}
