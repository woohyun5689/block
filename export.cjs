const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname, 'dist');
const read = name => fs.readFileSync(path.join(source, name), 'utf8');
const destination = path.resolve(process.argv[2] || path.join(__dirname, '..', 'block-blaster.html'));
let html = read('index.html');
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${read('style.css')}\n</style>`);
html = html.replace(/\s*<script src="(?:i18n|challenges|engine|game)\.js" defer><\/script>/g, '');
html = html.replace('href="icon.svg"', () => `href="data:image/svg+xml,${encodeURIComponent(read('icon.svg'))}"`);
// Embed each localized logo once in the language catalog. The same data URL
// feeds both logo locations, without external requests in the standalone file.
html = html.replaceAll('src="assets/neonfit-logo.png"', '');
let i18n = read('i18n.js');
const { languages } = require('./dist/i18n.js');
for (const { logo } of languages) {
  const data = fs.readFileSync(path.join(source, logo)).toString('base64');
  i18n = i18n.replaceAll(`'${logo}'`, () => `'data:image/png;base64,${data}'`);
}
html = html.replace('</body>', () => ['i18n.js', 'challenges.js', 'engine.js', 'game.js'].map(name => `<script>\n${name === 'i18n.js' ? i18n : read(name)}\n</script>`).join('\n') + '\n</body>');
fs.writeFileSync(destination, html, 'utf8');
console.log(`Standalone HTML: ${destination}`);
