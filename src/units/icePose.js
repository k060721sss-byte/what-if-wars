import { View } from '../anim/View.js';

// 얼음마녀 자세 (몸 기준, ×H). r = 지팡이 쥔 오른손(앞·아래), l = 왼손, sa = 지팡이가 앞으로 기운 각도, lean = 숙임, head = 고개
export const POSE = {
  idle: { rx: 0.27, ry: -0.42, lx: 0.04, ly: -0.31, ls: 0.17, sa: 0.05, lean: 0.02, head: 0 },
  move: { rx: 0.27, ry: -0.4, lx: -0.06, ly: -0.35, ls: 0.14, sa: 0.24, lean: 0.15, head: -0.04 },
  aim: { rx: 0.31, ry: -0.42, lx: -0.08, ly: -0.6, ls: 0.2, sa: 0.12, lean: -0.08, head: -0.04 },      // 창을 들어 겨눔
  cast: { rx: 0.4, ry: -0.5, lx: -0.08, ly: -0.4, ls: 0.14, sa: 0.75, lean: 0.17, head: 0.05 },       // 손을 뻗어 쏨
  gather: { rx: 0.22, ry: -0.36, lx: 0.2, ly: -0.32, ls: 0.08, sa: 0, lean: 0.12, head: 0.18 },         // 서리 폭발: 웅크림
  nova: { rx: 0.3, ry: -0.66, lx: 0.24, ly: -0.68, ls: 0.24, sa: 0.1, lean: -0.12, head: -0.2 },        // 두 팔을 벌려 터뜨림
  flee: { rx: 0.26, ry: -0.38, lx: 0.12, ly: -0.42, ls: 0.12, sa: 0.44, lean: 0.27, head: -0.12 },
  fly: { rx: 0.36, ry: -0.42, lx: -0.14, ly: -0.42, ls: 0.16, sa: 0.85, lean: 0.24, head: -0.16 },     // 지팡이를 앞세워 날아감
  flycast: { rx: 0.42, ry: -0.56, lx: -0.12, ly: -0.52, ls: 0.2, sa: 1, lean: 0.18, head: 0.02 },
  hit: { rx: 0.27, ry: -0.5, lx: 0.16, ly: -0.52, ls: 0.16, sa: -0.12, lean: -0.17, head: -0.16 },
  stun: { rx: 0.24, ry: -0.34, lx: 0.08, ly: -0.26, ls: 0.12, sa: 0.24, lean: 0.17, head: 0.34 },
};
const LEN = 0.44, TAIL = 0.4;   // 손에서 지팡이 끝까지 위·아래 (×H)

// 자세 숫자 → 화면 점들. o: { lean, head, hemX, hemY, lift }
export function layPose(P, v, H, q, o) {
  const { lean, lift } = o;
  P.lift = lift; P.lean = lean; P.headA = o.head; P.hemX = o.hemX; P.hemY = o.hemY;
  P.head = v.p((lean * 0.7 + 0.01) * H, -0.745 * H - lift, 0, P.head);
  const dg = Math.max(0, v.c * v.n) * 2;   // 오른손이 몸 앞을 지나는 비스듬한 방향에서는 지팡이를 바깥으로 빼 얼굴을 안 가리게
  const x = (q.rx * (1 - 0.35 * dg) + lean * 0.3) * H, y = q.ry * H - lift, s = (0.08 + 0.15 * Math.abs(v.n) + 0.24 * dg) * H;
  const ux = Math.sin(q.sa), uy = -Math.cos(q.sa);
  let tail = TAIL; if (y - uy * tail * H > -0.01 * H) tail = (y + 0.01 * H) / (uy * H);   // 땅속으로 들어가지 않게
  P.R = v.p(x, y, s, P.R);
  P.L = v.p((q.lx + lean * 0.3) * H, q.ly * H - lift, -(q.ls * (0.5 + 0.6 * Math.abs(v.n))) * H, P.L);
  P.top = v.p(x + ux * LEN * H, y + uy * LEN * H, s, P.top);
  P.bot = v.p(x - ux * tail * H, y - uy * tail * H, s, P.bot);
  P.shR = v.p(lean * 0.6 * H, -0.545 * H - lift, (0.08 + 0.02 * Math.abs(v.n)) * H, P.shR);
  P.shL = v.p(lean * 0.6 * H, -0.545 * H - lift, -(0.08 + 0.02 * Math.abs(v.n)) * H, P.shL);
  return P;
}
export const viewAt = (a) => { const v = new View(1); v.set(a); return v; };
