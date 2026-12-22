import { canvasMap } from './geometry.js';
import { random } from './math.js';

const white = '#fff9e8',
  ink = '#101a28',
  red = '#ff381a';
const poly = (g, fill, ...pts) => {
  g.beginPath();
  g.moveTo(...pts[0]);
  for (let j = 1; j < pts.length; j++) g.lineTo(...pts[j]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
};
const lettering = (g, txt, x, y, size, fill = white, width = 1200, italic = false) => {
  g.save();
  g.fillStyle = fill;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = size + 'px "Russo One", Arial, sans-serif';
  g.translate(x, y);
  if (italic) g.transform(1, 0, -0.17, 1, 0, 0);
  g.fillText(txt, 0, 0, width);
  g.restore();
};
export function logo(g, x, y, s, fill) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  for (let i = 0; i < 3; i++) {
    const x = 34 * i;
    poly(g, fill, [x, 40], [x + 26, 0], [x + 51, 0], [x + 25, 40]);
  }
  g.restore();
}

export function decalAtlas(config, reduced = false) {
  const unit = reduced === 'far' ? 0.25 : reduced ? 0.5 : 1;
  return canvasMap(2048 * unit, 1024 * unit, (g) => {
    g.scale(unit, unit);
    const num = String(config.number).padStart(2, '0');
    const light = config.paint === 1 || config.paint === 4;
    const accent = light ? red : white;
    const dark = config.paint === 7 || config.paint === 5;
    for (let side = 0; side < 2; side++) {
      g.save();
      g.translate(0, 384 * side);
      g.beginPath();
      g.rect(0, 0, 2048, 384);
      g.clip();
      if (side) {
        g.translate(2048, 0);
        g.scale(-1, 1);
      }
      const label = (txt, x, y, size, color, width, slant = true) => {
        g.save();
        g.translate(x, y);
        if (side) g.scale(-1, 1);
        lettering(g, txt, 0, 0, size, color, width, slant);
        g.restore();
      };
      if (config.vinyl === 0) {
        poly(
          g,
          ink,
          [-30, 303],
          [950, 296],
          [1390, -5],
          [2050, -5],
          [2050, 103],
          [1810, 106],
          [1410, 362],
          [-30, 350]
        );
        poly(g, accent, [-20, 265], [916, 258], [1295, -20], [1467, -20], [1008, 310], [-20, 320]);
        poly(g, accent, [1050, 309], [1488, -3], [1545, -3], [1097, 309]);
        poly(g, light ? white : '#ff9b26', [1124, 310], [1575, -8], [1631, -8], [1176, 310]);
        poly(g, accent, [1198, 310], [1434, 147], [1388, 239], [1306, 310]);
        label('URAL', 1588, 64, 67, white, 228);
        label('ICE SERIES', 1616, 113, 21, white, 132);
        label('БАЛТЫМ', 1044, 314, 28, white, 266);
        label('DRIFT', 1240, 314, 28, '#ffb52d', 160);
        logo(g, 148, 82, 0.61, accent);
        label('RACING', 183, 125, 19, accent, 82);
      } else if (config.vinyl === 1) {
        poly(g, ink, [0, 157], [2048, 123], [2048, 225], [0, 258]);
        for (const y of [0, 111])
          poly(g, accent, [0, 143 + y], [2048, 109 + y], [2048, 119 + y], [0, 153 + y]);
        label('ЖИГУЛИ', 1186, 183, 59, white, 333);
      } else if (config.vinyl === 3) {
        const rng = random(2026);
        for (let i = 0; i < 68; i++) {
          const x = 1880 * rng(),
            y = 430 * rng();
          poly(
            g,
            ['#020e2b', '#6812dd', '#00dedb', '#d4ee51', white, '#1b1741'][i % 6],
            [x, y],
            [x + 20 + 250 * rng(), y - 25],
            [x + 390, y - 370 * rng()]
          );
        }
        label('СЕВЕР', 1180, 191, 76, white, 260);
      }
      if (config.vinyl !== 2) {
        g.fillStyle = ink;
        g.beginPath();
        if (g.roundRect) g.roundRect(655, 79, 246, 208, 10);
        else g.rect(655, 79, 246, 208);
        g.fill();
        g.fillStyle = white;
        g.fillRect(661, 111, 234, 170);
        label('ICE DRIFT', 777, 97, 24, white, 192);
        label(num, 775, 211, 174, ink, 211);
        label('SPORT', 555, 119, 36, dark ? white : accent, 115);
        label('BALTYM', 570, 157, 23, dark ? white : accent, 106);
        g.fillStyle = accent;
        g.fillRect(519, 139, 104, 3);
        label('LADA', 394, 60, 32, accent, 120);
        label('URAL    •    66', 646, 314, 22, white, 172);
      }
      // Weathering is concentrated below the rubbing strip.
      const rng = random(300 + side);
      for (let i = 0; i < 3500; i++) {
        const x = rng() * 2048,
          y = 384 - 255 * Math.pow(rng(), 4);
        g.fillStyle = 'rgba(217,227,235,' + (0.12 + rng() * 0.33) + ')';
        g.fillRect(x, y, 0.6 + rng() * 3, 1 + rng() * 4);
      }
      g.restore();
    }
    // Plate and windscreen banners share the same atlas as the side graphics.
    g.fillStyle = '#12151b';
    g.fillRect(0, 768, 560, 122);
    g.fillStyle = '#f6f6ee';
    g.fillRect(5, 773, 550, 112);
    g.fillStyle = ink;
    g.fillRect(420, 773, 5, 112);
    lettering(g, 'Т', 49, 839, 74, ink);
    lettering(g, '0' + num, 177, 835, 108, ink, 194);
    lettering(g, 'ВТ', 345, 839, 74, ink, 125);
    lettering(g, '196', 485, 814, 64, ink, 108);
    lettering(g, 'RUS', 461, 863, 23, ink, 55);
    for (const [i, c] of ['white', '#214f9b', '#d12d2d'].entries()) {
      g.fillStyle = c;
      g.fillRect(497, 850 + i * 8, 42, 8);
    }
    g.fillStyle = ink;
    g.fillRect(575, 768, 1465, 124);
    logo(g, 754, 790, 1.87, red);
    lettering(g, 'БАЛТЫМ', 1254, 841, 103, white, 536, true);
    lettering(g, 'ДРИФТ', 1700, 841, 103, '#ff5730', 400, true);
    g.fillStyle = ink;
    g.fillRect(575, 904, 1465, 119);
    lettering(g, 'URAL', 1001, 972, 102, white, 338, true);
    lettering(g, 'ICE', 1334, 972, 102, '#ff5b34', 235, true);
    lettering(g, 'SERIES', 1720, 972, 102, white, 493, true);
    lettering(g, num, 135, 982, 117, '#fff2a8', 203, true);
    // Leave a gutter for minified window numbers. The neighbouring boot badge
    // must not bleed into the glass when the mip level changes.
    g.fillStyle = '#14181f';
    g.fillRect(262, 901, 208, 48);
    lettering(g, ['ЖИГУЛИ  2105', 'LADA  1600', 'ЛАДА  2104'][config.model], 365, 927, 32, '#d6d6ce', 194);
    g.fillStyle = config.model === 1 ? '#90221f' : '#192232';
    g.fillRect(477, 901, 88, 122);
    g.strokeStyle = '#ece8dc';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(513, 922);
    g.lineTo(513, 978);
    g.lineTo(493, 989);
    g.lineTo(547, 989);
    g.lineTo(554, 973);
    g.stroke();
    poly(g, '#fbf8ed', [519, 919], [548, 955], [519, 967]);
  });
}
export function portion(x, y, w, h) {
  return [
    [x / 2048, 1 - (y + h) / 1024],
    [(x + w) / 2048, 1 - (y + h) / 1024],
    [(x + w) / 2048, 1 - y / 1024],
    [x / 2048, 1 - y / 1024],
  ];
}
export function sideUV(side, z, y) {
  let u = (z + 1.715) / 4.01;
  if (side > 0) u = 1 - u;
  return [
    Math.min(0.999, Math.max(0.001, u)),
    1 - ((side > 0 ? 384 : 0) + Math.max(2, Math.min(382, (384 * (0.895 - y)) / 0.755))) / 1024,
  ];
}
