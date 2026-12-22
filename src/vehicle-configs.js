// Factory engine and optional swap profiles for VAZ-21004 (model index 3).
// Stock ratings use factory specifications. Stage 1-3 are gameplay tune targets.
// Torque curve points between published factory peaks are approximations.
const STOCK_2104_CURVE = [
  [800, 115], [1200, 132], [1800, 145], [2500, 155],
  [3200, 165], [4000, 170], [4800, 168], [5400, 178],
  [5900, 150], [6200, 0],
];
const M57_CURVE = [
  [800, 300], [1000, 380], [1250, 500], [1500, 570],
  [1750, 580], [2250, 580], [2750, 560], [3200, 525],
  [3600, 490], [4000, 475], [4400, 456], [4800, 390], [5100, 0],
];
const JZ_CURVE = [
  [800, 180], [1000, 230], [1500, 300], [2000, 350],
  [2500, 390], [3000, 425], [3600, 451], [4200, 440],
  [4800, 410], [5200, 380], [5600, 351], [6200, 320],
  [6800, 250], [7100, 0],
];

export const ENGINE_SWAPS_21004 = [
  {
    id: 'stock-18',
    name: 'Штатный 1.8',
    code: 'ВАЗ-2104 1.8',
    description: 'Родной атмосферный мотор · заводская конфигурация игры',
    fuel: 'Бензин',
    factoryHp: 135,
    factoryTorqueNm: 170,
    powerRpm: 5600,
    torqueRpm: 4000,
    idleRpm: 850,
    revLimit: 6200,
    shiftUpRpm: 5900,
    shiftDownRpm: 2200,
    throttleResponse: 9.5,
    efficiency: 0.9,
    torqueCurve: STOCK_2104_CURVE,
    gearbox: null,
    stageMultipliers: [1, 154 / 135, 178 / 135, 209 / 135],
  },
  {
    id: 'm57-biturbo',
    name: 'M57 Bi-Turbo',
    code: 'M57D30T2',
    description: '3.0 дизель · последовательный twin-turbo',
    fuel: 'Дизель',
    factoryHp: 286,
    factoryTorqueNm: 580,
    powerRpm: 4400,
    torqueRpm: 1750,
    idleRpm: 780,
    revLimit: 5000,
    shiftUpRpm: 4650,
    shiftDownRpm: 1750,
    throttleResponse: 8.5,
    efficiency: 0.88,
    torqueCurve: M57_CURVE,
    gearbox: {
      name: 'ZF 6HP26',
      // 6HP26 ratios; final drive is the gameplay calibration for the 21004 chassis.
      ratios: [4.17, 2.34, 1.52, 1.14, 0.87, 0.69],
      finalDrive: 2.56,
    },
    stageMultipliers: [1, 1.12, 1.25, 1.4],
  },
  {
    id: '2jz-gte',
    name: '2JZ-GTE',
    code: '2JZ-GTE VVT-i',
    description: '3.0 бензин · последовательный twin-turbo',
    fuel: 'Бензин',
    factoryHp: 280,
    factoryTorqueNm: 451,
    powerRpm: 5600,
    torqueRpm: 3600,
    idleRpm: 750,
    revLimit: 7000,
    shiftUpRpm: 6500,
    shiftDownRpm: 3000,
    throttleResponse: 10.5,
    efficiency: 0.9,
    torqueCurve: JZ_CURVE,
    gearbox: {
      name: '6-speed V161 ratio set',
      // Late JDM ratios; V161 is the commonly used enthusiast name.
      ratios: [3.724, 2.246, 1.541, 1.205, 1.0, 0.818],
      finalDrive: 3.266,
    },
    stageMultipliers: [1, 1.18, 1.43, 1.79],
  },
];

// BMW E36 325i (M50B25) prototype. Peak ratings are reference values;
// intermediate torque points and final-drive calibration are gameplay approximations.
const BMW_E36_325I = {
  id: 'bmw-e36-m50b25',
  name: 'BMW E36 325i',
  code: 'M50B25',
  description: '2.5 бензин · атмосферная рядная шестёрка',
  fuel: 'Бензин',
  factoryHp: 192,
  factoryTorqueNm: 245,
  powerRpm: 5900,
  torqueRpm: 4000,
  idleRpm: 750,
  revLimit: 6500,
  shiftUpRpm: 6200,
  shiftDownRpm: 2600,
  throttleResponse: 10,
  efficiency: 0.9,
  torqueCurve: [
    [750, 160], [1000, 180], [1500, 205], [2000, 220],
    [2500, 232], [3000, 240], [4000, 245], [4500, 242],
    [5000, 238], [5500, 235], [5900, 232], [6300, 210], [6600, 0],
  ],
  gearbox: {
    name: '5-speed manual · prototype',
    ratios: [4.23, 2.52, 1.66, 1.22, 1.0],
    finalDrive: 3.15,
  },
  stageMultipliers: [1, 1.08, 1.18, 1.32],
};
export const ENGINE_STAGE_LABELS = ['Сток', 'Stage 1', 'Stage 2', 'Stage 3'];
export const ENGINE_SWAP_COST = 5000;

export function engineSetup(model, swap = 0, stage = 0) {
  if (model !== 3 && model !== 4) return null;
  const selected = model === 4 ? BMW_E36_325I : ENGINE_SWAPS_21004[swap] ?? ENGINE_SWAPS_21004[0];
  const level = Math.max(0, Math.min(3, stage | 0));
  const multiplier = selected.stageMultipliers[level];
  const curve = selected.torqueCurve.map(([rpm, torque]) => [rpm, Math.round(torque * multiplier)]);
  return {
    id: selected.id,
    name: selected.name,
    code: selected.code,
    description: selected.description,
    fuel: selected.fuel,
    label: ENGINE_STAGE_LABELS[level],
    hp: Math.round(selected.factoryHp * multiplier),
    peakTorqueNm: Math.round(selected.factoryTorqueNm * multiplier),
    powerRpm: selected.powerRpm,
    torqueRpm: selected.torqueRpm,
    idleRpm: selected.idleRpm,
    revLimit: selected.revLimit,
    shiftUpRpm: selected.shiftUpRpm,
    shiftDownRpm: selected.shiftDownRpm,
    throttleResponse: selected.throttleResponse,
    efficiency: selected.efficiency,
    torqueCurve: curve,
    gearbox: selected.gearbox,
  };
}
