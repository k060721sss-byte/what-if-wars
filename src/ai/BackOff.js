// 적(t) 반대쪽으로 물러날 방향을 out에 넣음. 벽에 닿으면 벽을 따라 미끄러짐 (영혼 주술사·얼음마녀)
export function backOff(u, t, out) {
  let ax = u.x - t.x, ay = u.y - t.y; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
  const b = u.world.bounds, m = 0.6 * u.H;
  if ((u.x < b.x0 + m && ax < 0) || (u.x > b.x1 - m && ax > 0)) { ax = 0; ay = Math.sign(ay) || (u.id % 2 ? 1 : -1); }
  if ((u.y < b.y0 + m && ay < 0) || (u.y > b.y1 - m && ay > 0)) { ay = 0; ax = Math.sign(ax) || (u.x < (b.x0 + b.x1) / 2 ? 1 : -1); }
  out.x = ax; out.y = ay;
}
