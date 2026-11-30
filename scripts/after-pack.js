const fs = require('fs');
const path = require('path');

const KEEP_LOCALES = new Set(['en-US.pak', 'ja.pak', 'zh-CN.pak', 'zh-TW.pak']);

/**
 * Remove unused Chromium locale files from the unpacked app directory.
 * @param {import('electron-builder').AfterPackContext} context
 */
exports.default = async function afterPack(context) {
  const localesDir = path.join(context.appOutDir, 'locales');
  if (!fs.existsSync(localesDir)) {
    return;
  }

  const files = fs.readdirSync(localesDir);
  let removedCount = 0;

  for (const file of files) {
    if (!KEEP_LOCALES.has(file)) {
      fs.unlinkSync(path.join(localesDir, file));
      removedCount += 1;
    }
  }

  console.log(
    `[afterPack] Removed ${removedCount} unused locale files (kept: ${Array.from(KEEP_LOCALES).join(', ')})`
  );
};
