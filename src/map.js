import { number } from './math.js';

export function projection(track, w = 150, h = 100, pad = 10) {
  const b = track.bounds;
  const scale = Math.min((w - 2 * pad) / (b.maxX - b.minX), (h - 2 * pad) / (b.maxZ - b.minZ));
  return (p) => [(p.x - track.cx) * scale + w / 2, (p.z - track.cz) * scale + h / 2];
}
export function mapSVG(track, cols = 144, rows = 106) {
  const pos = projection(track, cols, rows, 9);
  const path = track.path
    .filter((p, i) => i % 3 === 0)
    .map((p) =>
      pos(p)
        .map((x) => +x.toFixed(1))
        .join(',')
    )
    .join(' ');
  const [sx, sy] = pos(track.path[0]);
  return (
    '<svg class="map" viewBox="0 0 ' +
    cols +
    ' ' +
    rows +
    '" aria-hidden="true"><polygon points="' +
    path +
    '" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="6" stroke-linejoin="round"/><circle cx="' +
    sx +
    '" cy="' +
    sy +
    '" r="8" fill="#ff541f" stroke="#fff" stroke-width="3"/></svg>'
  );
}
export function distance(track) {
  return number(track.length) + ' м';
}

export class MiniMap {
  constructor(canvas, t) {
    this.track = t;
    this.pos = projection(t, 240, 194, 18);
    this.g = canvas.getContext('2d');
    this.path = new Path2D();
    this.points = t.path.map((p) => this.pos(p));
    for (const p of this.points) this.path.lineTo(...p);
    this.path.closePath();
  }
  draw(run, others) {
    const g = this.g;
    g.clearRect(0, 0, 240, 194);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#0a1222aa';
    g.lineWidth = 13;
    g.stroke(this.path);
    g.lineWidth = 6;
    g.strokeStyle = '#f6fcffcf';
    g.stroke(this.path);
    g.beginPath();
    const count = Math.round(run.fraction * this.points.length);
    for (let i = 0; i < count; i++) g.lineTo(...this.points[i]);
    g.lineWidth = 6;
    g.strokeStyle = '#ff5424';
    g.stroke();
    const dot = (pt, c, r) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(...pt, r, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#182234';
      g.stroke();
    };
    dot(this.points[0], '#fff', 6);
    for (const o of others) dot(this.pos(o), '#5afff3', 8);
    const c = run.car;
    g.save();
    g.translate(...this.pos(c));
    g.rotate(c.yaw);
    g.fillStyle = '#ff501a';
    g.strokeStyle = 'white';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(9.5, 9);
    g.lineTo(0, 6);
    g.lineTo(-9.5, 9);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
