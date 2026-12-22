// Build the short from the local, full-resolution Blender sequence.
// The public copy is written only after a full decode and stream checks.
import { execFileSync } from 'node:child_process';
import { readFile, copyFile, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const base = 'qa/coachwork/';
const { frames, fps } = JSON.parse(await readFile(base + 'slide.json', 'utf8'));
const prefix = base + 'film/';
const track = base + 'engine.wav';
const source = base + 'Baltym-66-master.mp4';
const clean = base + 'Baltym-66-clean.mp4';
const run = (tool, args) => execFileSync(tool, args, { windowsHide: true, encoding: 'utf8' });
const ff = (...a) => run('ffmpeg', ['-hide_banner', '-v', 'error', '-nostdin', ...a]);
const probe = (path) =>
  JSON.parse(run('ffprobe', ['-v', 'error', '-of', 'json', '-show_streams', '-show_format', path]));
const hash = (path) =>
  ff('-i', path, '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-f', 'streamhash', '-hash', 'sha256', '-');
const sec = frames / fps;
assert.equal(frames, 150);
assert.equal(fps, 30);
const sound = probe(track).streams[0];
assert.equal(sound.channels, 2);
assert.equal(+sound.duration, sec);
assert.equal(+sound.sample_rate, 48000);
for (let i = 1; i <= frames; i++) {
  const frame = prefix + i.toString().padStart(4, '0') + '.png';
  const m = await sharp(frame).metadata();
  assert.equal(m.width, 1920, frame);
  assert.equal(m.height, 1080, frame);
  assert.ok(!m.hasAlpha, frame);
}
ff(
  '-y',
  '-xerror',
  '-framerate',
  String(fps),
  '-start_number',
  '1',
  '-threads',
  '3',
  '-i',
  prefix + '%04d.png',
  '-i',
  track,
  '-map',
  '0:v:0',
  '-map',
  '1:a:0',
  '-map_metadata',
  '-1',
  '-map_chapters',
  '-1',
  '-vf',
  'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
  '-filter_threads',
  '2',
  '-t',
  String(sec),
  '-c:v',
  'libx264',
  '-crf',
  '16',
  '-preset',
  'slow',
  '-threads:v',
  '4',
  '-maxrate',
  '14M',
  '-bufsize',
  '22M',
  '-profile:v',
  'high',
  '-level:v',
  '4.1',
  '-g',
  String(fps),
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
  '-c:a',
  'aac',
  '-ar',
  '48000',
  '-b:a',
  '192k',
  '-ac',
  '2',
  source
);
ff(
  '-y',
  '-i',
  source,
  '-map',
  '0:v:0',
  '-map',
  '0:a:0',
  '-map_metadata',
  '-1',
  '-map_metadata:s',
  '-1',
  '-map_chapters',
  '-1',
  '-c',
  'copy',
  '-movflags',
  '+faststart',
  '-fflags',
  '+bitexact',
  '-metadata:s:v:0',
  'encoder=',
  '-metadata:s:a:0',
  'encoder=',
  clean
);
ff('-xerror', '-i', clean, '-f', 'null', '-');
assert.equal(hash(clean), hash(source));
const meta = probe(clean);
assert.equal(meta.streams.length, 2);
const [v, a] = meta.streams;
assert.equal(v.codec_name, 'h264');
assert.equal(v.width, 1920);
assert.equal(v.height, 1080);
assert.equal(+v.nb_frames, frames);
assert.equal(v.r_frame_rate, '30/1');
assert.equal(v.pix_fmt, 'yuv420p');
assert.equal(v.color_space, 'bt709');
assert.equal(a.codec_name, 'aac');
assert.equal(a.channels, 2);
assert.equal(+a.sample_rate, 48000);
for (const s of [v, a, meta.format]) {
  assert.equal(+s.duration, sec);
  assert.equal(+s.start_time, 0);
  for (const key of Object.keys(s.tags || {}))
    assert.ok(
      ['major_brand', 'minor_version', 'compatible_brands', 'handler_name', 'language', 'vendor_id'].includes(
        key
      ),
      key
    );
}
const bytes = await readFile(clean);
assert.ok(bytes.indexOf('moov') > 0 && bytes.indexOf('moov') < bytes.indexOf('mdat'));
const dst = 'public/models/physics.mp4';
await copyFile(clean, dst);
console.log(
  'Verified',
  dst,
  (await stat(dst)).size,
  'bytes, 1080p,',
  frames,
  'frames, stereo',
  a.sample_rate,
  'Hz'
);
