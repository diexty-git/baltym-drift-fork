// Encode the workshop montage from the local Cycles sequence. No online
// reference footage, soundtracks, interpolation or public camera metadata.
import { execFileSync } from 'node:child_process';
import { copyFile, stat, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const root = 'qa/coachwork/workshop/';
const src = root + 'sequence/',
  master = root + 'studio.mp4',
  clean = root + 'assembly.mp4';
const run = (tool, args) => execFileSync(tool, args, { windowsHide: true, encoding: 'utf8' });
const ff = (...args) => run('ffmpeg', ['-hide_banner', '-v', 'error', '-nostdin', ...args]);
const check = (path) =>
  ff('-i', path, '-map', '0:v:0', '-c', 'copy', '-f', 'streamhash', '-hash', 'sha256', '-');
for (let i = 1; i <= 420; i++) {
  const path = src + i.toString().padStart(4, '0') + '.png';
  const meta = await sharp(path).metadata();
  assert.deepEqual([meta.width, meta.height, meta.hasAlpha], [1600, 900, false], path);
}
ff(
  '-y',
  '-xerror',
  '-framerate',
  '30',
  '-start_number',
  '1',
  '-threads',
  '4',
  '-i',
  src + '%04d.png',
  '-an',
  '-map',
  '0:v:0',
  '-map_metadata',
  '-1',
  '-map_chapters',
  '-1',
  '-frames:v',
  '420',
  '-vf',
  'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
  '-filter_threads',
  '2',
  '-c:v',
  'libx264',
  '-crf',
  '17',
  '-preset',
  'slow',
  '-threads:v',
  '6',
  '-maxrate',
  '9M',
  '-bufsize',
  '16M',
  '-profile:v',
  'high',
  '-level:v',
  '4.1',
  '-g',
  '30',
  '-refs',
  '3',
  '-colorspace',
  'bt709',
  '-color_primaries',
  'bt709',
  '-color_trc',
  'bt709',
  '-color_range',
  'tv',
  master
);
ff(
  '-y',
  '-i',
  master,
  '-map',
  '0:v:0',
  '-c:v',
  'copy',
  '-map_metadata',
  '-1',
  '-map_metadata:s',
  '-1',
  '-map_chapters',
  '-1',
  '-movflags',
  '+faststart',
  '-fflags',
  '+bitexact',
  '-metadata:s:v:0',
  'encoder=',
  clean
);
ff('-xerror', '-i', clean, '-f', 'null', '-');
assert.equal(check(clean), check(master));
const info = JSON.parse(
  run('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', '-show_format', clean])
);
assert.equal(info.streams.length, 1);
const v = info.streams[0];
assert.deepEqual(
  [v.codec_name, v.width, v.height, v.pix_fmt, v.r_frame_rate, v.color_space, +v.nb_frames],
  ['h264', 1600, 900, 'yuv420p', '30/1', 'bt709', 420]
);
for (const s of [v, info.format]) {
  assert.equal(+s.duration, 14);
  assert.equal(+s.start_time, 0);
  for (const key of Object.keys(s.tags || {}))
    assert.ok(
      !/encoder|vendor_name|device|creation_time|comment|copyright|title|location|author|artist|filename/i.test(
        key
      ),
      key
    );
}
const bytes = await readFile(clean);
assert.ok(bytes.indexOf('moov') > 0 && bytes.indexOf('moov') < bytes.indexOf('mdat'));
await copyFile(clean, 'public/models/assembly.mp4');
console.log('Verified 420 frames at 30 fps · 1600 × 900 · 14s ·', (await stat(clean)).size, 'bytes');
