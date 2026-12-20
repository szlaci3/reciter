const { copyFileSync, mkdirSync, rmSync } = require('node:fs');
const { join } = require('node:path');

const output = join(__dirname, 'dist');
// Only the public frontend files belong in the static deployment.
rmSync(output, { recursive: true, force: true });
mkdirSync(output);
for (const name of ['index.html', 'favicon.svg', 'style.css', 'speech.js', 'remote-speech.js', 'app.js',
  'library.js', 'library-ui.js', 'learning.js', 'package-ui.js', 'dexie.js', 'dexie.LICENSE']) {
  copyFileSync(join(__dirname, name), join(output, name));
}
console.log('Static frontend ready in dist/');
