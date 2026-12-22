import { dent, PANELS, repairBill } from './damage.js';
import { icon } from './icons.js';
import { number } from './math.js';

// Plan view, nose up. Every painted segment uses the same zone numbers
// as the impact solver and the three-dimensional body.
const regions = [
  'M17 4H63L61 15H19Z',
  'M15 5L17 16H31V34H8V16Z',
  'M65 5L63 16H49V34H72V16Z',
  'M8 36H18L20 67H8Z',
  'M62 36H72V67H60Z',
  'M8 69H20L18 95H8Z',
  'M60 69H72V95H62Z',
  'M8 97H29V119H17L13 129L8 123Z',
  'M51 97H72V123L67 129L63 119H51Z',
  'M18 121H62L65 132H15Z',
];
// Frame the worst dent first. The orbit button at each invoice line
// can inspect smaller impacts without spending any banked points.
export function damagedPanel(bits, zone) {
  if (!bits) return null;
  let index = 0;
  if (Number.isInteger(zone) && PANELS[zone] && dent(bits, zone)) index = zone;
  else for (let i = 1; i < PANELS.length; i++) if (dent(bits, i) > dent(bits, index)) index = i;
  const side = index % 2 ? -1 : 1;
  if (index === 0) return { index, angle: -0.23, z: -1.55 };
  if (index === 9) return { index, angle: 2.96, z: 1.75 };
  const row = (index - 1) >> 1;
  return { index, angle: side * [0.87, 1.31, 1.86, 2.29][row], z: [-1.42, -0.19, 0.74, 1.54][row] };
}
function plan(bits, selected) {
  return `<svg viewBox="0 0 80 136" class="bodyPlan" aria-hidden="true">
    <path fill="#263e55" stroke="#acc8df" stroke-width="1.4" d="M18 3H62Q73 3 73 19V119Q73 133 63 133H17Q7 133 7 119V19Q7 3 18 3Z"/>
    <path fill="#061728" stroke="#648097" d="M19 33H61L58 101H22Z"/>
    <path fill="#24394d" stroke="#6a8499" d="M24 48H56L57 88H23Z"/>
    <path fill="none" stroke="#5b788e" stroke-width="1.7" d="M14 30H66M15 104H65M24 43H56M24 93H56M3 46L11 44H69L77 46"/>
    ${regions
      .map((d, i) => {
        const k = dent(bits, i);
        const fill = k >= 5 ? '#ff5429' : k >= 3 ? '#ff8b43' : k ? '#ffcc68' : '#648198';
        return (
          '<path fill="' +
          fill +
          '" ' +
          (selected === i ? 'stroke="#fff" stroke-width="2.2"' : '') +
          ' d="' +
          d +
          '"/>'
        );
      })
      .join('')}
  </svg>`;
}
export function repairSummary(p, online) {
  const bits = p.dents[p.model];
  if (!bits) return '';
  const cost = number(repairBill(bits)) + ' очк.';
  return online
    ? '<p class="helpText">Ремонт в гараже · ' + cost + '</p>'
    : '<button class="line repairSummary" data-action="body-shop">' +
        icon('garage') +
        'Ремонт кузова <b>' +
        cost +
        '</b>' +
        icon('next') +
        '</button>';
}
export function bodyShop(p, selected) {
  const bits = p.dents[p.model];
  const bill = repairBill(bits);
  const button = (zone, price) =>
    `<button class="fixPart" data-action="fix-body" data-value="${zone}" ${p.repairPoints < price ? 'disabled' : ''} aria-label="Починить · ${zone === -1 ? 'Весь кузов' : PANELS[zone]} · ${number(price)} очков">${number(price)} очк.</button>`;
  return `<div class="bodyShop">
    <div class="bodySheet">${plan(bits, selected)}
      <div><span>Очки за дрифт</span><strong>${number(p.repairPoints)}</strong>
        ${bill ? '<div class="fixAll"><b>Починить всё</b>' + button(-1, bill) + '</div>' : '<b class="allFixed">' + icon('tick') + ' Кузов цел</b>'}
      </div>
    </div>
    <p class="repairHelp">${bill > p.repairPoints ? 'Для полного ремонта нужно ещё ' + number(bill - p.repairPoints) + ' очк. ' : ''}${bill ? 'Нажми на деталь для осмотра, на цену для ремонта.' : 'Лёгкие касания в паре не оставляют вмятин.'} Рекорды и кредиты сохраняются.</p>
    ${PANELS.map((name, i) => (dent(bits, i) ? `<div class="fixLine"><button class="viewDent" data-action="view-dent" data-value="${i}" aria-label="Рассмотреть · ${name}" aria-pressed="${selected === i}">${icon('orbit')}<span>${name}</span></button>${button(i, repairBill(bits, i))}</div>` : '')).join('')}
  </div>`;
}
