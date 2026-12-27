'use strict';
// Bundles index.html + js/*.js into one self-contained HTML file.
//   node build-single.js              -> pickleball-v<N>.html (standalone page)
//   node build-single.js --fragment X -> same page without the html/head/body
//                                        wrapper, for hosts that supply their own
const fs = require('fs');
const path = require('path');

// Bump this and the game names its own build. It is the one place the version
// lives: the file name and the line under the title screen both read it.
const VERSION = 61;

const dir = __dirname;
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');

const stamped = html.replace('<!--VERSION-->', `v${VERSION}`);

// Images live next to the page while developing and travel inside it in the
// single-file build, so the game still opens straight from a downloaded file.
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };
const withImages = stamped.replace(/src="(img\/[^"]+)"/g, (_, file) => {
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error(`não sei embutir ${file}`);
  const b64 = fs.readFileSync(path.join(dir, file)).toString('base64');
  return `src="data:${mime};base64,${b64}"`;
});

// The same for pictures the stylesheet names, url(img/...): the key art
// behind the menus travels inside the page like the rest.
const withCss = withImages.replace(/url\((img\/[^)"']+)\)/g, (_, file) => {
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error(`não sei embutir ${file}`);
  const b64 = fs.readFileSync(path.join(dir, file)).toString('base64');
  return `url(data:${mime};base64,${b64})`;
});

const inlined = withCss.replace(/<script src="js\/([^"]+)"><\/script>/g, (_, file) => {
  const code = fs.readFileSync(path.join(dir, 'js', file), 'utf8');
  if (code.includes('</script')) throw new Error(`${file} contains a closing script tag`);
  return `<script>\n${code}\n</script>`;
});

const remaining = inlined.match(/<script src=/);
if (remaining) throw new Error('an external script survived the inlining step');

const fragIdx = process.argv.indexOf('--fragment');
if (fragIdx >= 0) {
  const out = process.argv[fragIdx + 1];
  if (!out) throw new Error('--fragment needs an output path');
  // keep <title> and <style>, drop the document wrapper
  const head = inlined.slice(inlined.indexOf('<title>'), inlined.indexOf('</head>'));
  const body = inlined.slice(inlined.indexOf('<body>') + 6, inlined.lastIndexOf('</body>'));
  fs.writeFileSync(out, head.trim() + '\n' + body.trim() + '\n');
  console.log('fragmento escrito em', out);
} else {
  const out = path.join(dir, `pickleball-v${VERSION}.html`);
  fs.writeFileSync(out, inlined);
  console.log('arquivo único escrito em', out, (inlined.length / 1024).toFixed(0) + ' KB');
  // The iPhone app carries the same page: it is the one resource of the
  // Swift package next door, so the app is always the build that was tested.
  const app = path.join(dir, '..', 'PickleballForever.swiftpm', 'Sources', 'Resources', 'index.html');
  if (fs.existsSync(path.dirname(app))) {
    fs.writeFileSync(app, inlined);
    console.log('cópia para o app iPhone em', path.relative(path.join(dir, '..'), app));
  }
}
