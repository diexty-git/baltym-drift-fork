// Export the studio shots for the lightweight, optional mobile gallery.
// Before/after captures are rendered with WebKit using identical cameras.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir = 'public/models';
await mkdir(dir, { recursive: true });
const names = ['show', 'back', 'close', 'open', 'engine', 'inside', 'parts', 'boot', 'chassis'];
for (const [i, id] of ['2105', '2106', '2104'].entries()) {
  for (const [index, out] of names.entries()) {
    const view = String.fromCharCode(65 + index);
    const image = sharp('qa/coachwork/' + id + '-' + view + '.png');
    const meta = await image.metadata();
    assert.deepEqual([meta.width, meta.height], [1920, 1080], id + ' view ' + view + ' requires --final');
    await image.jpeg({ quality: 91, chromaSubsampling: '4:4:4' }).toFile(dir + '/' + id + '-' + out + '.jpg');
  }
  if (!process.argv.includes('--game')) continue;
  const focus = ['drift', 'front', 'back'][i],
    detail = ['detail', 'nose', 'tail'][i];
  for (const [suffix, view] of [
    ['game', focus],
    ['face', detail],
  ]) {
    const img = sharp('qa/final-car/' + i + '-' + view + '.jpg');
    const { width, height } = await img.metadata();
    assert.deepEqual([width, height], [1600, 900]);
    await img
      .jpeg({ quality: 91, chromaSubsampling: '4:4:4' })
      .toFile(dir + '/' + id + '-' + suffix + '.jpg');
  }
}
console.log('Catalogue ready');
