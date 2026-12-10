import { app, BrowserWindow, ipcMain, shell, protocol, Menu, net, nativeTheme, session, IpcMainInvokeEvent } from 'electron';
import path from 'path';
import fs from 'fs';
import url from 'url';
import { Readable } from 'stream';
import { execFile } from 'child_process';
import {
  initDatabase,
  getAppSettings,
  saveAppSettings,
  getAllMovies,
  getMovieById,
  getMovieByFilePath,
  isRegisteredMoviePath,
  addMovie,
  updateMovie,
  deleteMovie,
  updateMovieRating,
  getKeyItemGroups,
  updateKeyItemRating,
  updateKeyItemDetails,
  resetAllData,
  getDatabaseState,
  switchDatabase,
  createDatabase,
  duplicateDatabase,
  deleteDatabase,
  cleanOrphanThumbnails,
} from './db';
import { extractVideoMetadata } from './metadataParser';
import { getFFmpegPath } from './ffmpegPath';
import {
  ALLOWED_THUMBNAIL_EXTENSIONS,
  assertValidIpcSender,
  buildCspHeader,
  getAllowedAppOrigin,
  isAllowedAppUrl,
  isPathInsideDir,
  isUncOrDevicePath,
  normalizeComparablePath,
  toFFmpegFileInput,
  validateAndDecodeSummaryImage,
  validateExistingVideoFilePath,
  validateExternalUrl,
  validateVideoFilePathSyntax,
} from './security';

// Register scheme privileges before app is ready (without bypassCSP)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';

// Tracks video paths dropped by the user via Electron webUtils.getPathForFile during this session
const sessionAllowedVideoPaths = new Set<string>();

function getThumbnailsDir(): string {
  return path.join(app.getPath('userData'), 'thumbnails');
}

function isAuthorizedVideoPath(filePath: string): boolean {
  const norm = normalizeComparablePath(filePath);
  return sessionAllowedVideoPaths.has(norm) || isRegisteredMoviePath(filePath);
}

function handleSecureIpc<TArgs extends unknown[], TResult>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: TArgs) => Promise<TResult> | TResult
) {
  ipcMain.handle(channel, async (event, ...args) => {
    assertValidIpcSender(event, isDev);
    return handler(event, ...(args as TArgs));
  });
}

let mainWindow: BrowserWindow | null = null;

const THEME_WINDOW_COLORS = {
  dark: {
    backgroundColor: '#0b0f19',
    overlayColor: '#090d16',
    symbolColor: '#94a3b8',
  },
  light: {
    backgroundColor: '#f8fafc',
    overlayColor: '#f1f5f9',
    symbolColor: '#475569',
  },
} as const;

function resolveIsDarkTheme(themeSetting?: 'dark' | 'light' | 'auto' | null): boolean {
  if (themeSetting === 'light') return false;
  if (themeSetting === 'auto') return nativeTheme.shouldUseDarkColors;
  return true;
}

function applyWindowTheme(themeSetting?: 'dark' | 'light' | 'auto' | null) {
  const effectiveSetting = themeSetting || 'dark';
  nativeTheme.themeSource = effectiveSetting === 'auto' ? 'system' : effectiveSetting;

  const isDark = resolveIsDarkTheme(effectiveSetting);
  const colors = isDark ? THEME_WINDOW_COLORS.dark : THEME_WINDOW_COLORS.light;

  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.setBackgroundColor(colors.backgroundColor);
    } catch {}
    if (typeof mainWindow.setTitleBarOverlay === 'function') {
      try {
        mainWindow.setTitleBarOverlay({
          color: colors.overlayColor,
          symbolColor: colors.symbolColor,
          height: 36,
        });
      } catch {}
    }
  }
}

function createWindow() {
  const iconPath = path.join(__dirname, '../build/icon.png');
  const winIcon = fs.existsSync(iconPath) ? iconPath : undefined;

  const initialSettings = getAppSettings();
  const initialTheme = initialSettings?.theme || 'dark';
  nativeTheme.themeSource = initialTheme === 'auto' ? 'system' : initialTheme;
  const initialColors = resolveIsDarkTheme(initialTheme)
    ? THEME_WINDOW_COLORS.dark
    : THEME_WINDOW_COLORS.light;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    title: 'movieAlbum',
    icon: winIcon,
    backgroundColor: initialColors.backgroundColor,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: initialColors.overlayColor,
      symbolColor: initialColors.symbolColor,
      height: 36,
    },
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      sandbox: true,
    },
  });

  mainWindow.setMenu(null);

  // Restrict navigation and deny all popups/new windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (!isAllowedAppUrl(navigationUrl, isDev)) {
      console.warn('Blocked unauthorized navigation:', navigationUrl);
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('will-redirect', (event, redirectUrl) => {
    if (!isAllowedAppUrl(redirectUrl, isDev)) {
      console.warn('Blocked unauthorized redirect:', redirectUrl);
      event.preventDefault();
    }
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadURL('app://localhost/');
  }
}

// Enforce Content-Security-Policy on app responses (covers dev server and any sub-requests)
function registerCspHeaders() {
  const cspHeader = buildCspHeader(isDev);
  const urlPatterns = isDev
    ? ['http://localhost:3000/*', 'app://localhost/*']
    : ['app://localhost/*'];

  session.defaultSession.webRequest.onHeadersReceived(
    { urls: urlPatterns },
    (details, callback) => {
      const responseHeaders = { ...(details.responseHeaders || {}) };
      responseHeaders['Content-Security-Policy'] = [cspHeader];
      responseHeaders['X-Content-Type-Options'] = ['nosniff'];
      callback({ responseHeaders });
    }
  );
}

// Serve Next.js exported static files via app:// protocol (with path traversal protection)
function registerAppProtocol() {
  const outDir = path.resolve(__dirname, '../out');
  const cspHeader = buildCspHeader(isDev);

  protocol.handle('app', async (request) => {
    try {
      const reqUrl = new URL(request.url);
      if (reqUrl.hostname !== 'localhost') {
        return new Response('Forbidden', { status: 403 });
      }

      const decodedPathname = decodeURIComponent(reqUrl.pathname);
      if (decodedPathname.includes('\0')) {
        return new Response('Forbidden', { status: 403 });
      }

      const trimmedRel = decodedPathname.replace(/^[/\\]+/, '');
      const relativePath = trimmedRel === '' ? 'index.html' : trimmedRel;

      let filePath = path.resolve(outDir, relativePath);
      if (!isPathInsideDir(filePath, outDir)) {
        return new Response('Forbidden', { status: 403 });
      }

      if (!fs.existsSync(filePath)) {
        if (fs.existsSync(filePath + '.html')) {
          filePath = filePath + '.html';
        } else if (fs.existsSync(path.join(filePath, 'index.html'))) {
          filePath = path.join(filePath, 'index.html');
        } else {
          filePath = path.join(outDir, 'index.html');
        }
      } else if (fs.statSync(filePath).isDirectory()) {
        const indexPath = path.join(filePath, 'index.html');
        if (fs.existsSync(indexPath)) {
          filePath = indexPath;
        }
      }

      // Re-verify resolved path remains strictly inside outDir
      if (!isPathInsideDir(filePath, outDir) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        return new Response('Not Found', { status: 404 });
      }

      const upstream = await net.fetch(url.pathToFileURL(filePath).toString());
      const headers = new Headers(upstream.headers);
      headers.set('X-Content-Type-Options', 'nosniff');
      if (path.extname(filePath).toLowerCase() === '.html') {
        headers.set('Content-Security-Policy', cspHeader);
      }

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      });
    } catch (error) {
      console.error('Failed to handle app protocol:', error);
      return new Response('Not Found', { status: 404 });
    }
  });
}

const MIME_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.ogg': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

// Setup custom protocol for authorized local media files (thumbnails & registered/dropped videos only)
function registerMediaProtocol() {
  const allowedOrigin = getAllowedAppOrigin(isDev);

  protocol.handle('media', (request) => {
    try {
      // 1. Remove media:// or media://local/ prefix
      const rawUrl = request.url.replace(/^media:\/\/(local\/)?/, '');

      // 2. Strip query parameters (e.g. ?v=1785825095548) and hash
      const cleanUrl = rawUrl.split('?')[0].split('#')[0];

      // 3. Decode URI components
      let decodedPath = decodeURIComponent(cleanUrl);

      // 4. Handle Windows drive letter paths e.g. /F:/path/to/file or F:/path/to/file -> F:/path/to/file
      if (process.platform === 'win32') {
        if (/^\/[a-zA-Z]:/.test(decodedPath)) {
          decodedPath = decodedPath.slice(1);
        }
      }

      if (!decodedPath || decodedPath.includes('\0') || isUncOrDevicePath(decodedPath) || !path.isAbsolute(decodedPath)) {
        return new Response('Forbidden', { status: 403 });
      }

      const normalizedPath = path.resolve(decodedPath);
      const ext = path.extname(normalizedPath).toLowerCase();
      const thumbDir = getThumbnailsDir();

      const isAllowedThumbnail =
        ALLOWED_THUMBNAIL_EXTENSIONS.has(ext) && isPathInsideDir(normalizedPath, thumbDir);
      const isAllowedVideo =
        validateExistingVideoFilePath(normalizedPath) !== null &&
        isAuthorizedVideoPath(normalizedPath);

      if (!isAllowedThumbnail && !isAllowedVideo) {
        return new Response('Forbidden', { status: 403 });
      }

      if (!fs.existsSync(normalizedPath)) {
        return new Response('Media Not Found', { status: 404 });
      }

      const stats = fs.statSync(normalizedPath);
      if (!stats.isFile()) {
        return new Response('Forbidden', { status: 403 });
      }

      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const rangeHeader = request.headers.get('range');
      const baseHeaders: Record<string, string> = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
        Vary: 'Origin',
      };

      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: baseHeaders,
        });
      }

      // Non-range request (e.g. images or full file download)
      if (!rangeHeader) {
        const stream = fs.createReadStream(normalizedPath);
        return new Response(Readable.toWeb(stream) as any, {
          status: 200,
          headers: {
            ...baseHeaders,
            'Content-Length': stats.size.toString(),
          },
        });
      }

      // Handle Range request e.g. "bytes=0-" or "bytes=100-200"
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (!match) {
        return new Response('Invalid Range', { status: 416 });
      }

      const start = parseInt(match[1], 10);
      const end = match[2] ? parseInt(match[2], 10) : stats.size - 1;

      if (start >= stats.size || end >= stats.size || start > end) {
        return new Response('Requested Range Not Satisfiable', {
          status: 416,
          headers: {
            'Content-Range': `bytes */${stats.size}`,
          },
        });
      }

      const chunkSize = end - start + 1;
      const fileStream = fs.createReadStream(normalizedPath, { start, end });

      return new Response(Readable.toWeb(fileStream) as any, {
        status: 206,
        headers: {
          ...baseHeaders,
          'Content-Length': chunkSize.toString(),
          'Content-Range': `bytes ${start}-${end}/${stats.size}`,
        },
      });
    } catch (error) {
      console.error('Failed to handle media file protocol:', error);
      return new Response('Internal Server Error', { status: 500 });
    }
  });
}

/**
 * Generate 720x405 summary thumbnail from video file using FFmpeg
 */
export async function generateThumbnailWithFFmpeg(
  filePath: string,
  targetTimeInput?: number | null
): Promise<{ imagePath: string; duration: number | null; targetTime: number } | null> {
  const validPath = validateExistingVideoFilePath(filePath);
  const ffmpegBin = getFFmpegPath();
  if (!validPath || !ffmpegBin) {
    return null;
  }

  const ffmpegInput = toFFmpegFileInput(validPath);
  const meta = await extractVideoMetadata(validPath);
  const duration = meta?.duration || null;

  let targetTime = targetTimeInput;
  if (targetTime === undefined || targetTime === null || isNaN(targetTime)) {
    targetTime = duration && duration > 0 ? duration * 0.5 : 0;
  }

  return new Promise(async (resolve) => {
    const thumbDir = getThumbnailsDir();
    if (!fs.existsSync(thumbDir)) {
      fs.mkdirSync(thumbDir, { recursive: true });
    }

    const filename = `thumb_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.png`;
    const fullPath = path.join(thumbDir, filename);

    const execFFmpeg = (args: string[]): Promise<boolean> => {
      return new Promise((res) => {
        execFile(ffmpegBin, args, { timeout: 15000 }, (err) => {
          if (!err && fs.existsSync(fullPath)) {
            res(true);
          } else {
            res(false);
          }
        });
      });
    };

    // Primary attempt: fast seek before input + accurate seek after input
    const ffmpegArgs: string[] = ['-y', '-protocol_whitelist', 'file'];
    if (targetTime <= 3) {
      ffmpegArgs.push('-ss', Math.max(0, targetTime).toFixed(3), '-i', ffmpegInput);
    } else {
      const fastSeek = (targetTime - 3).toFixed(3);
      ffmpegArgs.push('-ss', fastSeek, '-i', ffmpegInput, '-ss', '3.000');
    }

    ffmpegArgs.push(
      '-vframes', '1',
      '-vf', 'scale=720:405:force_original_aspect_ratio=decrease,pad=720:405:(ow-iw)/2:(oh-ih)/2',
      fullPath
    );

    const success = await execFFmpeg(ffmpegArgs);
    if (success) {
      resolve({ imagePath: fullPath, duration, targetTime });
      return;
    }

    // Fallback 1: Direct seek before input with targetTime
    const fallbackDirectArgs: string[] = [
      '-y',
      '-protocol_whitelist', 'file',
      '-ss', Math.max(0, targetTime).toFixed(3),
      '-i', ffmpegInput,
      '-vframes', '1',
      '-vf', 'scale=720:405:force_original_aspect_ratio=decrease,pad=720:405:(ow-iw)/2:(oh-ih)/2',
      fullPath
    ];
    if (await execFFmpeg(fallbackDirectArgs)) {
      resolve({ imagePath: fullPath, duration, targetTime });
      return;
    }

    // Fallback 2: Near end-of-file seek (step back 0.5s or 1.0s to avoid EOF demuxer error)
    if (targetTime > 0.5) {
      const fallbackEarlier = Math.max(0, targetTime - 0.8);
      const fallbackEarlierArgs: string[] = [
        '-y',
        '-protocol_whitelist', 'file',
        '-ss', fallbackEarlier.toFixed(3),
        '-i', ffmpegInput,
        '-vframes', '1',
        '-vf', 'scale=720:405:force_original_aspect_ratio=decrease,pad=720:405:(ow-iw)/2:(oh-ih)/2',
        fullPath
      ];
      if (await execFFmpeg(fallbackEarlierArgs)) {
        resolve({ imagePath: fullPath, duration, targetTime: fallbackEarlier });
        return;
      }
    }

    console.error('FFmpeg thumbnail generation failed after fallbacks for:', validPath, 'at targetTime:', targetTime);
    resolve(null);
  });
}

const TIMELINE_RATIOS = [0.08, 0.20, 0.32, 0.46, 0.58, 0.70, 0.82, 0.94];

/**
 * Generate 8-point timeline composite screenshot (720px width) from video file using FFmpeg.
 * Landscape / Square (width >= height): 180px width per cell, 4 columns x 2 rows.
 * Portrait (width < height): 90px width per cell, 8 columns x 1 row.
 */
export async function generateTimelineThumbnailWithFFmpeg(
  filePath: string,
  durationInput?: number | null,
  widthInput?: number | null,
  heightInput?: number | null
): Promise<{
  imagePath: string;
  duration: number | null;
  width: number | null;
  height: number | null;
} | null> {
  const validPath = validateExistingVideoFilePath(filePath);
  const ffmpegBin = getFFmpegPath();
  if (!validPath || !ffmpegBin) {
    return null;
  }

  const ffmpegInput = toFFmpegFileInput(validPath);

  let duration = durationInput && durationInput > 0 ? durationInput : null;
  let width = widthInput && widthInput > 0 ? widthInput : null;
  let height = heightInput && heightInput > 0 ? heightInput : null;

  if (!duration || !width || !height) {
    const meta = await extractVideoMetadata(validPath);
    if (meta) {
      if (!duration && meta.duration && meta.duration > 0) duration = meta.duration;
      if (!width && meta.width && meta.width > 0) width = meta.width;
      if (!height && meta.height && meta.height > 0) height = meta.height;
    }
  }

  const isPortrait = Boolean(width && height && height > width);

  const thumbDir = getThumbnailsDir();
  if (!fs.existsSync(thumbDir)) {
    fs.mkdirSync(thumbDir, { recursive: true });
  }

  const filename = `timeline_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.png`;
  const fullPath = path.join(thumbDir, filename);

  const buildFilterComplex = (portrait: boolean): string => {
    const cellWidth = portrait ? 90 : 180;
    const scales = TIMELINE_RATIOS.map(
      (_, i) => `[${i}:v]scale=${cellWidth}:-1,setsar=1[v${i}]`
    ).join(';');

    if (portrait) {
      return `${scales};[v0][v1][v2][v3][v4][v5][v6][v7]hstack=inputs=8[out]`;
    }
    return `${scales};[v0][v1][v2][v3]hstack=inputs=4[r0];[v4][v5][v6][v7]hstack=inputs=4[r1];[r0][r1]vstack=inputs=2[out]`;
  };

  const filterComplex = buildFilterComplex(isPortrait);

  const runFFmpegTimeline = (timestamps: number[]): Promise<boolean> => {
    return new Promise((res) => {
      const args: string[] = ['-y'];
      for (const t of timestamps) {
        args.push('-protocol_whitelist', 'file', '-ss', Math.max(0, t).toFixed(3), '-i', ffmpegInput);
      }
      args.push(
        '-filter_complex',
        filterComplex,
        '-map',
        '[out]',
        '-frames:v',
        '1',
        fullPath
      );

      execFile(ffmpegBin, args, { timeout: 30000 }, (err) => {
        if (!err && fs.existsSync(fullPath)) {
          res(true);
        } else {
          res(false);
        }
      });
    });
  };

  const validDur = duration && duration > 0 ? duration : 0;

  // Primary attempt: exact 8%, 20%, 32%, 46%, 58%, 70%, 82%, 94%
  const primaryTimes = TIMELINE_RATIOS.map((r) => (validDur > 0 ? validDur * r : 0));
  if (await runFFmpegTimeline(primaryTimes)) {
    return { imagePath: fullPath, duration, width, height };
  }

  // Fallback 1: step back slightly from container end to avoid EOF demuxer issues on last frames
  if (validDur > 0.5) {
    const safeDur = Math.max(0.1, validDur - 0.8);
    const fallbackTimes = TIMELINE_RATIOS.map((r) => Math.max(0, safeDur * r * 0.9));
    if (await runFFmpegTimeline(fallbackTimes)) {
      return { imagePath: fullPath, duration, width, height };
    }
  }

  // Fallback 2: all at 0s for very short / single-frame videos
  if (validDur > 0) {
    const zeroTimes = TIMELINE_RATIOS.map(() => 0);
    if (await runFFmpegTimeline(zeroTimes)) {
      return { imagePath: fullPath, duration, width, height };
    }
  }

  console.error('FFmpeg timeline thumbnail generation failed for:', filePath);
  return null;
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  registerCspHeaders();
  registerAppProtocol();
  registerMediaProtocol();
  initDatabase();
  createWindow();

  nativeTheme.on('updated', () => {
    const currentSettings = getAppSettings();
    if (currentSettings?.theme === 'auto') {
      applyWindowTheme('auto');
    }
  });

  // Run orphan thumbnail cleanup in background shortly after startup
  setTimeout(() => {
    cleanOrphanThumbnails().catch((err) => {
      console.error('Failed to clean orphan thumbnails:', err);
    });
  }, 3000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Register video file path obtained via Electron's trusted webUtils.getPathForFile
ipcMain.on('app:registerDroppedFile', (event, filePath: string) => {
  try {
    assertValidIpcSender(event, isDev);
    const validPath = validateExistingVideoFilePath(filePath);
    if (validPath) {
      sessionAllowedVideoPaths.add(normalizeComparablePath(validPath));
      event.returnValue = true;
      return;
    }
  } catch (err) {
    console.warn('Rejected dropped file registration:', err);
  }
  event.returnValue = false;
});

// IPC Handlers (all verified against allowed renderer origin)
handleSecureIpc('settings:get', async () => getAppSettings());
handleSecureIpc('settings:save', async (_, input: any) => {
  const saved = saveAppSettings(input);
  applyWindowTheme(saved.theme);
  return saved;
});

handleSecureIpc('databases:getState', async () => getDatabaseState());
handleSecureIpc('databases:switch', async (_, id: string) => {
  const res = switchDatabase(id);
  applyWindowTheme(res.settings.theme);
  return res;
});
handleSecureIpc('databases:create', async (_, name?: string) => {
  const res = createDatabase(name);
  applyWindowTheme(res.settings.theme);
  return res;
});
handleSecureIpc('databases:duplicate', async (_, name?: string) => {
  const res = duplicateDatabase(name);
  applyWindowTheme(res.settings.theme);
  return res;
});
handleSecureIpc('databases:delete', async (_, id: string) => {
  const res = deleteDatabase(id);
  applyWindowTheme(res.settings.theme);
  return res;
});

handleSecureIpc('movies:getAll', async () => getAllMovies());
handleSecureIpc('movies:getById', async (_, id: number) => getMovieById(id));
handleSecureIpc('movies:getByPath', async (_, filePath: string) => getMovieByFilePath(filePath));
handleSecureIpc('movies:add', async (_, movie: any) => {
  if (!movie || typeof movie !== 'object') {
    throw new Error('INVALID_MOVIE_INPUT');
  }
  const validPath = validateVideoFilePathSyntax(movie.file_path);
  if (!validPath || !isAuthorizedVideoPath(validPath)) {
    throw new Error('UNAUTHORIZED_MOVIE_PATH');
  }

  const movieCopy = { ...movie, file_path: validPath };
  if (!movieCopy.timeline_image_path && validPath) {
    try {
      const timelineRes = await generateTimelineThumbnailWithFFmpeg(
        validPath,
        movieCopy.duration,
        movieCopy.width,
        movieCopy.height
      );
      if (timelineRes?.imagePath) {
        movieCopy.timeline_image_path = timelineRes.imagePath;
        if (!movieCopy.duration && timelineRes.duration) movieCopy.duration = timelineRes.duration;
        if (!movieCopy.width && timelineRes.width) movieCopy.width = timelineRes.width;
        if (!movieCopy.height && timelineRes.height) movieCopy.height = timelineRes.height;
      }
    } catch (err) {
      console.error('Failed to auto-generate timeline image on movies:add:', err);
    }
  }
  return addMovie(movieCopy);
});
handleSecureIpc('movies:update', async (_, movie: any) => {
  if (!movie || typeof movie !== 'object') {
    throw new Error('INVALID_MOVIE_INPUT');
  }
  if (movie.file_path !== undefined) {
    const validPath = validateVideoFilePathSyntax(movie.file_path);
    if (!validPath || !isAuthorizedVideoPath(validPath)) {
      throw new Error('UNAUTHORIZED_MOVIE_PATH');
    }
  }
  return updateMovie(movie);
});
handleSecureIpc('movies:delete', async (_, id: number) => deleteMovie(id));
handleSecureIpc('movies:updateRating', async (_, payload: { id: number; rating: number }) =>
  updateMovieRating(payload?.id, payload?.rating)
);

// Extract movie metadata IPC
handleSecureIpc('movies:extractMetadata', async (_, filePath: string) => {
  const validPath = validateExistingVideoFilePath(filePath);
  if (!validPath || !isAuthorizedVideoPath(validPath)) {
    return null;
  }
  return extractVideoMetadata(validPath);
});

handleSecureIpc('keyItems:getAll', async (_, field?: string) => getKeyItemGroups(field));
handleSecureIpc('keyItems:updateRating', async (_, payload: { key_signature: string; rating: number }) =>
  updateKeyItemRating(payload?.key_signature, payload?.rating)
);
handleSecureIpc('keyItems:updateDetails', async (_, input: any) =>
  updateKeyItemDetails(input)
);

handleSecureIpc('app:resetData', async () => {
  const reset = resetAllData();
  applyWindowTheme(reset.theme);
  return reset;
});

// Open OS default movie player (restricted to authorized local video files only)
handleSecureIpc('app:openMoviePlayer', async (_, filePath: string) => {
  try {
    const validSyntaxPath = validateVideoFilePathSyntax(filePath);
    if (!validSyntaxPath || !isAuthorizedVideoPath(validSyntaxPath)) {
      return { success: false, code: 'LAUNCH_FAILED', error: 'INVALID_VIDEO_PATH' };
    }
    if (!fs.existsSync(validSyntaxPath)) {
      return { success: false, code: 'FILE_NOT_FOUND' };
    }
    const stat = fs.statSync(validSyntaxPath);
    if (!stat.isFile()) {
      return { success: false, code: 'LAUNCH_FAILED', error: 'NOT_A_FILE' };
    }
    const errorMsg = await shell.openPath(validSyntaxPath);
    if (errorMsg) {
      return { success: false, code: 'LAUNCH_FAILED', error: errorMsg };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, code: 'LAUNCH_FAILED', error: err?.message };
  }
});

// Check file existence (restricted to authorized video paths and thumbnails directory)
handleSecureIpc('app:checkFileExists', async (_, filePath: string) => {
  try {
    if (typeof filePath !== 'string' || !filePath || filePath.includes('\0') || isUncOrDevicePath(filePath) || !path.isAbsolute(filePath)) {
      return false;
    }
    const resolved = path.resolve(filePath);
    const thumbDir = getThumbnailsDir();
    const isAllowedThumb =
      ALLOWED_THUMBNAIL_EXTENSIONS.has(path.extname(resolved).toLowerCase()) &&
      isPathInsideDir(resolved, thumbDir);
    const isAllowedVideo =
      validateVideoFilePathSyntax(resolved) !== null && isAuthorizedVideoPath(resolved);

    if (!isAllowedThumb && !isAllowedVideo) {
      return false;
    }
    return fs.existsSync(resolved) && fs.statSync(resolved).isFile();
  } catch {
    return false;
  }
});

// Save Summary Image (720x405 screenshot) with size & image signature validation
handleSecureIpc('app:saveSummaryImage', async (_, base64Data: string) => {
  try {
    const { buffer, ext } = validateAndDecodeSummaryImage(base64Data);
    const thumbDir = getThumbnailsDir();
    if (!fs.existsSync(thumbDir)) {
      fs.mkdirSync(thumbDir, { recursive: true });
    }

    const filename = `thumb_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
    const fullPath = path.resolve(thumbDir, filename);
    if (!isPathInsideDir(fullPath, thumbDir)) {
      throw new Error('INVALID_THUMBNAIL_PATH');
    }

    fs.writeFileSync(fullPath, buffer);
    return fullPath;
  } catch (err: any) {
    console.error('Failed to save summary image:', err);
    throw new Error('SAVE_SUMMARY_FAILED');
  }
});

// Generate thumbnail via FFmpeg IPC handler
handleSecureIpc(
  'app:generateThumbnail',
  async (_, payload: { filePath: string; targetTime?: number | null }) => {
    const validPath = validateExistingVideoFilePath(payload?.filePath);
    if (!validPath || !isAuthorizedVideoPath(validPath)) {
      return null;
    }
    return generateThumbnailWithFFmpeg(validPath, payload?.targetTime);
  }
);

// Generate 8-point timeline composite thumbnail via FFmpeg IPC handler
handleSecureIpc(
  'app:generateTimelineThumbnail',
  async (
    _,
    payload: {
      filePath: string;
      duration?: number | null;
      width?: number | null;
      height?: number | null;
    }
  ) => {
    const validPath = validateExistingVideoFilePath(payload?.filePath);
    if (!validPath || !isAuthorizedVideoPath(validPath)) {
      return null;
    }
    return generateTimelineThumbnailWithFFmpeg(
      validPath,
      payload?.duration,
      payload?.width,
      payload?.height
    );
  }
);

// Clean orphan thumbnails IPC handler
handleSecureIpc('app:cleanThumbnails', async () => {
  return cleanOrphanThumbnails();
});

// Open external URL in default browser (strict https: + allowlisted hosts only)
handleSecureIpc('app:openExternal', async (_, targetUrl: string) => {
  try {
    const safeUrl = validateExternalUrl(targetUrl);
    if (safeUrl) {
      await shell.openExternal(safeUrl);
      return true;
    }
    return false;
  } catch (err) {
    console.error('Failed to open external URL:', err);
    return false;
  }
});

// Read FFmpeg license text
handleSecureIpc('app:getFFmpegLicense', async () => {
  try {
    const candidatePaths = [
      path.join(process.resourcesPath, '../LICENSE-FFMPEG.txt'),
      path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', 'ffmpeg.exe.LICENSE'),
      path.join(__dirname, '../licenses/LICENSE-FFMPEG.txt'),
      path.join(__dirname, '../node_modules/ffmpeg-static/ffmpeg.exe.LICENSE'),
      path.join(process.cwd(), 'licenses/LICENSE-FFMPEG.txt'),
      path.join(process.cwd(), 'node_modules/ffmpeg-static/ffmpeg.exe.LICENSE'),
    ];

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p, 'utf-8');
      }
    }
    return 'GNU General Public License v3.0\n\nPlease refer to https://www.gnu.org/licenses/gpl-3.0.html for full license details.';
  } catch (err) {
    console.error('Failed to read FFmpeg license:', err);
    return 'GNU General Public License v3.0\n\nPlease refer to https://www.gnu.org/licenses/gpl-3.0.html';
  }
});

// Read Third-Party licenses text
handleSecureIpc('app:getThirdPartyLicenses', async () => {
  try {
    const candidatePaths = [
      path.join(process.resourcesPath, '../THIRD_PARTY_LICENSES.txt'),
      path.join(__dirname, '../licenses/THIRD_PARTY_LICENSES.txt'),
      path.join(process.cwd(), 'licenses/THIRD_PARTY_LICENSES.txt'),
    ];

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p, 'utf-8');
      }
    }
    return 'Third-Party Licenses file not found.';
  } catch (err) {
    console.error('Failed to read Third-Party licenses:', err);
    return 'Failed to load Third-Party licenses.';
  }
});


