import path from 'path';
import fs from 'fs';
import { app } from 'electron';

/**
 * Returns the path to the bundled FFmpeg executable.
 * Handles both development mode and packaged Electron app (extraResources / app.asar.unpacked).
 */
export function getFFmpegPath(): string | null {
  try {
    // 1. Packaged app: check extraResources first (resources/ffmpeg/ffmpeg.exe)
    if (app?.isPackaged && process.resourcesPath) {
      const extraResourcePath = path.join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe');
      if (fs.existsSync(extraResourcePath)) {
        return extraResourcePath;
      }

      const unpackedFallbackPath = path.join(
        process.resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        'ffmpeg-static',
        'ffmpeg.exe'
      );
      if (fs.existsSync(unpackedFallbackPath)) {
        return unpackedFallbackPath;
      }

      // In packaged mode, do not fall back to arbitrary PATH binaries
      console.error('Bundled FFmpeg binary was not found in packaged resources.');
      return null;
    }

    // 2. Development mode: resolve via ffmpeg-static
    let binaryPath: string | null = null;

    try {
      // Dynamic require so if module is missing in packaged builds, it won't crash execution
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const ffmpegStatic = require('ffmpeg-static');
      binaryPath = typeof ffmpegStatic === 'string' ? ffmpegStatic : (ffmpegStatic as any)?.default;
    } catch {
      // ffmpeg-static require failed
    }

    if (binaryPath && fs.existsSync(binaryPath)) {
      return binaryPath;
    }
  } catch (err) {
    console.warn('Failed to resolve ffmpeg-static path:', err);
  }

  return null;
}
