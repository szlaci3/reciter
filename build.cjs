const { mkdirSync, copyFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');

const output = join(__dirname, 'dist');
rmSync(output, { recursive: true, force: true });
mkdirSync(output);
for (const name of ['index.html', 'favicon.svg', 'style.css', 'speech.js', 'speech-engine.js', 'app.js',
  'library.js', 'library-ui.js', 'learning.js', 'package-ui.js', 'dexie.js', 'dexie.LICENSE']) {
  copyFileSync(join(__dirname, name), join(output, name));
}
console.log('Static frontend ready in dist/');
