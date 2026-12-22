import { clamp } from './math.js';

import { AXLES, BASE, dimensions } from './dimensions.js';
import { engineSetup } from './vehicle-configs.js';

export const CARS = [
  {
    id: '2105',
    name: 'Пятёрка',
    motor: '1.6',
    hp: 116,
    mass: 1010,
    front: 0.535,
    inertia: 1230,
    note: 'Лёгкая и отзывчивая',
    color: 0,
    number: 66,
  },
  {
    id: '2106',
    name: 'Шестёрка',
    motor: '1.7',
    hp: 128,
    mass: 1060,
    front: 0.55,
    inertia: 1340,
    note: 'Тяга на выходе из дуги',
    color: 2,
    number: 96,
  },
  {
    id: '2104',
    name: 'Четвёрка',
    motor: '1.8',
    hp: 135,
    mass: 1130,
    front: 0.506,
    inertia: 1530,
    note: 'Держит длинный занос',
    color: 5,
    number: 74,
  },
  {
    // Independent tuning profile; reuses the fully featured VAZ-2104 asset.
    id: '21004',
    name: 'Четвёрка 21004',
    motor: '1.8',
    hp: 135,
    mass: 1230,
    front: 0.506,
    inertia: 1530,
    note: 'Штатный мотор; M57 и 2JZ доступны как свапы',
    color: 5,
    number: 4,
  },
  {
    // Experimental BMW E36 325i profile; temporarily reuses the 2106 sedan body asset.
    id: 'E36',
    brand: 'BMW',
    bodyStyle: 'купе',
    name: 'E36 325i',
    motor: '2.5',
    hp: 192,
    mass: 1390,
    front: 0.515,
    inertia: 1660,
    note: 'Рядная шестёрка M50 · задний привод',
    color: 7,
    number: 36,
  },
];
export const PAINT = [
  ['Пламя', 0xf03217],
  ['Фарфор', 0xece6ce],
  ['Лазурь', 0x0a7bcc],
  ['Мята', 0x10bbb1],
  ['Лимон', 0xffbe12],
  ['Хвоя', 0x126056],
  ['Баклажан', 0x7c39bd],
  ['Графит', 0x252831],
];
export const PARTS = [
  {
    key: 'tires',
    title: 'Резина',
    desc: 'Зацеп на льду',
    levels: ['Зимний шип', 'Ралли шип', 'Двойной шип', 'Лёд Спорт'],
    costs: [450, 1100, 2000],
    icon: 'tire',
  },
  {
    key: 'rack',
    title: 'Выворот',
    desc: 'Больше угол и быстрее руль',
    levels: [43, 49, 55, 61],
    unit: '°',
    costs: [400, 850, 1650],
    icon: 'steer',
  },
  {
    key: 'engine',
    title: 'Двигатель',
    desc: 'Сток, Stage 1, Stage 2 и Stage 3',
    levels: ['Сток', 'Stage 1', 'Stage 2', 'Stage 3'],
    costs: [650, 1300, 2400],
    icon: 'engine',
  },
  {
    key: 'springs',
    title: 'Подвеска',
    desc: 'Меньше крен на перекладках',
    levels: ['Спорт', 'Газомасло', 'Койловеры', 'Кольцо'],
    costs: [350, 850, 1500],
    icon: 'spring',
  },
];
export const STYLES = [
  {
    key: 'vinyl',
    title: 'Ливрея',
    levels: ['Урал 66', 'Полоса', 'Чистый кузов', 'Северное сияние'],
    costs: [0, 0, 0, 500],
  },
  {
    key: 'wheels',
    title: 'Диски',
    levels: ['Белый ралли', 'Графит', 'Бронза', 'Турбина', 'Штампы R13'],
    costs: [0, 0, 300, 600, 0],
  },
  { key: 'wing', title: 'Спойлер', levels: ['Лип', 'Без спойлера', 'Крыло'], costs: [0, 0, 450] },
  { key: 'lights', title: 'Свет', levels: ['Тёплый', 'Ксенон', 'Ралли'], costs: [0, 0, 400] },
];
export const DEFAULT_CONFIG = {
  tires: 0,
  rack: 0,
  engine: 0,
  engineSwap: 0,
  springs: 0,
  vinyl: 0,
  wheels: 0,
  wing: 0,
  lights: 0,
  paint: 0,
  model: 0,
  number: 66,
};
export function cleanConfig(raw = {}) {
  const cfg = { ...DEFAULT_CONFIG };
  const index = (n, max) => (Number.isInteger(n) ? clamp(n, 0, max) : 0);
  cfg.model = index(raw?.model, CARS.length - 1);
  cfg.engineSwap = index(raw?.engineSwap, 2);
  cfg.number = clamp(index(raw?.number ?? 66, 99), 1, 99);
  cfg.paint = index(raw?.paint, PAINT.length - 1);
  for (const p of [...PARTS, ...STYLES]) cfg[p.key] = index(raw?.[p.key], p.levels.length - 1);
  return cfg;
}
export function vehicleSpec(config) {
  const cfg = cleanConfig(config),
    car = CARS[cfg.model],
    shell = dimensions(cfg.model);
  const engine = engineSetup(cfg.model, cfg.engineSwap, cfg.engine);
  return {
    ...car,
    bodyOffset: shell.center - AXLES[0] - BASE * (1 - car.front),
    bodyLength: shell.length,
    hp: engine ? engine.hp : car.hp + [0, 19, 43, 74][cfg.engine],
    ...(engine ? { engine, gearbox: engine.gearbox } : {}),
    mu: 0.674 + 0.049 * cfg.tires,
    lock: PARTS[1].levels[cfg.rack],
    rackRate: 265 + 30 * cfg.rack,
    stiffness: 1 + 0.18 * cfg.springs,
    height: 0.487 - 0.032 * cfg.springs,
    trim: cfg.springs,
  };
}
