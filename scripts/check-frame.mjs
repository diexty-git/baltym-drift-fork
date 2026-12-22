import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
export async function checkFrame(p, label, file = '', { refresh = false } = {}) {
  // The Windows port of WebKit can omit resized WebGL canvases from
  // page.screenshot (microsoft/playwright#42885). Test the actual frame
  // during requestAnimationFrame on every platform, before buffer discard.
  const image = await p.evaluate(
    ({ keep, refresh }) =>
      new Promise((resolve) => {
        let attempts = 0;
        const inspect = () => {
          const src = document.getElementById('lake');
          const cv = document.createElement('canvas');
          cv.width = keep ? innerWidth : 128;
          cv.height = keep ? innerHeight : 64;
          const ctx = cv.getContext('2d');
          ctx.drawImage(src, 0, 0, cv.width, cv.height);
          const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
          let lo = 255,
            hi = 0,
            sum = 0;
          for (let i = 0; i < data.length; i += 16) {
            const l = (data[i] + data[i + 1] + data[i + 2]) / 3;
            lo = Math.min(lo, l);
            hi = Math.max(hi, l);
            sum += l;
          }
          const range = hi - lo,
            avg = (sum * 16) / data.length;
          if ((avg < 3 || range < 36) && ++attempts < 4) return requestAnimationFrame(inspect);
          resolve({ range, avg, raw: keep ? cv.toDataURL('image/jpeg', 0.93).split(',')[1] : null });
        };
        // Static dialogs pause rendering. The compositor still shows the last
        // frame but WebGL has discarded its buffer. Invalidate once before reading.
        if (refresh) window.dispatchEvent(new Event('resize'));
        requestAnimationFrame(inspect);
      }),
    { keep: !!file, refresh }
  );
  if (file) await writeFile(file, Buffer.from(image.raw, 'base64'));
  assert.ok(image.range > 36 && image.avg > 3 && image.avg < 249, 'blank frame ' + label + ' ' + image.avg);
}
