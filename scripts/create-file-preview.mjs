import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = process.cwd();
const dist = join(root, 'dist');
const html = await readFile(join(dist, 'index.html'), 'utf8');
const jsPath = html.match(/src="([^"]+\.js)"/)?.[1];
const cssPath = html.match(/href="([^"]+\.css)"/)?.[1];

if (!jsPath || !cssPath) throw new Error('Could not find the built JS and CSS assets.');

const js = await readFile(join(dist, jsPath.replace(/^\//, '')), 'utf8');
const css = await readFile(join(dist, cssPath.replace(/^\//, '')), 'utf8');

function makePage(brandPath) {
  const inlineJs = js
    .replaceAll('/brand/', brandPath)
    .replace(/<\/script/gi, '\\x3C/script')
    .replace(/^\s*\/\/# sourceMappingURL=.*$/gm, '');

  return html
    .replace(/\s*<script type="module" crossorigin src="[^"]+"><\/script>/, '')
    .replace(/\s*<link rel="stylesheet" crossorigin href="[^"]+">/, '')
    .replace('</head>', () => `<style>${css}</style>\n  </head>`)
    .replace('</body>', () => `<script type="module">${inlineJs}</script>\n  </body>`);
}

await writeFile(resolve(root, 'preview.html'), makePage('./public/brand/'));
await writeFile(join(dist, 'preview.html'), makePage('./brand/'));
