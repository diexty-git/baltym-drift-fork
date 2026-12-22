// The room identifier must survive a messenger dropping the URL fragment.
// A code is still enough to enter, including through a v1 (#room=…) link.
import { otherGame } from './hosts.js';

const alphabet = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const similar = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', Р: 'P', Т: 'T', Х: 'X', У: 'Y' };
export function cleanCode(value) {
  const code = String(value || '')
    .toUpperCase()
    .replace(/[\s\u200b-\u200f\u2060-\u206f-]/g, '')
    .replace(/[АВСЕНКМРТХУ]/g, (v) => similar[v]);
  return alphabet.test(code) ? code : '';
}
export function readInvite(loc) {
  for (let data of [loc.search, loc.hash]) {
    if (!data) continue;
    data = data.slice(1);
    if (/^room%3d/i.test(data)) {
      try {
        data = decodeURIComponent(data);
      } catch {
        continue;
      }
    }
    const params = new URLSearchParams(data.split('#')[0]);
    const code = cleanCode(params.get('room'));
    if (code) return { code, meet: params.get('meet') === '1' };
  }
  return { code: '', meet: false };
}
export function pastedInvite(value) {
  const text = String(value || '').trim();
  const link = text.match(/https?:\/\/[^\s<>"']+/i);
  if (link) {
    try {
      return readInvite(new URL(link[0]));
    } catch {}
  }
  return { code: cleanCode(text), meet: false };
}
export function inviteLink(loc, code, meet) {
  const base = loc.origin + loc.pathname;
  const valid = cleanCode(code);
  return valid ? base + '?room=' + valid + (meet ? '&meet=1' : '') : base;
}
// No arbitrary URL, tracking parameters, local profile or score credential
// should cross to the alternate address. Only keep known game destinations.
export function backupLink(loc) {
  const base = otherGame(loc);
  if (!base) return '';
  const { code, meet } = readInvite(loc);
  if (code) return inviteLink(new URL(base), code, meet);
  const known =
    /^#(meet|rooms|graphics|repair|convoy|night|ice|66|practice|salon|stats|cars|clips|(?:assembly-)?210[456])$/;
  return base + (known.test(loc.hash) ? loc.hash : '');
}
export function cleanAddress(loc) {
  const url = new URL(loc.href);
  if (readInvite(loc).code) {
    url.searchParams.delete('room');
    url.searchParams.delete('meet');
    url.searchParams.delete('via');
    url.searchParams.delete('play');
    url.hash = '';
  }
  url.searchParams.delete('refresh');
  return url.pathname + url.search + url.hash;
}
// Telegram's in-app browsers can use the same UA as Chrome and Safari.
// Check only for the presence of the app's WebView interfaces. Do not
// invoke them or read any user, message or launch data.
function telegramView(env) {
  try {
    if (env?.TelegramWebviewProxy) return true;
    const handlers = env?.webkit?.messageHandlers;
    return !!(handlers?.performAction && handlers.contentInterface && handlers.blobInterface);
  } catch {
    return false;
  }
}
export function browserChoice(ua, touch = 0, env = typeof window === 'undefined' ? undefined : window) {
  const ios = /iPad|iPhone|iPod/i.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  const android = /android/i.test(ua);
  const inside =
    telegramView(env) ||
    /telegram|\bwv\b|instagram|FBAN|FBAV|VKApp|Line\//i.test(ua) ||
    (ios && /AppleWebKit/i.test(ua) && !/Safari|CriOS|FxiOS|EdgiOS/i.test(ua));
  return { ios, android, inside, name: ios ? 'Safari' : android ? 'Chrome' : 'браузере' };
}
// The external browser and the messenger must never both take a seat.
// WebViews may have no storage at all, so a returned intent is marked in
// its URL. Only an explicit "play here" starts the game in that WebView.
export function inviteMode(loc, platform, { framed = false, preview = false, standalone = false } = {}) {
  if (!readInvite(loc).code) return 'none';
  if (framed || preview) return 'manual';
  const params = new URLSearchParams(loc.search);
  if (
    standalone ||
    !platform.inside ||
    (!platform.ios && !platform.android) ||
    loc.protocol !== 'https:' ||
    params.get('play') === '1' ||
    params.get('lite') === '1'
  )
    return 'join';
  return params.get('via') === 'browser' ? 'choice' : 'handoff';
}
export function whenVisible(doc, fn) {
  const check = () => {
    if (doc.hidden || doc.prerendering) return;
    cancel();
    fn();
  };
  const cancel = () => {
    doc.removeEventListener('visibilitychange', check);
    doc.removeEventListener('prerenderingchange', check);
  };
  doc.addEventListener('visibilitychange', check);
  doc.addEventListener('prerenderingchange', check);
  check();
  return cancel;
}
export function externalLink(link, platform) {
  const url = new URL(link);
  if (url.protocol !== 'https:') return '';
  // Rebuild strictly from the game path, code & mode. Never forward app
  // tokens or arbitrary intent parameters from the address bar.
  const invite = readInvite(url);
  let safe = inviteLink(url, invite.code, invite.meet);
  if (invite.code) safe += '&via=browser';
  if (!invite.code && url.hash === '#meet') safe += '?venue=1';
  if (platform.ios) return 'x-safari-' + safe;
  if (platform.android)
    return (
      'intent://' +
      safe.slice(8) +
      '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' +
      encodeURIComponent(safe) +
      ';end'
    );
  return '';
}
