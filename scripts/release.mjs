import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

const output = 'dist';
const mark = await readFile('public/mark.svg');
for (const size of [180, 192, 512]) {
  const logo = await sharp(mark, { density: 480 })
    .resize(Math.round(0.84 * size))
    .png()
    .toBuffer();
  await sharp({ create: { width: size, height: size, channels: 3, background: '#101823' } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(join(output, 'icon-' + size + '.png'));
}

const packages = [
  'three',
  'peerjs',
  'eventemitter3',
  'peerjs-js-binarypack',
  '@msgpack/msgpack',
  'sdp',
  'webrtc-adapter',
  '@fontsource-variable/golos-text',
  '@fontsource-variable/oswald',
  '@fontsource/russo-one',
];
let notices = [
  'Балтым Дрифт · Сторонние материалы',
  'Winter Lake 01 — Sergej Majboroda, Poly Haven, CC0. Кадрированная панорама неба.',
  'https://polyhaven.com/a/winter_lake_01',
  'Snow 02 — Poly Haven, CC0. Карты нормалей и высоты.',
  'https://polyhaven.com/a/snow_02',
].join('\n');
for (const pkg of packages) {
  const dir = join('node_modules', pkg);
  const license = (await readdir(dir)).find((name) => /^license(\.md|\.txt)?$/i.test(name));
  if (!license) throw new Error('Missing license for ' + pkg);
  const { version } = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  notices += '\n\n' + pkg + ' ' + version + '\n\n' + (await readFile(join(dir, license), 'utf8')).trim();
}
await writeFile(join(output, 'credits.txt'), notices + '\n');
await writeFile(join(output, '.nojekyll'), '');
const template = await readFile('scripts/worker.js', 'utf8');
const assets = (await readdir(output, { recursive: true, withFileTypes: true }))
  .filter(
    (entry) =>
      entry.isFile() &&
      // The optional before/after gallery loads only on request, like the MP4s.
      entry.name !== 'compare.html' &&
      !entry.parentPath.replaceAll('\\', '/').endsWith('/models') &&
      /\.(css|js|woff2?|webp|png|webmanifest|svg|html|bin)$/.test(entry.name) &&
      entry.name !== 'sw.js'
  )
  .map((entry) =>
    join(entry.parentPath, entry.name)
      .replaceAll('\\', '/')
      .slice(output.length + 1)
  )
  .sort();
// The browser remembers failed dynamic imports by URL. Publish the exact
// hashed scene URL for a single retry without bundling a second copy of it.
const scenes = assets.filter((name) => /^assets\/world-[\w-]+\.js$/.test(name));
if (scenes.length !== 1) throw new Error('Missing scene chunk');
const workshop = assets.filter((name) => /^assets\/service-[\w-]+\.js$/.test(name));
if (workshop.length !== 1) throw new Error('Missing workshop chunk');
const index = join(output, 'index.html');
const html = await readFile(index, 'utf8');
if (!html.includes('<head>')) throw new Error('Missing document head');
await writeFile(
  index,
  html
    .replace(/\s*<meta name="baltym-(?:scene|workshop)"[^>]*>/g, '')
    .replace(
      '<head>',
      '<head>\n    <meta name="baltym-scene" content="' +
        scenes[0] +
        '" />\n    <meta name="baltym-workshop" content="' +
        workshop[0] +
        '" />'
    )
);
const hash = createHash('sha256').update(template);
const sizes = [];
let bytes = 0,
  kitBytes = 0,
  panelBytes = 0;
for (const name of assets) {
  const file = await readFile(join(output, name));
  hash.update(name).update(file);
  sizes.push(file.length);
  if (/^assets\/coachwork-[\w-]+\.bin$/.test(name)) panelBytes = file.length;
  if (/^assets\/service-bay-[\w-]+\.bin$/.test(name)) kitBytes = file.length;
  else bytes += file.length;
}
const id = hash.digest('hex').slice(0, 14);
if (!kitBytes || !panelBytes) throw new Error('Missing workshop library');
const worker = template
  .replace("'KIT_BYTES'", String(kitBytes))
  .replace("'PANEL_BYTES'", String(panelBytes))
  .replace("'BUILD_ID'", JSON.stringify(id))
  .replace("['FILE_SIZES']", JSON.stringify(sizes))
  .replace("['ASSETS']", JSON.stringify(assets));
await writeFile(join(output, 'sw.js'), worker);
console.log(
  'Baltym offline build ' +
    id +
    ' · ' +
    assets.length +
    ' files · ' +
    (bytes / 1048576).toFixed(2) +
    ' MiB · workshop on demand ' +
    kitBytes +
    ' bytes'
);
