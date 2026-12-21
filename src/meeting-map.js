import { BAYS, GATE_POSTS, RINGS, SLALOM, PLAZA } from './plaza.js';
import { PAINT } from './specs.js';

const TAU = Math.PI * 2;
const color = (p) => '#' + PAINT[p.cfg.paint][1].toString(16).padStart(6, '0');
const code = (p) => String(p.slot + 1).padStart(2, '0');
export const radarHTML = `
 <div class="lotRadar">
   <div class="lotRange">
     <button data-action="meet-scale" data-value="0" aria-pressed="true">Весь лёд</button>
     <button data-action="meet-scale" data-value="1" aria-pressed="false">Стоянка</button>
   </div>
   <canvas id="lotRadar" width="800" height="560" aria-label="Расположение участников"></canvas>
   <div class="lotLegend"><span>Ты</span><span>Пилоты</span><span>Метка</span></div>
 </div>`;

// Cache the painted surface. Only the cars and the selected distance line
// change as drivers move. Hit targets are measured in CSS pixels.
export class VenueMap {
  constructor(canvas, select) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.base.width = 800;
    this.base.height = 560;
    this.pins = [];
    this.setScale(0);
    canvas.onclick = (e) => {
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / 800, rect.height / 560);
      const x = 400 + (e.clientX - rect.left - rect.width * 0.5) / scale,
        z = 280 + (e.clientY - rect.top - rect.height * 0.5) / scale;
      let closest = null,
        dist = 16 / scale;
      for (const p of this.pins) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < dist) {
          dist = d;
          closest = p;
        }
      }
      if (closest) select(closest.slot);
    };
  }
  setScale(close) {
    this.close = !!close;
    this.pins.length = 0;
    this.factor = close ? 6.44 : 1.85;
    this.origin = close ? 101 : 0;
    for (const el of this.canvas.parentElement.querySelectorAll('[data-action=meet-scale]'))
      el.setAttribute('aria-pressed', String(!!Number(el.dataset.value) === this.close));
    const g = this.base.getContext('2d');
    g.fillStyle = '#0c2032';
    g.fillRect(0, 0, 800, 560);
    g.save();
    g.translate(400, 280 - this.origin * this.factor);
    g.scale(this.factor, this.factor);
    const k = 1 / this.factor;
    g.lineWidth = 3 * k;
    g.strokeStyle = '#8db4c8';
    g.beginPath();
    for (const p of PLAZA.path) g.lineTo(p.x, p.z);
    g.closePath();
    g.fillStyle = '#183b53';
    g.fill();
    g.stroke();
    g.clip();
    g.strokeStyle = '#a7d5ed15';
    g.lineWidth = k;
    for (let i = -200; i <= 200; i += 20) {
      g.beginPath();
      g.moveTo(i, -140);
      g.lineTo(i, 140);
      g.moveTo(-200, i);
      g.lineTo(200, i);
      g.stroke();
    }
    const label = (str, x, z, size = 21) => {
      g.fillStyle = '#a5d6eb';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '700 ' + size * k + 'px "Golos Text Variable", sans-serif';
      g.fillText(str, x, z);
    };
    const dot = (p, r, c) => {
      g.beginPath();
      g.arc(p.x, p.z, r, 0, TAU);
      g.fillStyle = c;
      g.fill();
    };
    const ring = (p, r, w, tint) => {
      g.lineWidth = w;
      g.strokeStyle = tint;
      g.beginPath();
      g.arc(p.x, p.z, r, 0, TAU);
      g.stroke();
    };
    for (const p of RINGS) {
      ring(p, p.r, 16, '#345b72');
      g.setLineDash([4, 4]);
      ring(p, p.r, 1, '#badae3');
      g.setLineDash([]);
      dot(p, 2.8, '#ff7443');
      label(p.x < 0 ? 'Западный круг' : 'Восточный круг', p.x, 53);
    }
    for (const p of SLALOM) dot(p, 2.56, '#ff7844');
    label('Змейка', 0, -115);
    for (const p of BAYS) {
      g.save();
      g.translate(p.x, p.z);
      g.rotate(p.yaw);
      g.fillStyle = '#527e91';
      g.fillRect(-1.75, -3.1, 3.5, 6.2);
      g.restore();
    }
    for (const p of GATE_POSTS) dot(p, close ? 0.9 : 2, '#ff824f');
    g.strokeStyle = '#81bbcf';
    g.lineWidth = 0.55;
    g.beginPath();
    g.moveTo(-13, 96);
    g.lineTo(13, 96);
    g.stroke();
    if (close) {
      label('На лёд ↑', 0, 86, 25);
      label('Стартовая арка', 0, 101, 18);
      label('Кафе и тёплый бокс', 0, 135, 22);
    } else label('Стоянка', 0, 82);
    g.restore();
  }
  point(c) {
    return { x: 400 + c.x * this.factor, z: 280 + (c.z - this.origin) * this.factor };
  }
  draw(n, car, others) {
    const g = this.ctx;
    g.drawImage(this.base, 0, 0);
    this.pins.length = 0;
    const me = this.point(car),
      group = [];
    for (const player of n.roster) {
      const self = player.slot === n.slot;
      const p = self ? car : others.find((o) => o.id === 'player' + player.slot);
      const badge = document.getElementById('range' + player.slot);
      const dist = p ? Math.round(Math.hypot(p.x - car.x, p.z - car.z)) : null;
      const tag = dist == null ? '…' : dist + ' м';
      if (badge && badge.textContent !== tag) badge.textContent = tag;
      if (!p) continue;
      const { x, z } = this.point(p);
      const marked = n.meeting.focus === player.slot;
      if (marked) {
        g.beginPath();
        g.setLineDash([8, 10]);
        g.lineWidth = 3;
        g.strokeStyle = '#ffdb4b';
        g.moveTo(me.x, me.z);
        g.lineTo(x, z);
        g.stroke();
        g.setLineDash([]);
      }
      if (x < 0 || x > 800 || z < 0 || z > 560) continue;
      if (!self) this.pins.push({ x, z, slot: player.slot });
      group.push({ x, z, p, player, marked, self });
    }
    group.sort((a, b) => Number(a.self) + 2 * Number(a.marked) - Number(b.self) - 2 * Number(b.marked));
    for (const q of group) {
      const { x, z, p, player, marked, self } = q;
      const parked = !this.close && p.z > 99 && Math.abs(p.x) < 58;
      const size = marked || self ? 16 : parked ? 6 : this.close ? 12 : 14;
      const tint = marked ? '#ffdf51' : self ? '#ff5c21' : '#8af7ef';
      g.save();
      g.translate(x, z);
      g.beginPath();
      g.arc(0, 0, size, 0, TAU);
      g.fillStyle = parked || marked || self ? tint : '#0b2434';
      g.fill();
      g.lineWidth = parked ? 1.5 : 3;
      g.strokeStyle = self ? 'white' : parked ? '#153b50' : tint;
      g.stroke();
      if (!parked || self || marked) {
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = 'bold ' + (size + 1) + 'px "Golos Text Variable", sans-serif';
        g.fillStyle = marked ? '#0b1827' : 'white';
        g.fillText(code(player), 0, 1);
        g.rotate(p.yaw);
        g.fillStyle = marked || self ? tint : color(player);
        g.strokeStyle = tint;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(-5, -size - 4);
        g.lineTo(0, -size - 11);
        g.lineTo(5, -size - 4);
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.restore();
    }
  }
}
