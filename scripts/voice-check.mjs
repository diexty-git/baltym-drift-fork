import assert from 'node:assert/strict';

export async function setupVoice(page) {
  await page.addInitScript(() => {
    window.testMics = [];
    const devices = navigator.mediaDevices;
    const get = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (constraints) => {
      if (constraints.video || !constraints.audio) throw new Error('Unexpected media request');
      const stream = await get(constraints);
      window.testMics.push(...stream.getTracks());
      return stream;
    };
  });
}
export async function checkVoice(pages) {
  const [host, guest] = pages;
  const active = (p, n) =>
    p.waitForFunction(
      (count) => {
        const players = [...document.querySelectorAll('audio[data-radio]')];
        return (
          players.length === count &&
          players.every(
            (a) =>
              a.srcObject?.getAudioTracks().length === 1 &&
              !a.paused &&
              a.currentTime > 0.12 &&
              a.readyState > 1
          )
        );
      },
      n,
      { timeout: 20000 }
    );
  const mic = (p) => p.locator('.radioBar button[data-action=mic]').first();
  const listening = (p) => p.locator('[data-action=listen]');
  assert.deepEqual(await Promise.all(pages.map((p) => p.evaluate(() => testMics.length))), [0, 0, 0, 0]);
  await mic(host).click();
  await Promise.all(pages.slice(1).map((p) => active(p, 1)));
  assert.deepEqual(await Promise.all(pages.map((p) => p.evaluate(() => testMics.length))), [1, 0, 0, 0]);
  console.log('One microphone shared, three listeners without mic access');
  await listening(guest).click();
  await guest.waitForFunction(() => document.querySelector('[data-radio]')?.paused);
  await listening(guest).click();
  await active(guest, 1);
  await Promise.all(pages.slice(1).map((p) => mic(p).click()));
  try {
    await Promise.all(pages.map((p) => active(p, 3)));
  } catch (err) {
    console.log(
      await Promise.all(
        pages.map((p) =>
          p.evaluate(() =>
            JSON.stringify({
              audio: [...document.querySelectorAll('audio[data-radio]')].map((a) => [
                a.paused,
                a.readyState,
                a.currentTime,
              ]),
              mic: testMics.map((t) => t.readyState),
              on: document.querySelectorAll('[data-voice-slot]:not([hidden])').length,
              visible: document.visibilityState,
            })
          )
        )
      )
    );
    throw err;
  }
  console.log('All four players receiving three separate live streams each');
  await mic(guest).click();
  await Promise.all(pages.filter((p) => p !== guest).map((p) => active(p, 2)));
  assert.equal(await guest.evaluate(() => testMics[0].readyState), 'ended');
  await active(guest, 3);
}
export async function drivingVoice(pages) {
  const [host, , , other] = pages;
  await host.keyboard.press('v');
  await host.waitForFunction(() => testMics[0].readyState === 'ended');
  await other.waitForFunction(() => document.querySelectorAll('audio[data-radio]').length === 1);
  console.log('Voice stays connected on track, hotkey releases mic');
}
export async function leftVoice(page) {
  await page.waitForFunction(
    () => testMics.every((t) => t.readyState === 'ended') && !document.querySelector('audio[data-radio]')
  );
  console.log('Leaving cuts microphone tracks and removes all remote audio');
}
