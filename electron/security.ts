import path from 'path';
import fs from 'fs';
import { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import {
  CreateMovieInput,
  GroupingFieldId,
  SaveSettingsInput,
  UpdateMovieInput,
} from '../src/lib/types';

export const ALLOWED_VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.m4v',
  '.mkv',
  '.avi',
  '.wmv',
  '.mov',
  '.flv',
  '.webm',
  '.mpg',
  '.mpeg',
  '.m2v',
  '.3gp',
  '.3g2',
  '.ts',
  '.mts',
  '.m2ts',
  '.vob',
  '.ogv',
  '.ogg',
  '.rm',
  '.rmvb',
  '.asf',
  '.divx',
  '.f4v',
]);

export const ALLOWED_THUMBNAIL_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
]);

const ALLOWED_FIELD_IDS = new Set([
  'title',
  'rating',
  'genre',
  'cast',
  'release_year',
  'release_date',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
]);

const ALLOWED_AUTOCOMPLETE_FIELDS = new Set([
  'genre',
  'cast',
  'release_year',
  'release_date',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
]);

const ALLOWED_GROUPING_FIELDS = new Set<GroupingFieldId>([
  'title',
  'genre',
  'cast',
  'release',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
]);

const ALLOWED_LANGUAGES = new Set(['auto', 'ja', 'en', 'zh-CN', 'zh-TW']);
const ALLOWED_THEMES = new Set(['dark', 'light', 'auto']);
const ALLOWED_EXTERNAL_HOSTS = new Set([
  'ffmpeg.org',
  'www.ffmpeg.org',
  'www.gyan.dev',
  'gyan.dev',
  'www.gnu.org',
]);

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const MAX_SUMMARY_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB decoded
const MAX_SUMMARY_BASE64_CHARS = 15 * 1024 * 1024; // ~11MB decoded upper bound

export function isUnsafeObjectKey(key: unknown): boolean {
  return typeof key !== 'string' || key.length === 0 || UNSAFE_OBJECT_KEYS.has(key);
}

/**
 * Detect Windows UNC paths (\\server\share, //server/share) and device paths (\\.\..., \\?\...).
 */
export function isUncOrDevicePath(filePath: string): boolean {
  return /^(\\\\|\/\/)/.test(filePath);
}

export function normalizeComparablePath(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function startsWithDir(target: string, base: string): boolean {
  const normalizedBase = process.platform === 'win32' ? base.toLowerCase() : base;
  const normalizedTarget = process.platform === 'win32' ? target.toLowerCase() : target;
  const baseWithSep = normalizedBase.endsWith(path.sep)
    ? normalizedBase
    : normalizedBase + path.sep;
  return normalizedTarget.startsWith(baseWithSep);
}

/**
 * Verify targetPath resides strictly within baseDir (defense against path traversal & symlinks).
 */
export function isPathInsideDir(targetPath: string, baseDir: string): boolean {
  if (!targetPath || !baseDir || targetPath.includes('\0') || baseDir.includes('\0')) {
    return false;
  }

  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);

  if (!startsWithDir(resolvedTarget, resolvedBase)) {
    return false;
  }

  // If both exist on disk, also verify canonical paths to block symlink/junction escapes
  try {
    if (fs.existsSync(resolvedBase) && fs.existsSync(resolvedTarget)) {
      const realBase = fs.realpathSync(resolvedBase);
      const realTarget = fs.realpathSync(resolvedTarget);
      if (!startsWithDir(realTarget, realBase)) {
        return false;
      }
    }
  } catch {
    // Fall back to lexical containment check if realpath fails (e.g. virtual ASAR paths)
  }

  return true;
}

/**
 * Validate that a file path is an absolute, non-UNC local path with an allowed video extension
 * pointing to an existing regular file. Returns the normalized absolute path or null.
 */
export function validateExistingVideoFilePath(filePath: unknown): string | null {
  const normalized = validateVideoFilePathSyntax(filePath);
  if (!normalized) return null;

  try {
    const stat = fs.statSync(normalized);
    if (!stat.isFile()) return null;
    return normalized;
  } catch {
    return null;
  }
}

/**
 * Validate video file path syntax (without requiring the file to currently exist on disk).
 */
export function validateVideoFilePathSyntax(filePath: unknown): string | null {
  if (typeof filePath !== 'string') return null;
  const trimmed = filePath.trim();
  if (!trimmed || trimmed.includes('\0')) return null;
  if (isUncOrDevicePath(trimmed)) return null;
  if (!path.isAbsolute(trimmed)) return null;

  const resolved = path.resolve(trimmed);
  if (isUncOrDevicePath(resolved)) return null;

  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) return null;

  return resolved;
}

/**
 * Format a validated local path for FFmpeg's -i argument (paired with -protocol_whitelist file).
 */
export function toFFmpegFileInput(resolvedPath: string): string {
  return `file:${resolvedPath}`;
}

export function getAllowedAppOrigin(isDev: boolean): string {
  return isDev ? 'http://localhost:3000' : 'app://localhost';
}

export function isAllowedAppUrl(targetUrl: string | undefined | null, isDev: boolean): boolean {
  if (!targetUrl) return false;
  try {
    const parsed = new URL(targetUrl);
    if (isDev) {
      return parsed.origin === 'http://localhost:3000';
    }
    // Node.js URL.origin returns 'null' for custom schemes, so check protocol/hostname/port explicitly
    return parsed.protocol === 'app:' && parsed.hostname === 'localhost' && parsed.port === '';
  } catch {
    return false;
  }
}

export function assertValidIpcSender(
  event: IpcMainInvokeEvent | IpcMainEvent,
  isDev: boolean
): void {
  const senderUrl = event.senderFrame?.url;
  if (!isAllowedAppUrl(senderUrl, isDev)) {
    throw new Error(`Unauthorized IPC sender origin: ${senderUrl || 'unknown'}`);
  }
}

/**
 * Build Content-Security-Policy header for the renderer window.
 */
export function buildCspHeader(isDev: boolean): string {
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'";

  const connectSrc = isDev
    ? "connect-src 'self' media: ws://localhost:3000 http://localhost:3000"
    : "connect-src 'self' media:";

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' media: data: blob:",
    "media-src 'self' media: blob:",
    connectSrc,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ');
}

/**
 * Validate an external URL for shell.openExternal (strict https: + allowlisted hosts only).
 */
export function validateExternalUrl(targetUrl: unknown): string | null {
  if (typeof targetUrl !== 'string') return null;
  const trimmed = targetUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validate a database JSON filename from databases.json manifest.
 */
export function validateDatabaseFilename(filename: unknown, dbDir: string): string | null {
  if (typeof filename !== 'string') return null;
  const trimmed = filename.trim();
  if (!/^[a-zA-Z0-9_-]+\.json$/.test(trimmed)) return null;
  if (trimmed === 'databases.json') return null;

  const fullPath = path.resolve(dbDir, trimmed);
  if (!isPathInsideDir(fullPath, dbDir)) return null;
  return fullPath;
}

function sanitizeNullableString(val: unknown, maxLength = 10000): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val !== 'string') return null;
  return val.length > maxLength ? val.slice(0, maxLength) : val;
}

function sanitizeNullableNumber(
  val: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER
): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

export function sanitizeRating(val: unknown, fallback = 3): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(5, Math.max(1, Math.round(val)));
}

function sanitizeThumbnailPath(val: unknown, thumbDir: string): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val !== 'string' || val.includes('\0')) return null;

  const resolved = path.resolve(val);
  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_THUMBNAIL_EXTENSIONS.has(ext)) return null;
  if (!isPathInsideDir(resolved, thumbDir)) return null;
  return resolved;
}

export function sanitizeSettingsInput(input: unknown): SaveSettingsInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }

  const raw = input as Record<string, unknown>;
  const clean: SaveSettingsInput = {};

  if (typeof raw.is_initialized === 'boolean') {
    clean.is_initialized = raw.is_initialized;
  }
  if (raw.genre_label !== undefined) {
    clean.genre_label = sanitizeNullableString(raw.genre_label, 100);
  }
  if (raw.cast_label !== undefined) {
    clean.cast_label = sanitizeNullableString(raw.cast_label, 100);
  }
  if (raw.custom_field_1_name !== undefined) {
    clean.custom_field_1_name = sanitizeNullableString(raw.custom_field_1_name, 100);
  }
  if (raw.custom_field_2_name !== undefined) {
    clean.custom_field_2_name = sanitizeNullableString(raw.custom_field_2_name, 100);
  }
  if (raw.custom_field_3_name !== undefined) {
    clean.custom_field_3_name = sanitizeNullableString(raw.custom_field_3_name, 100);
  }
  if (typeof raw.custom_field_1_display_in_list === 'boolean') {
    clean.custom_field_1_display_in_list = raw.custom_field_1_display_in_list;
  }
  if (typeof raw.custom_field_2_display_in_list === 'boolean') {
    clean.custom_field_2_display_in_list = raw.custom_field_2_display_in_list;
  }
  if (typeof raw.custom_field_3_display_in_list === 'boolean') {
    clean.custom_field_3_display_in_list = raw.custom_field_3_display_in_list;
  }
  if (Array.isArray(raw.key_fields)) {
    const filtered = raw.key_fields.filter(
      (f): f is string => typeof f === 'string' && ALLOWED_FIELD_IDS.has(f)
    );
    if (filtered.length > 0) {
      clean.key_fields = Array.from(new Set(filtered));
    }
  }
  if (Array.isArray(raw.field_order)) {
    const filtered = raw.field_order.filter(
      (f): f is string => typeof f === 'string' && ALLOWED_FIELD_IDS.has(f)
    );
    if (filtered.length > 0) {
      clean.field_order = Array.from(new Set(filtered));
    }
  }
  if (Array.isArray(raw.autocomplete_fields)) {
    clean.autocomplete_fields = Array.from(
      new Set(
        raw.autocomplete_fields.filter(
          (f): f is string => typeof f === 'string' && ALLOWED_AUTOCOMPLETE_FIELDS.has(f)
        )
      )
    );
  }
  if (Array.isArray(raw.grouping_fields)) {
    const filtered = raw.grouping_fields.filter(
      (f): f is GroupingFieldId =>
        typeof f === 'string' && ALLOWED_GROUPING_FIELDS.has(f as GroupingFieldId)
    );
    if (filtered.length > 0) {
      clean.grouping_fields = Array.from(new Set(filtered));
    }
  }
  if (raw.language === null) {
    clean.language = null;
  } else if (typeof raw.language === 'string' && ALLOWED_LANGUAGES.has(raw.language)) {
    clean.language = raw.language as SaveSettingsInput['language'];
  }
  if (raw.theme === null) {
    clean.theme = null;
  } else if (typeof raw.theme === 'string' && ALLOWED_THEMES.has(raw.theme)) {
    clean.theme = raw.theme as SaveSettingsInput['theme'];
  }
  if (typeof raw.hover_preview_enabled === 'boolean') {
    clean.hover_preview_enabled = raw.hover_preview_enabled;
  }
  if (typeof raw.database_name === 'string') {
    clean.database_name = raw.database_name.slice(0, 100);
  }

  return clean;
}

export function sanitizeCreateMovieInput(
  input: unknown,
  thumbDir: string
): CreateMovieInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('INVALID_MOVIE_INPUT');
  }

  const raw = input as Record<string, unknown>;
  const validPath = validateVideoFilePathSyntax(raw.file_path);
  if (!validPath) {
    throw new Error('INVALID_MOVIE_FILE_PATH');
  }

  const fileName =
    typeof raw.file_name === 'string' && raw.file_name.trim()
      ? raw.file_name.trim().slice(0, 512)
      : path.basename(validPath);

  const clean: CreateMovieInput = {
    file_path: validPath,
    file_name: fileName,
  };

  applyOptionalMovieFields(raw, clean, thumbDir);
  return clean;
}

export function sanitizeUpdateMovieInput(
  input: unknown,
  thumbDir: string
): UpdateMovieInput {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('INVALID_MOVIE_INPUT');
  }

  const raw = input as Record<string, unknown>;
  if (typeof raw.id !== 'number' || !Number.isInteger(raw.id) || raw.id <= 0) {
    throw new Error('INVALID_MOVIE_ID');
  }

  const clean: UpdateMovieInput = { id: raw.id };

  if (raw.file_path !== undefined) {
    const validPath = validateVideoFilePathSyntax(raw.file_path);
    if (!validPath) {
      throw new Error('INVALID_MOVIE_FILE_PATH');
    }
    clean.file_path = validPath;
  }

  if (typeof raw.file_name === 'string' && raw.file_name.trim()) {
    clean.file_name = raw.file_name.trim().slice(0, 512);
  }

  applyOptionalMovieFields(raw, clean, thumbDir);
  return clean;
}

function applyOptionalMovieFields(
  raw: Record<string, unknown>,
  target: Partial<CreateMovieInput>,
  thumbDir: string
): void {
  if (raw.summary_image_path !== undefined) {
    target.summary_image_path = sanitizeThumbnailPath(raw.summary_image_path, thumbDir);
  }
  if (raw.timeline_image_path !== undefined) {
    target.timeline_image_path = sanitizeThumbnailPath(raw.timeline_image_path, thumbDir);
  }
  if (raw.title !== undefined) target.title = sanitizeNullableString(raw.title, 500);
  if (raw.genre !== undefined) target.genre = sanitizeNullableString(raw.genre, 500);
  if (raw.cast !== undefined) target.cast = sanitizeNullableString(raw.cast, 1000);
  if (raw.cast_kana !== undefined) target.cast_kana = sanitizeNullableString(raw.cast_kana, 1000);
  if (raw.release_year !== undefined) {
    const y = sanitizeNullableNumber(raw.release_year, 1800, 9999);
    target.release_year = y !== null ? Math.trunc(y) : null;
  }
  if (raw.release_date !== undefined) {
    target.release_date = sanitizeNullableString(raw.release_date, 32);
  }
  if (raw.rating !== undefined) {
    target.rating = sanitizeRating(raw.rating, 3);
  }
  if (raw.comment !== undefined) target.comment = sanitizeNullableString(raw.comment, 20000);
  if (raw.tags !== undefined) target.tags = sanitizeNullableString(raw.tags, 2000);
  if (raw.custom_field_1 !== undefined) {
    target.custom_field_1 = sanitizeNullableString(raw.custom_field_1, 1000);
  }
  if (raw.custom_field_2 !== undefined) {
    target.custom_field_2 = sanitizeNullableString(raw.custom_field_2, 1000);
  }
  if (raw.custom_field_3 !== undefined) {
    target.custom_field_3 = sanitizeNullableString(raw.custom_field_3, 1000);
  }
  if (raw.duration !== undefined) {
    target.duration = sanitizeNullableNumber(raw.duration, 0, 1e7);
  }
  if (raw.captured_time !== undefined) {
    target.captured_time = sanitizeNullableNumber(raw.captured_time, 0, 1e7);
  }
  if (raw.width !== undefined) {
    const w = sanitizeNullableNumber(raw.width, 0, 100000);
    target.width = w !== null ? Math.trunc(w) : null;
  }
  if (raw.height !== undefined) {
    const h = sanitizeNullableNumber(raw.height, 0, 100000);
    target.height = h !== null ? Math.trunc(h) : null;
  }
  if (raw.frame_rate !== undefined) {
    target.frame_rate = sanitizeNullableNumber(raw.frame_rate, 0, 10000);
  }
  if (raw.file_size !== undefined) {
    const s = sanitizeNullableNumber(raw.file_size, 0, Number.MAX_SAFE_INTEGER);
    target.file_size = s !== null ? Math.trunc(s) : null;
  }
  if (typeof raw.is_grouped === 'boolean') {
    target.is_grouped = raw.is_grouped;
  }
  if (raw.group_id !== undefined) {
    target.group_id = sanitizeNullableString(raw.group_id, 128);
  }
  if (raw.parent_movie_id !== undefined) {
    const pid = sanitizeNullableNumber(raw.parent_movie_id, 1, Number.MAX_SAFE_INTEGER);
    target.parent_movie_id = pid !== null ? Math.trunc(pid) : null;
  }
}

/**
 * Validate and decode a base64 summary image payload (PNG / JPEG / WebP only, max 10MB).
 */
export function validateAndDecodeSummaryImage(
  base64Data: unknown
): { buffer: Buffer; ext: '.png' | '.jpg' | '.webp' } {
  if (typeof base64Data !== 'string' || base64Data.length === 0) {
    throw new Error('INVALID_IMAGE_DATA');
  }
  if (base64Data.length > MAX_SUMMARY_BASE64_CHARS) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const dataUrlMatch = base64Data.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!dataUrlMatch) {
    throw new Error('UNSUPPORTED_IMAGE_FORMAT');
  }

  const cleanBase64 = dataUrlMatch[2].replace(/\s+/g, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_SUMMARY_IMAGE_BYTES) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  // Verify actual image magic bytes
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  const isWebp =
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';

  if (isPng) return { buffer, ext: '.png' };
  if (isJpeg) return { buffer, ext: '.jpg' };
  if (isWebp) return { buffer, ext: '.webp' };

  throw new Error('INVALID_IMAGE_SIGNATURE');
}
