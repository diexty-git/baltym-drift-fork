export const LIGHTS = ['Рассвет', 'День', 'Закат', 'Ночь'];
export const LAPS = [1, 2, 3, 5, 10, 0];
export const lapLimit = (value) => (LAPS.includes(value) ? value : 1);
export const daylight = (value) =>
  Number.isInteger(value) && value >= 0 && value < LIGHTS.length ? value : -1;
export const themeFor = (track, choice) => (daylight(choice) < 0 ? track.theme : choice);
export const lapName = (value) =>
  value === 0 ? 'Без лимита' : value + ' ' + (value === 1 ? 'круг' : value < 5 ? 'круга' : 'кругов');
export function courseRules(source) {
  return { lapLimit: lapLimit(source?.lapLimit), daylight: daylight(source?.daylight) };
}
