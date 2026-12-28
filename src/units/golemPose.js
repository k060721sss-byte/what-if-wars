import { IDLE } from './golemArt.js';
import { clamp } from '../anim/Ease.js';

// 골렘 동작의 자세표. 한 동작 = [진행 0~1, 자세] 목록이고, 사이는 부드럽게 이음 (자세 숫자의 뜻은 golemArt.js의 IDLE 참고)
const mk = (o) => ({ ...IDLE, ...o });
const both = (x, y, s) => ({ Nx: x, Ny: y, Ns: s, Fx: x, Fy: y, Fs: -s });

const RAISE = mk({ lean: -0.16, nod: -0.12, hx: -0.03, ...both(0.06, -1.06, 0.3) });
const DIG = mk({ lean: 0.58, nod: -0.22, hy: 0.09, ...both(0.52, -0.12, 0.27) });
const LIFT = mk({ lean: -0.16, nod: -0.1, hx: -0.02, ...both(0.1, -1.02, 0.33) });
const COIL = mk({ lean: 0.12, hy: 0.06, ...both(-0.02, -0.4, 0.72), hk: 1 });
const WIDE = mk({ lean: 0.08, hy: 0.05, ...both(0, -0.4, 0.88), hk: 1 });
const CHEST = mk({ lean: -0.14, nod: -0.24, Nx: 0.44, Ny: -0.6, Ns: 0.4, Fx: 0.44, Fy: -0.6, Fs: -0.4 });
const BEAT_N = mk({ lean: -0.12, nod: -0.26, tw: -0.12, Nx: 0.45, Ny: -0.54, Ns: 0.1, Fx: 0.42, Fy: -0.72, Fs: -0.5 });
const BEAT_F = mk({ lean: -0.12, nod: -0.26, tw: 0.12, Nx: 0.42, Ny: -0.72, Ns: 0.5, Fx: 0.45, Fy: -0.54, Fs: -0.1 });
const COCK = (k) => (k ? mk({ lean: -0.05, tw: 0.5, Nx: -0.12, Ny: -0.62, Ns: 0.62, Fx: 0.36, Fy: -0.5, Fs: -0.4 }) : mk({ lean: -0.05, tw: -0.5, Fx: -0.12, Fy: -0.62, Fs: -0.62, Nx: 0.36, Ny: -0.5, Ns: 0.4 }));
const HOOK = (k) => (k ? mk({ lean: 0.3, tw: -0.55, hx: 0.06, Nx: 0.62, Ny: -0.4, Ns: 0.1, Fx: 0, Fy: -0.4, Fs: -0.6 }) : mk({ lean: 0.3, tw: 0.55, hx: 0.06, Fx: 0.62, Fy: -0.4, Fs: -0.1, Nx: 0, Ny: -0.4, Ns: 0.6 }));

export const MOVES = {
  slam: {
    windup: [[0, IDLE], [0.6, RAISE], [1, mk({ ...RAISE, lean: -0.22, Ny: -1.1, Fy: -1.1 })]],
    strike: [[0, RAISE], [1, mk({ lean: 0.56, nod: -0.32, hy: 0.08, hx: 0.05, ...both(0.62, -0.07, 0.25) })]],
    recover: [[0, mk({ lean: 0.52, nod: -0.3, hy: 0.07, hx: 0.05, ...both(0.62, -0.07, 0.25) })], [0.45, mk({ lean: 0.4, nod: -0.26, hy: 0.05, ...both(0.56, -0.08, 0.3) })], [1, IDLE]],
  },
  spin: { windup: [[0, IDLE], [1, COIL]], strike: [[0, WIDE], [1, WIDE]], recover: [[0, WIDE], [1, IDLE]] },
  throw: {
    windup: [[0, IDLE], [0.28, DIG], [0.46, mk({ ...DIG, lean: 0.5, rock: 0.34 })], [0.8, mk({ ...LIFT, rock: 0.42 })], [1, mk({ ...LIFT, lean: -0.26, hx: -0.04, Nx: 0, Fx: 0, rock: 0.42 })]],
    strike: [[0, mk({ ...LIFT, lean: -0.24, rock: 0.42 })], [1, mk({ lean: 0.36, nod: -0.24, hx: 0.06, hy: 0.03, ...both(0.66, -0.68, 0.26), rock: 0.42 })]],
    recover: [[0, mk({ lean: 0.4, nod: -0.22, hx: 0.06, hy: 0.04, ...both(0.6, -0.46, 0.3) })], [1, IDLE]],
  },
  taunt: {
    windup: [[0, IDLE], [1, CHEST]],
    strike: [[0, BEAT_N], [0.25, BEAT_F], [0.5, BEAT_N], [0.75, BEAT_F], [1, CHEST]],
    recover: [[0, CHEST], [1, IDLE]],
  },
  punchN: { windup: [[0, IDLE], [0.7, COCK(1)], [1, COCK(1)]], strike: [[0, COCK(1)], [1, HOOK(1)]], recover: [[0, HOOK(1)], [0.3, HOOK(1)], [1, IDLE]] },
  punchF: { windup: [[0, IDLE], [0.7, COCK(0)], [1, COCK(0)]], strike: [[0, COCK(0)], [1, HOOK(0)]], recover: [[0, HOOK(0)], [0.3, HOOK(0)], [1, IDLE]] },
};
export const STAGGER = mk({ lean: -0.2, nod: 0.25, hx: -0.05, hy: 0.03, Nx: 0.02, Ny: -0.34, Ns: 0.7, Fx: 0.02, Fy: -0.34, Fs: -0.7 });

// 진행도 k일 때의 자세를 out에 씀
export function poseAt(keys, k, out) {
  let i = 0; while (i < keys.length - 2 && k > keys[i + 1][0]) i++;
  const [k0, A] = keys[i], [k1, B] = keys[i + 1], t = clamp((k - k0) / (k1 - k0), 0, 1), e = t * t * (3 - 2 * t);
  for (const n in IDLE) out[n] = A[n] + (B[n] - A[n]) * e;
  if (!A.rock && B.rock) out.rock = t > 0.15 ? B.rock * e : 0;
  return out;
}
