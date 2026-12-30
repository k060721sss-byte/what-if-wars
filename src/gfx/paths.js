// 미리 만들어 두고 여러 번 칠하는 경로 (Path2D). 그래픽카드로 그리는 동안(gfx/GL2D.js)엔 GLPath, 평소엔 브라우저 Path2D
export class GLPath {
  constructor() { this.ops = []; }
  moveTo(x, y) { this.ops.push(0, x, y); }
  lineTo(x, y) { this.ops.push(1, x, y); }
  arc(x, y, r, a, b) { this.ops.push(2, x, y, r, a, b); }
  closePath() { this.ops.push(3); }
  addPath(p) { const o = this.ops, q = p.ops; o.push(4); for (let i = 0; i < q.length; i++) o.push(q[i]); }
}
let gl = false;
export function useGLPaths(on) { const o = gl; gl = on; return o; }
export const newPath = () => (gl ? new GLPath() : new Path2D());
