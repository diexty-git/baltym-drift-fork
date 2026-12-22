// The first address keeps existing garages. The second serves the very
// same static build next to the room service. Storage stays per origin.
export const RESULTS_SITE = 'https://baltym-drift-results.ilyachet57.chatgpt.site';
export const GITHUB = 'https://ilyachet57-svg.github.io';
export const MAIN_GAME = GITHUB + '/baltym-drift/';
export const EXTRA_GAME = RESULTS_SITE + '/play/';

export function otherGame(location) {
  if (location.origin === GITHUB && /^\/baltym-drift\/(?:index\.html)?$/.test(location.pathname))
    return EXTRA_GAME;
  if (location.origin === RESULTS_SITE && /^\/play\/(?:index\.html)?$/.test(location.pathname))
    return MAIN_GAME;
  return '';
}

export function sameService(origin) {
  return origin === GITHUB || origin === RESULTS_SITE;
}
