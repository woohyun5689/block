const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname, 'dist');
const read = name => fs.readFileSync(path.join(source, name), 'utf8');
const destination = path.resolve(process.argv[2] || path.join(__dirname, '..', 'block-blaster.html'));
let html = read('index.html');
// Inline deferred scripts at the end of the embedded document, after its body
// exists. Inline scripts do not honor the defer attribute.
const privacy = read('privacy.html').replace(/<script src="(?:viewport|privacy)\.js" defer><\/script>/g, '')
  .replace('</body>', () => ['viewport.js', 'privacy.js'].map(name => `<script>\n${read(name)}\n</script>`).join('\n') + '</body>')
  .replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
html = html.replace('src="privacy.html"', () => `srcdoc="${privacy}"`);
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}\n</style>`);
html = html.replace(/\s*<script src="(?:i18n|challenges|easy-challenges|engine|ad-policy|ads|viewport|game)\.js" defer><\/script>/g, '');
for (const icon of ['favicon-32.png', 'app-icon-180.png', 'app-icon-512.png']) {
  const data = fs.readFileSync(path.join(source, 'assets', icon)).toString('base64');
  html = html.replace(`href="assets/${icon}"`, () => `href="data:image/png;base64,${data}"`);
}
// Embed each localized logo once in the language catalog. The same data URL
// feeds both logo locations, without external requests in the standalone file.
html = html.replaceAll('src="assets/neonfit-logo.png"', '');
let i18n = read('i18n.js');
const { languages } = require('./dist/i18n.js');
for (const { logo } of languages) {
  const data = fs.readFileSync(path.join(source, logo)).toString('base64');
  i18n = i18n.replaceAll(`'${logo}'`, () => `'data:image/png;base64,${data}'`);
}
html = html.replace('</body>', () => ['i18n.js', 'challenges.js', 'easy-challenges.js', 'engine.js', 'ad-policy.js', 'ads.js', 'viewport.js', 'game.js'].map(name => `<script>\n${name === 'i18n.js' ? i18n : read(name)}\n</script>`).join('\n') + '\n</body>');
fs.writeFileSync(destination, html, 'utf8');
console.log(`Standalone HTML: ${destination}`);
