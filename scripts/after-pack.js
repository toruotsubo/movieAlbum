const fs = require('fs');
const path = require('path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

const KEEP_LOCALES = new Set(['en-US.pak', 'ja.pak', 'zh-CN.pak', 'zh-TW.pak']);

function resolveElectronExecutablePath(context) {
  const { appOutDir, electronPlatformName, packager } = context;
  const productFilename = packager.appInfo.productFilename;

  if (electronPlatformName === 'win32') {
    return path.join(appOutDir, `${productFilename}.exe`);
  }
  if (electronPlatformName === 'darwin') {
    return path.join(appOutDir, `${productFilename}.app`);
  }
  return path.join(appOutDir, packager.executableName || productFilename);
}

/**
 * Remove unused Chromium locale files and harden Electron Fuses in the packaged binary.
 * @param {import('electron-builder').AfterPackContext} context
 */
exports.default = async function afterPack(context) {
  const localesDir = path.join(context.appOutDir, 'locales');
  if (fs.existsSync(localesDir)) {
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
  }

  const executablePath = resolveElectronExecutablePath(context);
  if (!fs.existsSync(executablePath)) {
    throw new Error(`[afterPack] Electron executable not found for fuse hardening: ${executablePath}`);
  }

  await flipFuses(executablePath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    // Keep disabled unless PE/Info.plist ASAR integrity headers are explicitly embedded
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  });

  console.log(`[afterPack] Applied Electron Fuses hardening to: ${executablePath}`);
};
