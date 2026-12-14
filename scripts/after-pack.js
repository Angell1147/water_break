// electron-builder afterPack hook (macOS only).
//
// 1. Remove Chromium UI locales from Electron Framework (~32 MB). The app has no
//    Chromium-provided UI text, and Chromium falls back to en-US when a locale is missing.
//    (`electronLanguages` in package.json only prunes the empty folders in Contents/Resources.)
// 2. Ad-hoc sign the whole bundle. Without a Developer ID, electron-builder skips signing,
//    which leaves Electron's original signature invalid after the app is renamed. macOS then
//    reports a downloaded copy as "damaged" instead of offering "Open Anyway".
//    If a real identity is configured later, electron-builder re-signs after this hook.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const KEEP_LOCALES = new Set(['en.lproj']);

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const appPath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const frameworkResources = path.join(
    appPath, 'Contents', 'Frameworks', 'Electron Framework.framework', 'Versions', 'A', 'Resources'
  );

  let removed = 0;
  for (const entry of fs.readdirSync(frameworkResources)) {
    if (entry.endsWith('.lproj') && !KEEP_LOCALES.has(entry)) {
      fs.rmSync(path.join(frameworkResources, entry), { recursive: true, force: true });
      removed++;
    }
  }
  console.log(`  • afterPack: removed ${removed} unused Electron locales`);

  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
  console.log('  • afterPack: ad-hoc signed the app bundle');
};
