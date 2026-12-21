import { canvasMap } from './geometry.js';
import { random } from './math.js';

// Cedar siding, snow-capped window frames and lit rooms for the lakeside houses.
// The panels are packed together so the whole village uses one draw call.
export function timberMap() {
  return canvasMap(1024, 1024, (g) => {
    const rnd = random(116);
    const wood = ['#784e3b', '#405063', '#755039', '#58362c', '#977060', '#3d4b55', '#746358', '#633f39'];
    for (let i = 0; i < 8; i++) {
      g.save();
      g.translate((i % 2) * 512, Math.floor(i / 2) * 256);
      g.beginPath();
      g.rect(0, 0, 512, 256);
      g.clip();
      g.fillStyle = wood[i];
      g.fillRect(0, 0, 512, 256);
      for (let j = 0; j < 20; j++) {
        g.fillStyle = 'rgba(20,19,31,.34)';
        g.fillRect(0, j * 13, 512, 3);
        g.fillStyle = 'rgba(253,228,208,.10)';
        g.fillRect(0, j * 13 + 3, 512, 2);
      }
      const shadow = g.createLinearGradient(0, 0, 0, 256);
      shadow.addColorStop(0, 'rgba(11,24,35,.88)');
      shadow.addColorStop(0.38, 'rgba(20,31,43,.13)');
      shadow.addColorStop(0.87, 'rgba(23,34,43,.23)');
      shadow.addColorStop(1, 'rgba(19,29,47,.87)');
      g.fillStyle = shadow;
      g.fillRect(0, 0, 512, 256);
      for (let s of [15, 483]) {
        g.fillStyle = '#abaaa9';
        g.fillRect(s, 0, 13, 256);
      }
      for (let j = 0; j < 3; j++) {
        const x = 64 + 153 * j,
          y = 74,
          w = 80;
        if (i % 2 === 0 && j === 1) {
          g.fillStyle = '#24272d';
          g.fillRect(x - 6, y - 12, w + 12, 165);
          g.fillStyle = '#7b503d';
          g.fillRect(x + 1, y - 3, w - 2, 156);
          g.fillStyle = '#322c2a';
          g.fillRect(x + 6, y + 63, 9, 6);
          g.fillStyle = '#47546a';
          g.fillRect(x + 12, y + 9, w - 24, 43);
          g.fillStyle = '#c3d1da';
          g.fillRect(x - 22, y + 146, w + 44, 11);
          g.fillRect(x - 30, y + 160, w + 60, 13);
          continue;
        }
        g.fillStyle = '#271f25';
        g.fillRect(x - 8, y - 8, w + 16, 119);
        g.fillStyle = '#c6b4a2';
        g.fillRect(x - 5, y - 5, w + 10, 109);
        const lit = rnd() > 0.28;
        const amber = g.createLinearGradient(x, y, x, y + 96);
        amber.addColorStop(0, lit ? '#ffedb3' : '#71889d');
        amber.addColorStop(1, lit ? '#e58b36' : '#2e4157');
        g.fillStyle = amber;
        g.fillRect(x, y, w, 99);
        g.fillStyle = '#483832';
        g.fillRect(x + w / 2 - 2, y, 4, 99);
        g.fillRect(x, y + 27, w, 4);
        g.fillStyle = '#352d29';
        g.fillRect(x - 12, y + 105, w + 24, 8);
        g.fillStyle = '#e4effa';
        g.fillRect(x - 10, y + 94, w + 20, 12);
        if (lit) {
          const pool = g.createRadialGradient(x + 38, y + 43, 5, x + 38, y + 43, 95);
          pool.addColorStop(0, 'rgba(255,177,76,.4)');
          pool.addColorStop(1, 'rgba(255,125,25,0)');
          g.fillStyle = pool;
          g.fillRect(x - 58, y - 54, 190, 190);
        }
      }
      g.fillStyle = '#43393a';
      g.fillRect(0, 243, 512, 13);
      g.restore();
    }
  });
}

export function cottage(facades, buildings, forest, shade, { x, z, w, l, h, i, snow, timber }) {
  const rnd = random(i * 1087 + 52);
  const trim = 0x4a3632;
  for (let side of [-1, 1]) {
    buildings.box(x + w * 0.26 * side, h + w * 0.12, z, w * 0.654, 0.44, l + 1.3, snow, [0, 0, -side * 0.48]);
    buildings.box(x + w * 0.26 * side, h + w * 0.12 - 0.31, z, w * 0.64, 0.21, l + 1.12, trim, [
      0,
      0,
      -side * 0.48,
    ]);
    buildings.tri(
      [x - w * 0.5, h - 0.09, z + l * 0.5 * side],
      [x + w * 0.5, h - 0.09, z + l * 0.5 * side],
      [x, h + w * 0.24, z + l * 0.5 * side],
      timber
    );
    const face = (a, b, c, d, n) => {
      const u = (n % 2) * 0.5,
        v = 1 - Math.floor(n / 2) * 0.25;
      facades.quad(a, b, c, d, 0xffffff, [
        [u + 0.003, v - 0.247],
        [u + 0.497, v - 0.247],
        [u + 0.497, v - 0.003],
        [u + 0.003, v - 0.003],
      ]);
    };
    const u = z + l * 0.5 * side,
      r = x + w * 0.5 * side;
    face([x - w / 2, -0.1, u], [x + w / 2, -0.1, u], [x + w / 2, h, u], [x - w / 2, h, u], 2 * (i % 4));
    face([r, -0.1, z - l / 2], [r, -0.1, z + l / 2], [r, h, z + l / 2], [r, h, z - l / 2], 2 * (i % 4) + 1);
    if (i % 3 === 1 && side > 0) {
      const y = h + w * 0.305;
      buildings.box(x + w * 0.18, y - 0.67, z - 0.81, 0.62, 1.73, 0.84, 0x674942);
      buildings.box(x + w * 0.18, y + 0.26, z - 0.81, 0.8, 0.17, 1.04, snow);
    }
    // Snowy spruce groves break up the straight line of rooftops.
    const d = Math.hypot(x, z);
    for (let j = 0; j < 4; j++) {
      const a = side * (9 + j * 3.7 + rnd() * 2),
        b = rnd() * 9.6 - 2;
      const tx = x + (-a * z + b * x) / d,
        tz = z + (a * x + b * z) / d;
      const type = Math.floor(rnd() * 5),
        u0 = (type + 0.006) / 6,
        u1 = (type + 0.994) / 6;
      const tall = 6 + rnd() * 10,
        width = tall * 0.208,
        rx = (width * z) / d,
        rz = (-width * x) / d;
      forest.quad(
        [tx - rx, -0.67, tz - rz],
        [tx + rx, -0.67, tz + rz],
        [tx + rx, tall, tz + rz],
        [tx - rx, tall, tz - rz],
        [0x9ca9b9, 0x9ca9b9, 0xffffff, 0xffffff],
        [
          [u0, 0],
          [u1, 0],
          [u1, 1],
          [u0, 1],
        ]
      );
    }
  }
  const dx = w * 0.97,
    dz = l * 0.91;
  shade.quad(
    [x - dx, -0.041, z - dz],
    [x + dx, -0.041, z - dz],
    [x + dx, -0.041, z + dz],
    [x - dx, -0.041, z + dz],
    0x1a2d40
  );
}
