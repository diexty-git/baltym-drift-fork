// The room identifier must survive a messenger dropping the URL fragment.
// A code is still enough to enter, including through a v1 (#room=…) link.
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
export function cleanAddress(loc) {
  const url = new URL(loc.href);
  if (readInvite(loc).code) {
    url.searchParams.delete('room');
    url.searchParams.delete('meet');
    url.hash = '';
  }
  url.searchParams.delete('refresh');
  return url.pathname + url.search + url.hash;
}
export function browserChoice(ua, touch = 0) {
  const ios = /iPad|iPhone|iPod/i.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  const android = /android/i.test(ua);
  const inside =
    /telegram|\bwv\b|instagram|FBAN|FBAV|VKApp|Line\//i.test(ua) ||
    (ios && /AppleWebKit/i.test(ua) && !/Safari|CriOS|FxiOS|EdgiOS/i.test(ua));
  return { ios, android, inside, name: ios ? 'Safari' : android ? 'Chrome' : 'браузере' };
}
export function externalLink(link, platform) {
  const url = new URL(link);
  if (url.protocol !== 'https:') return '';
  // Rebuild strictly from the game path, code & mode. Never forward app
  // tokens or arbitrary intent parameters from the address bar.
  const invite = readInvite(url);
  let safe = inviteLink(url, invite.code, invite.meet);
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
