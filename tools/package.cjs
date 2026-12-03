// Сборка Windows-версии: node tools/package.cjs <версия>
const { packager } = require('@electron/packager');
packager({
  dir: '.', name: 'ABYSSAL', platform: 'win32', arch: 'x64', out: 'release', overwrite: true,
  appVersion: process.argv[2] || '1.0.0', icon: 'electron/icon.ico',
  asar: { unpackDir: '**/node_modules/steamworks.js/dist' },
  ignore: [/^\/(src|public|tools|release|site|steam|\.git|index\.html|vite\.config\.js|\.env\.fish|VOICE_.*|LISTEN_.*)/, /^\/node_modules\/(?!steamworks\.js)/, /steamworks\.js\/dist\/(linux64|osx)/]
}).then((p) => console.log('ok', p));
