// 적어 둔 그리기 명령(gfx/Tape.js)을 읽어 GL2D로 그림
import { GL2D } from './GL2D.js';
import { GLPath } from './paths.js';
import { MAT, BEGIN, CLOSE, MOVE, LINE, QUAD, CUBIC, ELLIPSE, RING, LOOP, USE, FILL, STROKE, CLIP, SAVE, RESTORE, RECT, IMAGE, DEF, FORGET } from './ops.js';

const CAPS = ['butt', 'round', 'square'], JOINS = ['miter', 'round', 'bevel'];
export class Player extends GL2D {
  color(v) { this.ca = this.pa; return v; }   // 색은 본체에서 이미 숫자로 바꿔 보냄
  play(B, n, paths, imgs) {
    const s = this.st; let i = 0;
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
      case USE: this.use(paths.get(B[i++])); break;
      case FILL: s.fill = B[i]; this.pa = B[i + 1]; i += 2; this.fill(); break;
      case STROKE: {
        s.stroke = B[i]; this.pa = B[i + 1]; s.lw = B[i + 2]; s.cap = CAPS[B[i + 3]]; s.join = JOINS[B[i + 4]]; s.ml = B[i + 5]; const m = B[i + 6]; i += 7;
        s.dash = m ? Array.from(B.subarray(i, i + m)) : null; i += m; this.stroke(); break;
      }
      case CLIP: this.clip(); break;
      case SAVE: this.save(); break;
      case RESTORE: this.restore(); break;
      case RECT: s.fill = B[i]; this.pa = B[i + 1]; this.fillRect(B[i + 2], B[i + 3], B[i + 4], B[i + 5]); i += 6; break;
      case IMAGE: s.alpha = B[i + 1]; this.drawImage(imgs.get(B[i]), B[i + 2], B[i + 3], B[i + 4], B[i + 5], B[i + 6], B[i + 7], B[i + 8], B[i + 9]); s.alpha = 1; i += 10; break;
      case DEF: { const p = new GLPath(), m = B[i + 1]; p.ops = Array.from(B.subarray(i + 2, i + 2 + m)); paths.set(B[i], p); i += 2 + m; break; }
      case FORGET: paths.clear(); break;
      default: throw new Error('모르는 명령 ' + B[i - 1]);
    }
  }
}
