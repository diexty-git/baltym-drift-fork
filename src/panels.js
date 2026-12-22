// A grid represents a single pressing. Its vertices are shared across the
// surface, except at folds, panel gaps and junctions with another pressing.
export function skin(batch, rows, { tint = null, uv = null, columns = null } = {}) {
  const base = batch.p.length / 3,
    n = rows.length,
    count = rows[0].length;
  const dz = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  let previous;
  for (let j = 0; j < n; j++) {
    const selection = columns?.(j);
    const current = [];
    for (let c = 0; c < (selection?.length ?? count); c++) {
      const i = selection ? selection[c] : c;
      if (columns) current.push([i, batch.p.length / 3]);
      const p = rows[j][i];
      const a = dz(rows[j][Math.min(i + 1, count - 1)], rows[j][Math.max(0, i - 1)]);
      const b = dz(rows[Math.min(j + 1, n - 1)][i], rows[Math.max(0, j - 1)][i]);
      const x = a[1] * b[2] - a[2] * b[1],
        y = a[2] * b[0] - a[0] * b[2],
        z = a[0] * b[1] - a[1] * b[0];
      const length = Math.hypot(x, y, z) || 1;
      const k = tint ? tint(p, i, j) : 1;
      batch.p.push(...p);
      batch.n.push(x / length, y / length, z / length);
      batch.col.push(k, k, k);
      batch.uv.push(...(uv ? uv(p, i, j) : [i / (count - 1), j / (n - 1)]));
      if (i && j && !columns) {
        const d = base + j * count + i,
          c = d - 1,
          a = c - count,
          b = a + 1;
        batch.idx.push(a, b, c, b, d, c);
      }
    }
    if (columns && previous) {
      // Stitch unequal rows by walking monotonically along both sets of
      // stations. Equal cells share the same diagonal as a regular grid.
      let a = 0,
        b = 0;
      while (a + 1 < previous.length || b + 1 < current.length) {
        const x = previous[a][1],
          y = current[b][1];
        if (b + 1 === current.length || (a + 1 < previous.length && previous[a + 1][0] <= current[b + 1][0]))
          batch.idx.push(x, previous[++a][1], y);
        else batch.idx.push(x, current[++b][1], y);
      }
    }
    previous = current;
  }
}
export const white = 0xffffff,
  black = 0x0d1219,
  rubber = 0x1b2026,
  charcoal = 0x30363b,
  chrome = 0xc3cbd0,
  satin = 0x838d95,
  amber = 0xe6791b,
  red = 0xa91314;

export function bead(batch, points, r, color = white, n = 6) {
  for (let i = 1; i < points.length; i++) batch.pipe(points[i - 1], points[i], r, color, n, r, true);
}

// Fillet corners without adding a rounded 3D box for a thin decal or lens.
// All subsequent insets use the same path, including on tilted panels.
export function rounded(w, h, r, segments = 3) {
  const pts = [];
  for (let i = 0; i < 4; i++) {
    const cx = (i === 0 || i === 3 ? 1 : -1) * (w * 0.5 - r),
      cy = (i < 2 ? 1 : -1) * (h * 0.5 - r);
    for (let j = 0; j <= segments; j++) {
      const angle = (i + j / segments) * Math.PI * 0.5;
      pts.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
    }
  }
  return pts;
}

export function inset(batch, loc, w, h, r, color = white, depth = 0, segments = 3) {
  const points = rounded(w, h, r, segments);
  const uv = points.map(([x, y]) => [0.5 + x / w, 0.5 + y / h]);
  batch.face(
    points.map(([x, y]) => loc(x, y, depth)),
    color,
    uv
  );
}

export function frame(batch, loc, w, h, r, width, depth, color, segments = 3, offset = 0) {
  const edge = (d) =>
    rounded(w - 2 * d, h - 2 * d, Math.max(0.0004, r - d), segments).map(([x, y]) =>
      loc(x, y, offset + (depth * d) / width)
    );
  const a = edge(0),
    b = edge(width);
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    batch.quad(a[i], a[j], b[j], b[i], color);
  }
}
