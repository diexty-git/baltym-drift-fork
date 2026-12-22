// Run manually after setting "origin" to the project's GitHub repository.
// Use a separate temporary Git index. Nothing is checked out into the source tree.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const git = (args, options = {}) => execFileSync('git', args, { encoding: 'utf8', ...options }).trim();
const root = git(['rev-parse', '--show-toplevel']);
const dist = join(root, 'dist');
const dir = mkdtempSync(join(tmpdir(), 'baltym-pages-'));
try {
  const database = git(['rev-parse', '--absolute-git-dir']);
  const stage = (args) =>
    git(['--git-dir=' + database, '--work-tree=' + dist, ...args], {
      cwd: dist,
      env: { ...process.env, GIT_INDEX_FILE: join(dir, 'index') },
    });
  const page = readFileSync(resolve(dist, 'index.html'), 'utf8');
  if (!page.includes('Балтым Дрифт') || page.includes('/src/main.js'))
    throw new Error('Missing production build');
  const ref = 'refs/heads/gh-pages';
  const parent = git(['ls-remote', 'origin', ref]).split(/\s/)[0];
  if (parent) git(['fetch', '--no-tags', 'origin', ref]);
  stage(['read-tree', '--empty']);
  stage(['add', '-f', '--all', '--', '.']);
  // Old HTML and the just-activated worker can coexist while Pages
  // changes over. Retain exactly one previous set of content-hashed
  // dependencies, without adding them to new clients' offline downloads.
  if (parent && git(['ls-tree', '--name-only', parent, '--', 'sw.js']) === 'sw.js') {
    const worker = git(['show', parent + ':sw.js']);
    const match = worker.match(/const files = (\[[^\n]*\]);/);
    const same = worker === readFileSync(join(dist, 'sw.js'), 'utf8').trim();
    const assets = same
      ? git(['ls-tree', '-r', '--name-only', parent, '--', 'assets/']).split('\n')
      : match
        ? JSON.parse(match[1])
        : [];
    const current = new Set(stage(['ls-files']).split('\n'));
    const missing = assets.filter(
      (path) => /^assets\/[\w.-]+-[\w-]{8}\.(?:js|css|bin|woff2?)$/.test(path) && !current.has(path)
    );
    for (const path of missing) {
      const blob = git(['rev-parse', parent + ':' + path]);
      stage(['update-index', '--add', '--cacheinfo', '100644,' + blob + ',' + path]);
    }
    if (missing.length) console.log('Retained ' + missing.length + ' previous assets for open tabs');
  }
  const paths = stage(['ls-files']).split('\n');
  if (
    !paths.includes('sw.js') ||
    !paths.includes('.nojekyll') ||
    paths.some(
      (p) =>
        p !== 'salon.mp4' &&
        p !== 'meet.mp4' &&
        p !== 'drift60.mp4' &&
        p !== 'models/index.html' &&
        p !== 'models/shot.jpg' &&
        p !== 'models/teaser.mp4' &&
        p !== 'models/physics.mp4' &&
        p !== 'models/assembly.mp4' &&
        !/^models\/210[456]-(?:show|back|close|parts|engine|inside|boot|chassis|open|game|before|face|old)\.jpg$/.test(
          p
        ) &&
        !/^assets\/(?:coachwork|service-bay)-[\w-]+\.bin$/.test(p) &&
        !/^compare\/(?:lake|pair|cabin|dawn|beams|body|cars)-(?:before|after)\.jpg$/.test(p) &&
        !/^(?:assets\/[\w.-]+\.(?:woff2?|css|js)|[\w.-]+\.(?:js|html|svg|png|webp|txt|webmanifest)|\.nojekyll)$/.test(
          p
        )
    )
  )
    throw new Error('Unexpected release contents');
  const tree = stage(['write-tree']);
  const source = git(['rev-parse', '--short', 'HEAD']);
  if (parent && git(['rev-parse', parent + '^{tree}']) === tree) {
    console.log('gh-pages already up to date');
  } else {
    const commit = git([
      'commit-tree',
      tree,
      ...(parent ? ['-p', parent] : []),
      '-m',
      'Publish Baltym Drift ' + source,
    ]);
    git(['push', 'origin', commit + ':' + ref], { stdio: ['inherit', 'pipe', 'inherit'] });
    console.log('Published ' + paths.length + ' files to gh-pages');
  }
} finally {
  // The only directory removed is the private empty index directory just created above.
  if (
    join(tmpdir(), dir.slice(tmpdir().length + 1)) === dir &&
    dir.startsWith(join(tmpdir(), 'baltym-pages-'))
  ) {
    rmSync(dir, { recursive: true, force: true });
  }
}
