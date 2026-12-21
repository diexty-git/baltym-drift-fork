import { build, defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// This small inline entry must run even when a webview stalls fetching the
// game's stylesheet, Three.js or a stale cached version of the entry point.
function arrival() {
  return {
    name: 'baltym-invite',
    transformIndexHtml: {
      order: 'post',
      async handler(html) {
        const { output } = [
          await build({
            configFile: false,
            logLevel: 'error',
            publicDir: false,
            build: {
              lib: { entry: resolve('src/arrival.js'), formats: ['iife'], name: 'IceArrival' },
              minify: 'oxc',
              target: 'es2017',
              write: false,
            },
          }),
        ].flat()[0];
        const css = await readFile('src/arrival.css', 'utf8');
        const styles = html.match(/<link [^>]*rel="stylesheet"[^>]*>/g) || [];
        const urls = styles.map((tag) => tag.match(/href="([^"]+)"/)[1]);
        for (const tag of styles) html = html.replace(tag, '');
        // Do not start a second game behind Telegram while switching to
        // Safari or Chrome. Leave Vite's development client untouched.
        const entry = html.match(
          /<script [^>]*type="module"[^>]*src="([^"]*(?:assets\/index-[\w-]+|src\/main)\.js)"[^>]*><\/script>/
        );
        if (!entry) throw new Error('Missing game module for the invitation screen');
        html = html.replace(entry[0], '');
        return html
          .replace('<!--arrival-style-->', () => '<style>' + css + '</style>')
          .replace(
            '<!--arrival-script-->',
            () =>
              '<script>' +
              output[0].code +
              '\nwindow.baltymArrival.start(' +
              JSON.stringify(entry[1]) +
              ',' +
              JSON.stringify(urls) +
              ');</script>'
          );
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [arrival()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 840,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/](build|examples)[\\/]/ }],
        },
      },
    },
  },
});
