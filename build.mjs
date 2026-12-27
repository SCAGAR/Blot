import { build } from 'esbuild';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const dev = process.argv.includes('--dev');
// the backup zipper runs in a worker; its code travels inside the app as a string (see src/zipwork.js)
const zw = await build({
  entryPoints: ['src/zipwork.js'], bundle: true, minify: !dev, format: 'iife', write: false,
  target: 'chrome110', legalComments: 'none', logLevel: 'warning',
});
const r = await build({
  entryPoints: ['src/main.jsx'], bundle: true, minify: !dev, format: 'iife', write: false,
  jsx: 'automatic', jsxImportSource: 'preact', target: 'chrome110', legalComments: 'none', logLevel: 'warning',
  define: { __ZIP_WORKER__: JSON.stringify(zw.outputFiles[0].text) },
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const b64 = p => fs.readFileSync(p).toString('base64');
const fdir = 'node_modules/@fontsource-variable';
const face = (family, file, style, weight) => `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${b64(file)}) format('woff2')}`;
const fonts = [
  face('Literata', `${fdir}/literata/files/literata-latin-wght-normal.woff2`, 'normal', '200 900'),
  face('Literata', `${fdir}/literata/files/literata-latin-wght-italic.woff2`, 'italic', '200 900'),
  face('Hanken Grotesk', `${fdir}/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2`, 'normal', '100 900'),
].join('\n');
const css = fonts + '\n' + fs.readFileSync('src/styles.css', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
const id = crypto.createHash('sha1').update(html).digest('hex').slice(0, 10);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
fs.writeFileSync('dist/sw.js', fs.readFileSync('public/sw.js', 'utf8').replace('__BUILD__', id));
for (const f of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png']) if (fs.existsSync('public/' + f)) fs.copyFileSync('public/' + f, 'dist/' + f);
console.log(`built ${id}: index.html ${(html.length / 1024).toFixed(0)} KB (js ${(js.length / 1024).toFixed(0)} KB)`);
