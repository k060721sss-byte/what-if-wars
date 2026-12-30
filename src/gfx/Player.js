// 적어 둔 그리기 명령(gfx/Tape.js)을 읽어 GL2D로 그림
import { GL2D } from './GL2D.js';
import { GLPath } from './paths.js';
import { MAT, BEGIN, CLOSE, MOVE, LINE, QUAD, CUBIC, ELLIPSE, RING, LOOP, USE, FILL, STROKE, CLIP, SAVE, RESTORE, RECT, IMAGE, DEF, LAYER } from './ops.js';

const CAPS = ['butt', 'round', 'square'], JOINS = ['miter', 'round', 'bevel'];
export class Player extends GL2D {
  color(v) { this.ca = this.pa; return v; }   // 색은 본체에서 이미 숫자로 바꿔 보냄
  // 명령 묶음 하나를 그림. 웹어셈블리(kernel.c의 run)가 대부분을 하고, clip·이미지·점선·꼬인 모양만 여기서 거듦
  play(B, n, imgs) {
    this.paths = new Map(); this.imgs = imgs; const K = this.K; let i = 0;
    if (K && n > K.tcap) this.tneed = Math.ceil(n * 1.3);   // 다음 장면부터 (지금은 JS로)
    if (K && n <= K.tcap && this.kon()) {
      K.T.set(B.subarray(0, n)); K.G[23] = 0;
      while (i < n && this.kon()) {
        this.give(); i = K.x.run(K.tb, i, n, this.U.byteOffset, this.n, this.st.mk, K.cap); this.n = K.x.n_(); const t = K.x.stat_(); this.take();
        if (!t) return; if (t === 9) i = this.step(B, i, i + 1); else { this.ca = B[i + 2]; this.paintK(B[i + 1], t); i += 3; }
      }
    }
    this.step(B, i, n);
  }
  give() { const G = this.K.G, s = this.st, c = this.circ; G[0] = s.a; G[1] = s.b; G[2] = s.c; G[3] = s.d; G[4] = s.e; G[5] = s.f; G[6] = this.mx; G[7] = this.my; G[19] = this.pn; G[20] = this.sn; G[21] = this.open ? 1 : 0; G[22] = c ? 1 : 0; if (c) { for (let j = 0; j < 8; j++) G[8 + j] = c[j]; G[16] = this.cx; G[17] = this.cy; G[18] = this.cr; } }
  take() { const G = this.K.G, s = this.st; s.a = G[0]; s.b = G[1]; s.c = G[2]; s.d = G[3]; s.e = G[4]; s.f = G[5]; this.mx = G[6]; this.my = G[7]; this.pn = G[19]; this.sn = G[20]; this.open = G[21] === 1; this.owner = null; if (G[22]) { this.circ = Array.from(G.subarray(8, 16)); this.cx = G[16]; this.cy = G[17]; this.cr = G[18]; } else this.circ = null; }
  // i번부터 n번 앞까지의 명령을 JS로. 다음 자리를 돌려줌
  step(B, i, n) {
    const s = this.st;
    while (i < n) switch (B[i++]) {
      case MAT: s.a = B[i]; s.b = B[i + 1]; s.c = B[i + 2]; s.d = B[i + 3]; s.e = B[i + 4]; s.f = B[i + 5]; i += 6; break;
      case BEGIN: this.beginPath(); break;
      case CLOSE: this.closePath(); break;
      case MOVE: this.moveTo(B[i], B[i + 1]); i += 2; break;
      case LINE: this.lineTo(B[i], B[i + 1]); i += 2; break;
      case QUAD: this.quadraticCurveTo(B[i], B[i + 1], B[i + 2], B[i + 3]); i += 4; break;
      case CUBIC: this.bezierCurveTo(B[i], B[i + 1], B[i + 2], B[i + 3], B[i + 4], B[i + 5]); i += 6; break;
      case ELLIPSE: this.ellipse(B[i], B[i + 1], B[i + 2], B[i + 3], B[i + 4], B[i + 5], B[i + 6], B[i + 7] === 1); i += 8; break;
      case RING: { const m = B[i++]; this.ringAt(B, i, m); i += m * 2; break; }
      case LOOP: { const m = B[i++]; this.loopAt(B, i, m); i += m * 2; break; }
      case USE: { const at = B[i++]; let p = this.paths.get(at); if (!p) { p = new GLPath(); p.ops = Array.from(B.subarray(at + 1, at + 1 + B[at])); this.paths.set(at, p); } this.use(p); break; }
      case FILL: s.fill = B[i]; this.pa = B[i + 1]; i += 2; this.fill(); break;
      case STROKE: {
        s.stroke = B[i]; this.pa = B[i + 1]; s.lw = B[i + 2]; s.cap = CAPS[B[i + 3]]; s.join = JOINS[B[i + 4]]; s.ml = B[i + 5]; const m = B[i + 6]; i += 7;
        s.dash = m ? Array.from(B.subarray(i, i + m)) : null; i += m; this.stroke(); break;
      }
      case CLIP: this.clip(); break;
      case SAVE: this.save(); break;
      case RESTORE: this.restore(); break;
      case RECT: s.fill = B[i]; this.pa = B[i + 1]; this.fillRect(B[i + 2], B[i + 3], B[i + 4], B[i + 5]); i += 6; break;
      case IMAGE: s.alpha = B[i + 1]; this.drawImage(B[i] ? this.imgs.get(B[i]) : this.sheet, B[i + 2], B[i + 3], B[i + 4], B[i + 5], B[i + 6], B[i + 7], B[i + 8], B[i + 9]); s.alpha = 1; i += 10; break;
      case LAYER: this.layer(B[i], B[i + 1], B[i + 2], B[i + 3], B[i + 4]); i += 5; break;
      case DEF: i += 1 + B[i]; break;
      default: throw new Error('모르는 명령 ' + B[i - 1]);
    }
    return i;
  }
}
