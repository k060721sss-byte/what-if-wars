// 적(t)에게서 물러날 방향을 out에 넣음 (영혼 주술사·얼음마녀)
// 열여섯 방향 중 적에게서 멀어지면서 앞이 트인 쪽을 고름 → 좁은 화면에서 벽·구석에 몰리면 적 옆을 돌아 넓은 쪽으로 빠져나감
const N = 16, DIRS = Array.from({ length: N }, (_, i) => [Math.cos(i / N * Math.PI * 2), Math.sin(i / N * Math.PI * 2)]);
export function backOff(u, t, out) {
  const H = u.H, b = u.world.bounds, m = 0.4 * H, L = 2.6 * H, dx = u.x - t.x, dy = u.y - t.y, l = Math.hypot(dx, dy) || 1, ax = dx / l, ay = dy / l;
  const safe = t.radius + 1.1 * H; let best = -Infinity, bx = ax, by = ay;
  for (const [x, y] of DIRS) {
    const px = Math.max(b.x0 + m, Math.min(b.x1 - m, u.x + x * L)), py = Math.max(b.y0 + m, Math.min(b.y1 - m, u.y + y * L)), go = Math.hypot(px - u.x, py - u.y) / L;
    // 가는 길에 적과 가장 가까워지는 거리
    const k = Math.max(0, Math.min(L, -(dx * x + dy * y))), near = Math.hypot(dx + x * k, dy + y * k);
    let s = Math.hypot(px - t.x, py - t.y) / L + 0.7 * go + 0.25 * (x * ax + y * ay);
    if (near < Math.min(safe, l * 0.8)) s -= 1.2;
    if (u.offX !== undefined) s += 0.3 * (x * u.offX + y * u.offY);   // 가던 쪽을 유지 (좌우로 떨지 않게)
    if (s > best) { best = s; bx = x; by = y; }
  }
  u.offX = bx; u.offY = by; out.x = bx; out.y = by;
}
