import test from 'node:test';
import assert from 'node:assert/strict';
import {
  backupLink,
  browserChoice,
  readInvite,
  pastedInvite,
  cleanCode,
  cleanAddress,
  externalLink,
  inviteLink,
  inviteMode,
  whenVisible,
} from '../src/invites.js';
import { CODE, roomCode } from '../src/netcode.js';

const base = 'https://example.test/baltym-drift/';
const open = (suffix) => new URL(base + suffix);

test('backup uses the same room and venue and drops unrelated parameters on both addresses', () => {
  const a = 'https://ilyachet57-svg.github.io/baltym-drift/';
  const b = 'https://baltym-drift-results.ilyachet57.chatgpt.site/play/';
  for (const [main, mirror] of [
    [a, b],
    [b, a],
  ]) {
    assert.equal(
      backupLink(new URL(main + '?room=ABC234&meet=1&via=browser#other')),
      mirror + '?room=ABC234&meet=1'
    );
    assert.equal(backupLink(new URL(main + '?lite=1#room=QWERTY')), mirror + '?room=QWERTY');
    assert.equal(backupLink(new URL(main + '?v=123#rooms')), mirror + '#rooms');
    assert.equal(backupLink(new URL(main + '?unrelated=test#extra')), mirror);
  }
  assert.equal(backupLink(open('#rooms')), '');
});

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
  const link = base + '?room=RACER3&meet=1&via=browser';
  const raw = base + '?room=RACER3&meet=1&other=unrelated&play=1#tgWebAppData=private';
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
test('each Telegram invite gets at most one automatic handoff, even without storage', () => {
  for (const [embedded, browser] of [
    ['Android 14; wv Telegram-Android/12.2', 'Android 14; Chrome/123.0 Mobile Safari/537.3'],
    ['iPhone AppleWebKit/605.1 Mobile/15E148', 'iPhone AppleWebKit/605.1 Mobile/15E148 Safari/604.1'],
    ['Macintosh AppleWebKit/605.1 Telegram-iOS/11.0', 'Macintosh AppleWebKit/605.1 Safari/605.1'],
  ]) {
    const app = browserChoice(embedded, 5);
    const external = browserChoice(browser, 5);
    for (const incoming of ['?room=RACER3', '?room=RACER3&meet=1', '#room=RACER3&meet=1']) {
      const loc = open(incoming);
      const { code, meet } = readInvite(loc);
      assert.equal(inviteMode(loc, app), 'handoff');
      assert.equal(inviteMode(loc, external), 'join');
      const link = externalLink(loc.href, app);
      const target = new URL(
        app.ios ? link.slice('x-safari-'.length) : link.split('#')[0].replace('intent:', 'https:')
      );
      assert.deepEqual(readInvite(target), { code, meet });
      assert.equal(inviteMode(target, external), 'join');
      assert.equal(inviteMode(target, app), 'choice');
      assert.equal(cleanAddress(target), '/baltym-drift/');
      target.searchParams.set('play', '1');
      assert.equal(inviteMode(target, app), 'join');
      assert.equal(cleanAddress(target), '/baltym-drift/');
      assert.equal(inviteMode(loc, app, { standalone: true }), 'join');
      assert.equal(inviteMode(loc, app, { preview: true }), 'manual');
      assert.equal(inviteMode(loc, external, { framed: true }), 'manual');
    }
    assert.equal(inviteMode(open('?room=bad'), app), 'none');
    assert.equal(inviteMode(open('#meet'), app), 'none');
    assert.equal(inviteMode(open('?room=RACER3&lite=1'), app), 'join');
  }
});
test('a background preview does not join or hand off until active, or twice on return', () => {
  const doc = Object.assign(new EventTarget(), { hidden: true, prerendering: true });
  let starts = 0;
  const cancel = whenVisible(doc, () => starts++);
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(starts, 0);
  doc.prerendering = false;
  doc.dispatchEvent(new Event('prerenderingchange'));
  assert.equal(starts, 1);
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(starts, 1);
  cancel();
  doc.hidden = true;
  whenVisible(doc, () => starts++)();
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(starts, 1);
});
test('a Telegram view can have the same user agent as the target browser', () => {
  const loc = open('?room=RACER3');
  const ios = 'iPhone AppleWebKit/605.1.15 Version/18.0 Mobile/22A3354 Safari/604.1';
  const android = 'Linux; Android 13; K AppleWebKit/537.36 Chrome/134.0.0.0 Mobile Safari/537.36';
  const stub = {
    postMessage() {
      assert.fail('should not invoke native interfaces');
    },
  };
  const data = { performAction: stub, contentInterface: stub, blobInterface: stub };
  for (const [ua, env] of [
    [ios, { webkit: { messageHandlers: data } }],
    [android, { TelegramWebviewProxy: stub }],
  ]) {
    assert.equal(inviteMode(loc, browserChoice(ua, 5, env)), 'handoff');
    assert.equal(inviteMode(loc, browserChoice(ua, 5, {})), 'join');
    assert.equal(
      inviteMode(
        loc,
        browserChoice(ua, 5, {
          get webkit() {
            throw Error('denied');
          },
        })
      ),
      'join'
    );
  }
  assert.equal(browserChoice(ios, 5, { webkit: { messageHandlers: { performAction: stub } } }).inside, false);
});
