// Editable engine and gearbox data for the VAZ-21004 (model index 3).
// Edit hp, peakTorqueNm, torqueCurve, idleRpm, revLimit and shift points per stage.
// Gear ratios and final drive are below. The other three cars keep legacy physics.
export const ENGINE_STAGES_21004 = [
  {
    label: 'Сток',
    hp: 235,
    peakTorqueNm: 500,
    idleRpm: 780,
    revLimit: 5000,
    shiftUpRpm: 4650,
    shiftDownRpm: 1750,
    throttleResponse: 8.5,
    efficiency: 0.88,
    torqueCurve: [
      [800, 280], [1000, 350], [1400, 430], [1800, 500],
      [2200, 500], [2700, 485], [3200, 455], [3600, 440],
      [4000, 420], [4400, 370], [4800, 290], [5100, 0],
    ],
  },
  {
    label: 'Stage 1',
    hp: 280,
    peakTorqueNm: 600,
    idleRpm: 780,
    revLimit: 5100,
    shiftUpRpm: 4750,
    shiftDownRpm: 1800,
    throttleResponse: 9,
    efficiency: 0.88,
    torqueCurve: [
      [800, 320], [1000, 410], [1400, 520], [1800, 600],
      [2200, 600], [2700, 585], [3200, 555], [3600, 530],
      [4000, 500], [4400, 445], [4850, 340], [5200, 0],
    ],
  },
  {
    label: 'Stage 2',
    hp: 330,
    peakTorqueNm: 700,
    idleRpm: 780,
    revLimit: 5200,
    shiftUpRpm: 4850,
    shiftDownRpm: 1850,
    throttleResponse: 9.5,
    efficiency: 0.87,
    torqueCurve: [
      [800, 350], [1000, 470], [1400, 610], [1800, 700],
      [2200, 700], [2700, 680], [3200, 650], [3600, 625],
      [4000, 588], [4450, 520], [4950, 390], [5300, 0],
    ],
  },
  {
    label: 'Stage 3',
    hp: 380,
    peakTorqueNm: 800,
    idleRpm: 780,
    revLimit: 5350,
    shiftUpRpm: 5000,
    shiftDownRpm: 1900,
    throttleResponse: 10,
    efficiency: 0.86,
    torqueCurve: [
      [800, 380], [1000, 520], [1400, 700], [1800, 800],
      [2200, 800], [2700, 775], [3200, 735], [3650, 710],
      [4000, 677], [4500, 600], [5050, 450], [5450, 0],
    ],
  },
];

export const GEARBOX_21004 = {
  // Five-speed manual gearbox plus final drive.
  ratios: [3.83, 2.20, 1.40, 1.00, 0.81],
  finalDrive: 3.15,
};

export function engineSetup(model, stage = 0) {
  if (model !== 3) return null;
  const setup = ENGINE_STAGES_21004[stage] ?? ENGINE_STAGES_21004[0];
  return { ...setup, torqueCurve: setup.torqueCurve.map(([rpm, torque]) => [rpm, torque]) };
}
