const paths = {
  chassis: '<rect x="2" y="3" width="4" height="6" rx="1"/><rect x="18" y="3" width="4" height="6" rx="1"/><rect x="2" y="15" width="4" height="6" rx="1"/><rect x="18" y="15" width="4" height="6" rx="1"/><path d="M6 6h12M6 18h4m4 0h4M12 7v9"/><circle cx="12" cy="18" r="2"/>',
  layers: '<path d="m2.5 7 9.5-4 9.5 4-9.5 4zM2.5 12l9.5 4 9.5-4M2.5 17l9.5 4 9.5-4"/>',
  boot: '<path d="M3 13h2l3-5h8l3 5h2v5H3zM7 13h10m-8 2h6M5 10 3 6l4-3h10l4 3-2 4M5 18v3h2v-3m10 0v3h2v-3"/>',
  bonnet:
    '<path d="m3 8 9-5m-9 9h7l4-4h4l3 5v4h-2M3 17H2v-5m6 5h6"/><circle cx="5.5" cy="17" r="2.5"/><circle cx="16.5" cy="17" r="2.5"/>',
  doors: '<path d="M3 12 8 4h12v16H3zM5 12h15m-5 3h2"/>',
  wiper:
    '<path d="M1.5 6.5Q12-.7 22.5 6.5L18 16Q12 12.4 6 16Z"/><path d="M12 21 5.8 9m6.2 12 5.4-12"/><circle cx="12" cy="20.5" r="1" fill="currentColor"/>',
  gamepad:
    '<path d="M7 5h10c3 0 4 5 5 11 1 4-2 5-4 3l-3-3H9l-3 3c-2 2-5 1-4-3C3 10 4 5 7 5Z"/><path d="M6 10.5h4M8 8.5v4M15 11.5h.3m2.2-2H18"/>',
  record:
    '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="4.9" fill="currentColor" stroke="none"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>',
  music:
    '<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="6" cy="17.5" rx="3" ry="2.6"/><ellipse cx="18" cy="15.5" rx="3" ry="2.6"/>',
  chat: '<path d="M4 3.8h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8L6 22v-4.2H4a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2zM7 9h10M7 13h6"/>',
  mic: '<rect x="9" y="2.3" width="6" height="12" rx="3"/><path d="M5.5 10v1a6.5 6.5 0 0 0 13 0v-1M12 18v3.5M9 21.5h6"/>',
  micOff:
    '<path d="M9 5a3 3 0 0 1 6 0v6M9 9v2a3 3 0 0 0 4.7 2.5M5.5 10v1a6.5 6.5 0 0 0 10.4 5.2M18 13.4c.4-.8.5-1.3.5-3.4M12 18v3.5M9 21.5h6M3 3l18 18"/>',
  film: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 3v18M17 3v18M3 8h4M3 15h4M17 8h4M17 15h4M7 12h10"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  share: '<path d="M12 16V2m-5 5 5-5 5 5M4 10v11h16V10"/>',

  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  fullscreen: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6M3 15v6h6"/>',
  shrink: '<path d="M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6"/>',
  settings:
    '<path d="m10 2-.8 2.7-2.1 1.1-2.7-.6-2.2 3.5 1.9 2.2v2.2l-1.9 2.2 2.2 3.5 2.7-.6 2.1 1.1L10 22h4l.8-2.7 2.1-1.1 2.7.6 2.2-3.5-1.9-2.2v-2.2l1.9-2.2-2.2-3.5-2.7.6-2.1-1.1L14 2z"/><circle cx="12" cy="12" r="3.4"/>',
  player:
    '<path d="M2.5 13C2.5 6.2 6.8 3 12 3s9.5 4.1 9.5 10v5c0 2-1 2.5-3.5 2.5H7L3 17zM3 11.5l10 1.2.8 2.4L3 16M18 12v1"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9c0-3.7 6-4.2 6 0 0 2.3-3 2.2-3 4.6M12 17h.01"/>',
  back: '<path d="M21 12H3m8-8-8 8 8 8"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  prev: '<path d="m15 5-7 7 7 7"/>',
  go: '<path stroke="none" fill="currentColor" d="M0 3h6l7 9-7 9H0l7-9zM10 3h6l7 9-7 9h-6l7-9z"/>',
  dawn: '<path d="M2 17h20M4 21h16M6 17a6 6 0 0 1 12 0M12 2v6m-3-3 3-3 3 3M3 9l2 2m16-2-2 2"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  dusk: '<path d="M2 17h20M4 21h16M6 17a6 6 0 0 1 12 0M12 2v6M9 5l3 3 3-3M3 9l2 2m16-2-2 2"/>',
  twilight: '<path d="M2 17h20M5 21h14M6 17a6 6 0 1 1 12 0M19 2v6m-3-3h6M4 4v4M2 6h4"/>',
  moon: '<path d="M21.5 14A9.8 9.8 0 0 1 10 2.5 9.7 9.7 0 1 0 21.5 14ZM18 3v6m-3-3h6"/>',
  snow: '<path d="M12 1v22m-3-20 3 3 3-3m-6 18 3-3 3 3M2.5 6.5l19 11M2.5 17.5l19-11M3 10l4-1-1-4m12 14-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1"/>',
  location:
    '<path d="M19.5 9c0 5.7-7.5 13-7.5 13S4.5 14.7 4.5 9a7.5 7.5 0 0 1 15 0Z"/><circle cx="12" cy="9" r="2.6"/>',
  wallet: '<path d="m12 2 9 5v10l-9 5-9-5V7z"/><path d="M15 8H9l-1 8h7M9 12h5"/>',
  coin: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 0 22.4 6v12L12 24 1.6 18V6zM7 6.4h7.2c4.4 0 4.1 4.2 1.6 5.3 2.6 1.2 1.2 5.9-2.9 5.9H5.1zm2.4 2.4-.35 2h4.3c1 0 1.5-2 .3-2zM8.7 13l-.4 2.2h4.5c1.3 0 1.6-2.2.4-2.2z"/>',
  garage: '<path d="M2 20V7l10-5 10 5v13M6 18l1.6-5h8.8L18 18v3m-12 0v-3l1-1h10l1 1M6 9h12M6 20h12"/>',
  users:
    '<circle cx="9" cy="7.5" r="3.6"/><path d="M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m-.6-16a3.5 3.5 0 0 1 0 7M18 13a5 5 0 0 1 4 5v2"/>',
  route:
    '<path d="M4 14 9 4c1-2 4-2 5 0l6 11c2.8 5-2.4 8-5.8 4.7l-3.7-3.6c-1.4-1.4-3.1 0-4.9 2.1C3.6 20.5.8 18 4 14Z"/>',
  race: '<path d="M4 22V3m0 1c6-6 10 5 17-1v12c-7 6-11-5-17 1"/><path fill="currentColor" stroke="none" d="M5 4h5v4H5zm5 4 6 2v5l-6-3zm6-3h5v5h-5z"/>',
  camera:
    '<path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>',
  reset: '<path d="M3 10a9 9 0 1 1 1 7M3 4v6h6"/>',
  pause: '<path d="M7.7 5v14m8.6-14v14" stroke-width="4" stroke-linecap="square"/>',
  play: '<path d="M6 3 21 12 6 21Z" fill="currentColor"/>',
  hand: '<path d="M4 5a11 11 0 0 0 0 14M20 5a11 11 0 0 1 0 14M10 16V8h3a2.4 2.4 0 1 1 0 4.8h-3"/><circle cx="12" cy="12" r="7"/>',
  steer:
    '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2"/><path d="M3 10q9-3 18 0M3 12q7 0 8 9m2 0q1-9 8-9"/>',
  tire: '<ellipse cx="15" cy="12" rx="6" ry="10"/><ellipse cx="15" cy="12" rx="2.5" ry="5"/><path d="M15 2H9a6 10 0 0 0 0 20h6M5 6l3 1m-5 4 4 1m-3 4 4 2"/>',
  spring: '<path d="M12 2v3m0 14v3M5 5h14M5 19h14M6 9l12-2M6 13l12-2M6 17l12-2"/>',
  engine: '<path d="M1 10v7m0-4h4m4-9h6m-3 0v3M5 8h10l3 3h2V9h3v9h-3v-2h-2v3H9l-4-4z"/>',
  trophy: '<path d="M6 3h12v5c0 10-12 10-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 16v5m-5 0h10"/>',
  star: '<path d="m12 2 3.1 6.5 7.1 1-5.2 5 1.3 7-6.3-3.3-6.3 3.3 1.3-7-5.2-5 7.1-1Z" fill="currentColor" stroke="none"/>',
  flag: '<path d="M4 21V3m0 1c7-5 11 5 17 0v11c-7 5-11-5-17 0"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
  tick: '<path d="m4 12 5 5L20 6"/>',
  tune: '<path d="M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2"/><circle cx="13" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  home: '<path d="M3 10 12 3l9 7v11h-6v-7H9v7H3z"/>',
  timer: '<circle cx="12" cy="14" r="8"/><path d="M9 2h6m-3 4V2m6 6 2-2M12 14l3-4"/>',
  edit: '<path d="M16 4l4 4M4 16 18 2l4 4L8 20l-6 2z"/>',
  orbit: '<path d="M2 11c0-5 20-5 20 0s-20 5-20 0m3-4-3 4 4 2M18 17l4-5-3-2"/>',
};
export const icon = (name, cls = '') =>
  '<svg class="icon ' +
  cls +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (paths[name] || '') +
  '</svg>';
export const credits = (n) =>
  '<span class="money">' + icon('coin') + Math.floor(n).toLocaleString('ru-RU') + '</span>';
export const stars = (n) =>
  '<span class="stars">' + [0, 1, 2].map((i) => icon('star', i < n ? 'earned' : '')).join('') + '</span>';
export function iconButton(name, action, label) {
  return (
    '<button type="button" class="iconBtn" title="' +
    label +
    '" aria-label="' +
    label +
    '" data-action="' +
    action +
    '">' +
    icon(name) +
    '</button>'
  );
}
