import test from 'node:test';
import assert from 'node:assert/strict';
import {
  browserChoice,
  readInvite,
  pastedInvite,
  cleanCode,
  cleanAddress,
  externalLink,
  inviteLink,
} from '../src/invites.js';
import { CODE, roomCode } from '../src/netcode.js';

const base = 'https://example.test/baltym-drift/';
const open = (suffix) => new URL(base + suffix);

test('Share a private race or meet without a hash or the inviter’s other query parameters', () => {
  for (const meet of [false, true]) {
    for (let i = 0; i < 65; i++) {
      const code = roomCode();
      const link = inviteLink(open('?lite=1&refresh=2#meet'), code, meet);
      assert.equal(link, base + '?room=' + code + (meet ? '&meet=1' : ''));
      assert.deepEqual(readInvite(new URL(link + '#tgWebAppData=unused')), { code, meet });
      assert.deepEqual(pastedInvite('В комнату ' + code + '\n' + link), { code, meet });
      assert.equal(cleanAddress(new URL(link)), '/baltym-drift/');
    }
  }
});
test('Existing and escaped old invitation links still select the right room', () => {
  for (const query of ['#room=racer3&meet=1', '#room%3DRACER3%26meet%3D1', '?room=RACER3&meet=1']) {
    assert.deepEqual(readInvite(open(query)), { code: 'RACER3', meet: true });
    assert.equal(cleanAddress(open(query)), '/baltym-drift/');
  }
  assert.equal(cleanAddress(open('?lite=1&refresh=9#room=DRJFG4')), '/baltym-drift/?lite=1');
  assert.equal(readInvite(open('?room=bad#room=YKXUJL')).code, 'YKXUJL');
  assert.equal(readInvite(open('')).code, '');
});
test('Pasted and typed codes use the exact room alphabet, including visual Cyrillic matches', () => {
  assert.equal(cleanCode(' вАL-ТУм '), 'BALTYM');
  assert.equal(pastedInvite('rаСЕr3').code, 'RACER3');
  for (const bad of [
    null,
    undefined,
    '#room=',
    '<x>',
    'RACER1',
    '0FFO0O',
    'AAAAABZ',
    'I28ZTY',
    '<img onerror>',
  ]) {
    assert.equal(cleanCode(bad), '');
    assert.ok(!CODE.test(cleanCode(bad)));
  }
});
test('A handoff never forwards messenger payloads, unrelated query strings or untrusted commands', () => {
  const app = browserChoice('Android; wv Telegram', 5);
  const ios = browserChoice('iPhone; AppleWebKit/609 Mobile/17');
  const desktop = browserChoice('Linux Firefox');
  const link = base + '?room=RACER3&meet=1';
  const raw = link + '&other=unrelated#tgWebAppData=private';
  assert.equal(externalLink(raw, ios), 'x-safari-' + link);
  assert.equal(
    externalLink(raw, app),
    'intent://' +
      link.slice(8) +
      '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' +
      encodeURIComponent(link) +
      ';end'
  );
  assert.equal(externalLink(raw, desktop), '');
  assert.equal(externalLink('http://localhost/?room=RACER3', app), '');
  assert.equal(
    browserChoice('Mozilla/5.0 (iPhone; CPU iPhone OS 17) AppleWebKit Version/17 Mobile Safari').inside,
    false
  );
  assert.equal(ios.inside, true);
});
