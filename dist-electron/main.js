"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// electron/main.ts
var main_exports = {};
__export(main_exports, {
  generateThumbnailWithFFmpeg: () => generateThumbnailWithFFmpeg,
  generateTimelineThumbnailWithFFmpeg: () => generateTimelineThumbnailWithFFmpeg
});
module.exports = __toCommonJS(main_exports);
var import_electron3 = require("electron");
var import_path5 = __toESM(require("path"));
var import_fs5 = __toESM(require("fs"));
var import_url = __toESM(require("url"));
var import_stream = require("stream");
var import_child_process2 = require("child_process");

// electron/db/index.ts
var import_path2 = __toESM(require("path"));
var import_fs2 = __toESM(require("fs"));
var import_crypto = __toESM(require("crypto"));
var import_electron = require("electron");

// src/lib/types.ts
var GROUPING_FIELD_IDS = [
  "title",
  "genre",
  "cast",
  "release",
  "custom_field_1",
  "custom_field_2",
  "custom_field_3"
];
var DEFAULT_GROUPING_FIELDS = [
  "title",
  "genre",
  "cast",
  "release"
];
var DEFAULT_APP_SETTINGS = {
  id: 1,
  is_initialized: false,
  genre_label: null,
  cast_label: null,
  custom_field_1_name: null,
  custom_field_2_name: null,
  custom_field_3_name: null,
  custom_field_1_display_in_list: true,
  custom_field_2_display_in_list: true,
  custom_field_3_display_in_list: true,
  key_fields: ["genre"],
  field_order: [
    "title",
    "rating",
    "genre",
    "cast",
    "release_year",
    "release_date",
    "custom_field_1",
    "custom_field_2",
    "custom_field_3"
  ],
  autocomplete_fields: [],
  grouping_fields: [...DEFAULT_GROUPING_FIELDS],
  language: "auto",
  theme: "dark",
  hover_preview_enabled: true,
  database_name: "\u30A2\u30EB\u30D0\u30E0_00"
};
var DEFAULT_FIELD_ORDER = [
  "title",
  "rating",
  "genre",
  "cast",
  "release_year",
  "release_date",
  "custom_field_1",
  "custom_field_2",
  "custom_field_3"
];

// src/lib/utils.ts
function getSplitValues(val) {
  if (val === null || val === void 0 || val === "") {
    return ["-"];
  }
  const str = String(val);
  const parts = Array.from(
    new Set(
      str.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean)
    )
  );
  return parts.length > 0 ? parts : ["-"];
}
function getKanaForCast(cast, castKana, targetCastVal) {
  if (!cast || !castKana) return null;
  const castSplits = cast.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean);
  const kanaSplits = castKana.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean);
  if (castSplits.length === 0 || kanaSplits.length === 0) return null;
  const idx = castSplits.findIndex((c) => c === targetCastVal.trim());
  if (idx !== -1) {
    if (idx < kanaSplits.length) {
      return kanaSplits[idx];
    } else {
      return kanaSplits[kanaSplits.length - 1];
    }
  }
  return null;
}
var ALLOWED_GROUPING_FIELD_SET = new Set(GROUPING_FIELD_IDS);
function isCustomFieldActive(fieldId, settings) {
  if (!settings) return true;
  if (fieldId === "custom_field_1") return Boolean(settings.custom_field_1_name?.trim());
  if (fieldId === "custom_field_2") return Boolean(settings.custom_field_2_name?.trim());
  if (fieldId === "custom_field_3") return Boolean(settings.custom_field_3_name?.trim());
  return true;
}
function normalizeGroupingFields(groupingFields, keyFields, settings) {
  const selected = /* @__PURE__ */ new Set();
  if (Array.isArray(groupingFields) && groupingFields.length > 0) {
    for (const raw of groupingFields) {
      if (raw === "release_year" || raw === "release_date") {
        selected.add("release");
      } else if (ALLOWED_GROUPING_FIELD_SET.has(raw) && isCustomFieldActive(raw, settings)) {
        selected.add(raw);
      }
    }
  } else {
    selected.add("title");
    selected.add("genre");
    selected.add("release");
    if (Array.isArray(keyFields)) {
      for (const kf of keyFields) {
        if (kf === "rating") continue;
        if (kf === "release_year" || kf === "release_date") {
          selected.add("release");
        } else if (ALLOWED_GROUPING_FIELD_SET.has(kf) && isCustomFieldActive(kf, settings)) {
          selected.add(kf);
        }
      }
    }
  }
  const ordered = GROUPING_FIELD_IDS.filter((id) => selected.has(id));
  return ordered.length > 0 ? ordered : ["title"];
}
var MULTI_VALUE_GROUPING_FIELDS = /* @__PURE__ */ new Set([
  "genre",
  "cast",
  "custom_field_1",
  "custom_field_2",
  "custom_field_3"
]);
function normalizeMultiValueGroupingField(val) {
  if (val === null || val === void 0) return null;
  const parts = Array.from(
    new Set(
      String(val).split(/[,、，]/).map((s) => s.trim()).filter(Boolean)
    )
  ).sort();
  return parts.length > 0 ? parts : null;
}
function isMatchingGroupingFields(movieA, movieB, groupingFields) {
  if (!groupingFields || groupingFields.length === 0) return false;
  for (const field of groupingFields) {
    if (field === "release") {
      if ((movieA.release_year || null) !== (movieB.release_year || null)) return false;
      if ((movieA.release_date || null) !== (movieB.release_date || null)) return false;
    } else if (MULTI_VALUE_GROUPING_FIELDS.has(field)) {
      const valsA = normalizeMultiValueGroupingField(movieA[field]);
      const valsB = normalizeMultiValueGroupingField(movieB[field]);
      if (valsA === null && valsB === null) continue;
      if (valsA === null || valsB === null || valsA.length !== valsB.length) return false;
      for (let i = 0; i < valsA.length; i++) {
        if (valsA[i] !== valsB[i]) return false;
      }
    } else {
      const rawA = movieA[field];
      const rawB = movieB[field];
      const valA = typeof rawA === "string" ? rawA.trim() || null : rawA || null;
      const valB = typeof rawB === "string" ? rawB.trim() || null : rawB || null;
      if (valA !== valB) return false;
    }
  }
  return true;
}
function isMatchingGroupMovie(movieA, movieB, keyFields) {
  if ((movieA.title || null) !== (movieB.title || null)) return false;
  if ((movieA.genre || null) !== (movieB.genre || null)) return false;
  if ((movieA.release_year || null) !== (movieB.release_year || null)) return false;
  if ((movieA.release_date || null) !== (movieB.release_date || null)) return false;
  for (const kf of keyFields) {
    if ((movieA[kf] || null) !== (movieB[kf] || null)) return false;
  }
  return true;
}
var RECENTLY_ADDED_WINDOW_MS = 24 * 60 * 60 * 1e3;

// electron/security.ts
var import_path = __toESM(require("path"));
var import_fs = __toESM(require("fs"));
var ALLOWED_VIDEO_EXTENSIONS = /* @__PURE__ */ new Set([
  ".mp4",
  ".m4v",
  ".mkv",
  ".avi",
  ".wmv",
  ".mov",
  ".flv",
  ".webm",
  ".mpg",
  ".mpeg",
  ".m2v",
  ".3gp",
  ".3g2",
  ".ts",
  ".mts",
  ".m2ts",
  ".vob",
  ".ogv",
  ".ogg",
  ".rm",
  ".rmvb",
  ".asf",
  ".divx",
  ".f4v"
]);
var ALLOWED_THUMBNAIL_EXTENSIONS = /* @__PURE__ */ new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif"
]);
var ALLOWED_FIELD_IDS = /* @__PURE__ */ new Set([
  "title",
  "rating",
  "genre",
  "cast",
  "release_year",
  "release_date",
  "custom_field_1",
  "custom_field_2",
  "custom_field_3"
]);
var ALLOWED_AUTOCOMPLETE_FIELDS = /* @__PURE__ */ new Set([
  "genre",
  "cast",
  "release_year",
  "release_date",
  "custom_field_1",
  "custom_field_2",
  "custom_field_3"
]);
var ALLOWED_GROUPING_FIELDS = /* @__PURE__ */ new Set([
  "title",
  "genre",
  "cast",
  "release",
  "custom_field_1",
  "custom_field_2",
  "custom_field_3"
]);
var ALLOWED_LANGUAGES = /* @__PURE__ */ new Set(["auto", "ja", "en", "zh-CN", "zh-TW"]);
var ALLOWED_THEMES = /* @__PURE__ */ new Set(["dark", "light", "auto"]);
var ALLOWED_EXTERNAL_HOSTS = /* @__PURE__ */ new Set([
  "ffmpeg.org",
  "www.ffmpeg.org",
  "www.gyan.dev",
  "gyan.dev",
  "www.gnu.org"
]);
var UNSAFE_OBJECT_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var MAX_SUMMARY_IMAGE_BYTES = 10 * 1024 * 1024;
var MAX_SUMMARY_BASE64_CHARS = 15 * 1024 * 1024;
function isUnsafeObjectKey(key) {
  return typeof key !== "string" || key.length === 0 || UNSAFE_OBJECT_KEYS.has(key);
}
function isUncOrDevicePath(filePath) {
  return /^(\\\\|\/\/)/.test(filePath);
}
function normalizeComparablePath(filePath) {
  const resolved = import_path.default.resolve(filePath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}
function startsWithDir(target, base) {
  const normalizedBase = process.platform === "win32" ? base.toLowerCase() : base;
  const normalizedTarget = process.platform === "win32" ? target.toLowerCase() : target;
  const baseWithSep = normalizedBase.endsWith(import_path.default.sep) ? normalizedBase : normalizedBase + import_path.default.sep;
  return normalizedTarget.startsWith(baseWithSep);
}
function isPathInsideDir(targetPath, baseDir) {
  if (!targetPath || !baseDir || targetPath.includes("\0") || baseDir.includes("\0")) {
    return false;
  }
  const resolvedBase = import_path.default.resolve(baseDir);
  const resolvedTarget = import_path.default.resolve(targetPath);
  if (!startsWithDir(resolvedTarget, resolvedBase)) {
    return false;
  }
  try {
    if (import_fs.default.existsSync(resolvedBase) && import_fs.default.existsSync(resolvedTarget)) {
      const realBase = import_fs.default.realpathSync(resolvedBase);
      const realTarget = import_fs.default.realpathSync(resolvedTarget);
      if (!startsWithDir(realTarget, realBase)) {
        return false;
      }
    }
  } catch {
  }
  return true;
}
function validateExistingVideoFilePath(filePath) {
  const normalized = validateVideoFilePathSyntax(filePath);
  if (!normalized) return null;
  try {
    const stat = import_fs.default.statSync(normalized);
    if (!stat.isFile()) return null;
    return normalized;
  } catch {
    return null;
  }
}
function validateVideoFilePathSyntax(filePath) {
  if (typeof filePath !== "string") return null;
  const trimmed = filePath.trim();
  if (!trimmed || trimmed.includes("\0")) return null;
  if (isUncOrDevicePath(trimmed)) return null;
  if (!import_path.default.isAbsolute(trimmed)) return null;
  const resolved = import_path.default.resolve(trimmed);
  if (isUncOrDevicePath(resolved)) return null;
  const ext = import_path.default.extname(resolved).toLowerCase();
  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) return null;
  return resolved;
}
function toFFmpegFileInput(resolvedPath) {
  return `file:${resolvedPath}`;
}
function getAllowedAppOrigin(isDev2) {
  return isDev2 ? "http://localhost:3000" : "app://localhost";
}
function isAllowedAppUrl(targetUrl, isDev2) {
  if (!targetUrl) return false;
  try {
    const parsed = new URL(targetUrl);
    if (isDev2) {
      return parsed.origin === "http://localhost:3000";
    }
    return parsed.protocol === "app:" && parsed.hostname === "localhost" && parsed.port === "";
  } catch {
    return false;
  }
}
function assertValidIpcSender(event, isDev2) {
  const senderUrl = event.senderFrame?.url;
  if (!isAllowedAppUrl(senderUrl, isDev2)) {
    throw new Error(`Unauthorized IPC sender origin: ${senderUrl || "unknown"}`);
  }
}
function buildCspHeader(isDev2) {
  const scriptSrc = isDev2 ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self' 'unsafe-inline'";
  const connectSrc = isDev2 ? "connect-src 'self' media: ws://localhost:3000 http://localhost:3000" : "connect-src 'self' media:";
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
    "form-action 'self'"
  ].join("; ");
}
function validateExternalUrl(targetUrl) {
  if (typeof targetUrl !== "string") return null;
  const trimmed = targetUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (!ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
function validateDatabaseFilename(filename, dbDir) {
  if (typeof filename !== "string") return null;
  const trimmed = filename.trim();
  if (!/^[a-zA-Z0-9_-]+\.json$/.test(trimmed)) return null;
  if (trimmed === "databases.json") return null;
  const fullPath = import_path.default.resolve(dbDir, trimmed);
  if (!isPathInsideDir(fullPath, dbDir)) return null;
  return fullPath;
}
function sanitizeNullableString(val, maxLength = 1e4) {
  if (val === null || val === void 0) return null;
  if (typeof val !== "string") return null;
  return val.length > maxLength ? val.slice(0, maxLength) : val;
}
function sanitizeNullableNumber(val, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (val === null || val === void 0 || val === "") return null;
  if (typeof val !== "number" || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}
function sanitizeRating(val, fallback = 3) {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.min(5, Math.max(1, Math.round(val)));
}
function sanitizeThumbnailPath(val, thumbDir) {
  if (val === null || val === void 0 || val === "") return null;
  if (typeof val !== "string" || val.includes("\0")) return null;
  const resolved = import_path.default.resolve(val);
  const ext = import_path.default.extname(resolved).toLowerCase();
  if (!ALLOWED_THUMBNAIL_EXTENSIONS.has(ext)) return null;
  if (!isPathInsideDir(resolved, thumbDir)) return null;
  return resolved;
}
function sanitizeSettingsInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }
  const raw = input;
  const clean = {};
  if (typeof raw.is_initialized === "boolean") {
    clean.is_initialized = raw.is_initialized;
  }
  if (raw.genre_label !== void 0) {
    clean.genre_label = sanitizeNullableString(raw.genre_label, 100);
  }
  if (raw.cast_label !== void 0) {
    clean.cast_label = sanitizeNullableString(raw.cast_label, 100);
  }
  if (raw.custom_field_1_name !== void 0) {
    clean.custom_field_1_name = sanitizeNullableString(raw.custom_field_1_name, 100);
  }
  if (raw.custom_field_2_name !== void 0) {
    clean.custom_field_2_name = sanitizeNullableString(raw.custom_field_2_name, 100);
  }
  if (raw.custom_field_3_name !== void 0) {
    clean.custom_field_3_name = sanitizeNullableString(raw.custom_field_3_name, 100);
  }
  if (typeof raw.custom_field_1_display_in_list === "boolean") {
    clean.custom_field_1_display_in_list = raw.custom_field_1_display_in_list;
  }
  if (typeof raw.custom_field_2_display_in_list === "boolean") {
    clean.custom_field_2_display_in_list = raw.custom_field_2_display_in_list;
  }
  if (typeof raw.custom_field_3_display_in_list === "boolean") {
    clean.custom_field_3_display_in_list = raw.custom_field_3_display_in_list;
  }
  if (Array.isArray(raw.key_fields)) {
    const filtered = raw.key_fields.filter(
      (f) => typeof f === "string" && ALLOWED_FIELD_IDS.has(f)
    );
    if (filtered.length > 0) {
      clean.key_fields = Array.from(new Set(filtered));
    }
  }
  if (Array.isArray(raw.field_order)) {
    const filtered = raw.field_order.filter(
      (f) => typeof f === "string" && ALLOWED_FIELD_IDS.has(f)
    );
    if (filtered.length > 0) {
      clean.field_order = Array.from(new Set(filtered));
    }
  }
  if (Array.isArray(raw.autocomplete_fields)) {
    clean.autocomplete_fields = Array.from(
      new Set(
        raw.autocomplete_fields.filter(
          (f) => typeof f === "string" && ALLOWED_AUTOCOMPLETE_FIELDS.has(f)
        )
      )
    );
  }
  if (Array.isArray(raw.grouping_fields)) {
    const filtered = raw.grouping_fields.filter(
      (f) => typeof f === "string" && ALLOWED_GROUPING_FIELDS.has(f)
    );
    if (filtered.length > 0) {
      clean.grouping_fields = Array.from(new Set(filtered));
    }
  }
  if (raw.language === null) {
    clean.language = null;
  } else if (typeof raw.language === "string" && ALLOWED_LANGUAGES.has(raw.language)) {
    clean.language = raw.language;
  }
  if (raw.theme === null) {
    clean.theme = null;
  } else if (typeof raw.theme === "string" && ALLOWED_THEMES.has(raw.theme)) {
    clean.theme = raw.theme;
  }
  if (typeof raw.hover_preview_enabled === "boolean") {
    clean.hover_preview_enabled = raw.hover_preview_enabled;
  }
  if (typeof raw.database_name === "string") {
    clean.database_name = raw.database_name.slice(0, 100);
  }
  return clean;
}
function sanitizeCreateMovieInput(input, thumbDir) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("INVALID_MOVIE_INPUT");
  }
  const raw = input;
  const validPath = validateVideoFilePathSyntax(raw.file_path);
  if (!validPath) {
    throw new Error("INVALID_MOVIE_FILE_PATH");
  }
  const fileName = typeof raw.file_name === "string" && raw.file_name.trim() ? raw.file_name.trim().slice(0, 512) : import_path.default.basename(validPath);
  const clean = {
    file_path: validPath,
    file_name: fileName
  };
  applyOptionalMovieFields(raw, clean, thumbDir);
  return clean;
}
function sanitizeUpdateMovieInput(input, thumbDir) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("INVALID_MOVIE_INPUT");
  }
  const raw = input;
  if (typeof raw.id !== "number" || !Number.isInteger(raw.id) || raw.id <= 0) {
    throw new Error("INVALID_MOVIE_ID");
  }
  const clean = { id: raw.id };
  if (raw.file_path !== void 0) {
    const validPath = validateVideoFilePathSyntax(raw.file_path);
    if (!validPath) {
      throw new Error("INVALID_MOVIE_FILE_PATH");
    }
    clean.file_path = validPath;
  }
  if (typeof raw.file_name === "string" && raw.file_name.trim()) {
    clean.file_name = raw.file_name.trim().slice(0, 512);
  }
  applyOptionalMovieFields(raw, clean, thumbDir);
  return clean;
}
function applyOptionalMovieFields(raw, target, thumbDir) {
  if (raw.summary_image_path !== void 0) {
    target.summary_image_path = sanitizeThumbnailPath(raw.summary_image_path, thumbDir);
  }
  if (raw.timeline_image_path !== void 0) {
    target.timeline_image_path = sanitizeThumbnailPath(raw.timeline_image_path, thumbDir);
  }
  if (raw.title !== void 0) target.title = sanitizeNullableString(raw.title, 500);
  if (raw.genre !== void 0) target.genre = sanitizeNullableString(raw.genre, 500);
  if (raw.cast !== void 0) target.cast = sanitizeNullableString(raw.cast, 1e3);
  if (raw.cast_kana !== void 0) target.cast_kana = sanitizeNullableString(raw.cast_kana, 1e3);
  if (raw.release_year !== void 0) {
    const y = sanitizeNullableNumber(raw.release_year, 1800, 9999);
    target.release_year = y !== null ? Math.trunc(y) : null;
  }
  if (raw.release_date !== void 0) {
    target.release_date = sanitizeNullableString(raw.release_date, 32);
  }
  if (raw.rating !== void 0) {
    target.rating = sanitizeRating(raw.rating, 3);
  }
  if (raw.comment !== void 0) target.comment = sanitizeNullableString(raw.comment, 2e4);
  if (raw.tags !== void 0) target.tags = sanitizeNullableString(raw.tags, 2e3);
  if (raw.custom_field_1 !== void 0) {
    target.custom_field_1 = sanitizeNullableString(raw.custom_field_1, 1e3);
  }
  if (raw.custom_field_2 !== void 0) {
    target.custom_field_2 = sanitizeNullableString(raw.custom_field_2, 1e3);
  }
  if (raw.custom_field_3 !== void 0) {
    target.custom_field_3 = sanitizeNullableString(raw.custom_field_3, 1e3);
  }
  if (raw.duration !== void 0) {
    target.duration = sanitizeNullableNumber(raw.duration, 0, 1e7);
  }
  if (raw.captured_time !== void 0) {
    target.captured_time = sanitizeNullableNumber(raw.captured_time, 0, 1e7);
  }
  if (raw.width !== void 0) {
    const w = sanitizeNullableNumber(raw.width, 0, 1e5);
    target.width = w !== null ? Math.trunc(w) : null;
  }
  if (raw.height !== void 0) {
    const h = sanitizeNullableNumber(raw.height, 0, 1e5);
    target.height = h !== null ? Math.trunc(h) : null;
  }
  if (raw.frame_rate !== void 0) {
    target.frame_rate = sanitizeNullableNumber(raw.frame_rate, 0, 1e4);
  }
  if (raw.file_size !== void 0) {
    const s = sanitizeNullableNumber(raw.file_size, 0, Number.MAX_SAFE_INTEGER);
    target.file_size = s !== null ? Math.trunc(s) : null;
  }
  if (typeof raw.is_grouped === "boolean") {
    target.is_grouped = raw.is_grouped;
  }
  if (raw.group_id !== void 0) {
    target.group_id = sanitizeNullableString(raw.group_id, 128);
  }
  if (raw.parent_movie_id !== void 0) {
    const pid = sanitizeNullableNumber(raw.parent_movie_id, 1, Number.MAX_SAFE_INTEGER);
    target.parent_movie_id = pid !== null ? Math.trunc(pid) : null;
  }
}
function validateAndDecodeSummaryImage(base64Data) {
  if (typeof base64Data !== "string" || base64Data.length === 0) {
    throw new Error("INVALID_IMAGE_DATA");
  }
  if (base64Data.length > MAX_SUMMARY_BASE64_CHARS) {
    throw new Error("IMAGE_TOO_LARGE");
  }
  const dataUrlMatch = base64Data.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!dataUrlMatch) {
    throw new Error("UNSUPPORTED_IMAGE_FORMAT");
  }
  const cleanBase64 = dataUrlMatch[2].replace(/\s+/g, "");
  const buffer = Buffer.from(cleanBase64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_SUMMARY_IMAGE_BYTES) {
    throw new Error("IMAGE_TOO_LARGE");
  }
  const isPng = buffer.length >= 8 && buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71 && buffer[4] === 13 && buffer[5] === 10 && buffer[6] === 26 && buffer[7] === 10;
  const isJpeg = buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  const isWebp = buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  if (isPng) return { buffer, ext: ".png" };
  if (isJpeg) return { buffer, ext: ".jpg" };
  if (isWebp) return { buffer, ext: ".webp" };
  throw new Error("INVALID_IMAGE_SIGNATURE");
}

// electron/db/index.ts
var ALLOWED_KEY_GROUP_FIELDS = /* @__PURE__ */ new Set([
  "title",
  "rating",
  "genre",
  "cast",
  "release_year",
  "release_date",
  "custom_field_1",
  "custom_field_2",
  "custom_field_3"
]);
function getThumbnailsDir() {
  return import_path2.default.join(import_electron.app.getPath("userData"), "thumbnails");
}
function createSafeRecord(source) {
  const safe = /* @__PURE__ */ Object.create(null);
  if (source && typeof source === "object") {
    for (const [k, v] of Object.entries(source)) {
      if (!isUnsafeObjectKey(k)) {
        safe[k] = v;
      }
    }
  }
  return safe;
}
var jsonDb = null;
var currentDbId = "";
var currentDbFilePath = "";
function getDbDir() {
  const userDataPath = import_electron.app.getPath("userData");
  const dbDir = import_path2.default.join(userDataPath, "db");
  if (!import_fs2.default.existsSync(dbDir)) {
    import_fs2.default.mkdirSync(dbDir, { recursive: true });
  }
  return dbDir;
}
function getManifestPath() {
  return import_path2.default.join(getDbDir(), "databases.json");
}
function loadManifest() {
  const manifestPath = getManifestPath();
  const dbDir = getDbDir();
  if (import_fs2.default.existsSync(manifestPath)) {
    try {
      const data = JSON.parse(import_fs2.default.readFileSync(manifestPath, "utf-8"));
      if (data && Array.isArray(data.databases) && data.databases.length > 0) {
        const validDatabases = data.databases.filter(
          (d) => d && typeof d.id === "string" && typeof d.name === "string" && validateDatabaseFilename(d.filename, dbDir) !== null
        );
        if (validDatabases.length > 0) {
          return {
            activeId: typeof data.activeId === "string" ? data.activeId : validDatabases[0].id,
            databases: validDatabases
          };
        }
      }
    } catch (err) {
      console.error("Failed to parse databases.json, recreating manifest:", err);
    }
  }
  const legacyFilePath = import_path2.default.join(dbDir, "movie_manager.json");
  const initialId = "db_00";
  const initialName = "\u30A2\u30EB\u30D0\u30E0_00";
  const initialFilename = "db_00.json";
  const targetInitialPath = import_path2.default.join(dbDir, initialFilename);
  if (import_fs2.default.existsSync(legacyFilePath) && !import_fs2.default.existsSync(targetInitialPath)) {
    try {
      import_fs2.default.copyFileSync(legacyFilePath, targetInitialPath);
    } catch (e) {
      console.error("Failed to copy legacy movie_manager.json to db_00.json:", e);
    }
  }
  const manifest = {
    activeId: initialId,
    databases: [
      {
        id: initialId,
        name: initialName,
        filename: initialFilename,
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      }
    ]
  };
  saveManifest(manifest);
  return manifest;
}
function saveManifest(manifest) {
  const manifestPath = getManifestPath();
  const tmpPath = `${manifestPath}.tmp`;
  try {
    import_fs2.default.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), "utf-8");
    import_fs2.default.renameSync(tmpPath, manifestPath);
  } catch (err) {
    console.error("Failed to save databases manifest:", err);
    try {
      import_fs2.default.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
    } catch (directErr) {
      console.error("Direct manifest write failed:", directErr);
    }
  }
}
function getNextDatabaseNumber(manifest) {
  const usedNumbers = /* @__PURE__ */ new Set();
  for (const db of manifest.databases) {
    const nameMatch = db.name.match(/(?:アルバム|設定ファイル)_(\d+)/);
    if (nameMatch) {
      usedNumbers.add(parseInt(nameMatch[1], 10));
    }
    const idMatch = db.id.match(/db_(\d+)/);
    if (idMatch) {
      usedNumbers.add(parseInt(idMatch[1], 10));
    }
  }
  let nextNum = 0;
  while (usedNumbers.has(nextNum)) {
    nextNum++;
  }
  return String(nextNum).padStart(2, "0");
}
function loadDatabaseFile(filePath, defaultName) {
  let loadedDb = null;
  if (import_fs2.default.existsSync(filePath)) {
    try {
      loadedDb = JSON.parse(import_fs2.default.readFileSync(filePath, "utf-8"));
    } catch (err) {
      console.error(`Failed to parse db file ${filePath}, attempting backup:`, err);
      const bakPath = `${filePath}.bak`;
      if (import_fs2.default.existsSync(bakPath)) {
        try {
          loadedDb = JSON.parse(import_fs2.default.readFileSync(bakPath, "utf-8"));
          console.warn("Successfully recovered from backup:", bakPath);
        } catch (bakErr) {
          console.error("Failed to recover from backup:", bakErr);
        }
      }
    }
  }
  if (!loadedDb) {
    loadedDb = {
      settings: {
        ...DEFAULT_APP_SETTINGS,
        database_name: defaultName
      },
      movies: [],
      keyRatings: {},
      keyTags: {}
    };
  }
  if (!loadedDb.settings.database_name) {
    loadedDb.settings.database_name = defaultName;
  }
  if (!loadedDb.settings.field_order) {
    loadedDb.settings.field_order = [...DEFAULT_FIELD_ORDER];
  }
  if (!loadedDb.settings.key_fields || loadedDb.settings.key_fields.length === 0) {
    loadedDb.settings.key_fields = ["genre"];
  }
  if (!Array.isArray(loadedDb.settings.autocomplete_fields)) {
    loadedDb.settings.autocomplete_fields = [];
  }
  if (typeof loadedDb.settings.hover_preview_enabled !== "boolean") {
    loadedDb.settings.hover_preview_enabled = true;
  }
  loadedDb.keyRatings = createSafeRecord(loadedDb.keyRatings);
  loadedDb.keyTags = createSafeRecord(loadedDb.keyTags);
  migrateDatabaseGrouping(loadedDb);
  return loadedDb;
}
function initDatabase() {
  const manifest = loadManifest();
  let activeMeta = manifest.databases.find((d) => d.id === manifest.activeId);
  if (!activeMeta) {
    activeMeta = manifest.databases[0];
    manifest.activeId = activeMeta.id;
    saveManifest(manifest);
  }
  const dbDir = getDbDir();
  const safePath = validateDatabaseFilename(activeMeta.filename, dbDir);
  if (!safePath) {
    throw new Error(`Invalid database filename: ${activeMeta.filename}`);
  }
  currentDbId = activeMeta.id;
  currentDbFilePath = safePath;
  jsonDb = loadDatabaseFile(currentDbFilePath, activeMeta.name);
  saveDatabase();
  console.log(`Database initialized: [${activeMeta.id}] ${activeMeta.name} at ${currentDbFilePath}`);
}
function saveDatabase() {
  if (jsonDb && currentDbFilePath) {
    const tmpFilePath = `${currentDbFilePath}.tmp`;
    const jsonStr = JSON.stringify(jsonDb, null, 2);
    try {
      import_fs2.default.writeFileSync(tmpFilePath, jsonStr, "utf-8");
      import_fs2.default.renameSync(tmpFilePath, currentDbFilePath);
      try {
        import_fs2.default.copyFileSync(currentDbFilePath, `${currentDbFilePath}.bak`);
      } catch {
      }
    } catch (err) {
      console.error("Failed to save database atomically, falling back:", err);
      try {
        import_fs2.default.writeFileSync(currentDbFilePath, jsonStr, "utf-8");
      } catch (writeErr) {
        console.error("Direct database write failed:", writeErr);
      }
    }
  }
}
function getDatabaseState() {
  const manifest = loadManifest();
  return {
    databases: manifest.databases.map((d) => ({
      id: d.id,
      name: d.name
    })),
    activeId: manifest.activeId
  };
}
function switchDatabase(id) {
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("Invalid database id");
  }
  const manifest = loadManifest();
  const targetMeta = manifest.databases.find((d) => d.id === id);
  if (!targetMeta) {
    throw new Error(`Database with id ${id} not found`);
  }
  const safePath = validateDatabaseFilename(targetMeta.filename, getDbDir());
  if (!safePath) {
    throw new Error(`Invalid database filename for id ${id}`);
  }
  saveDatabase();
  manifest.activeId = id;
  saveManifest(manifest);
  currentDbId = targetMeta.id;
  currentDbFilePath = safePath;
  jsonDb = loadDatabaseFile(currentDbFilePath, targetMeta.name);
  saveDatabase();
  return {
    state: getDatabaseState(),
    settings: jsonDb.settings
  };
}
function createDatabase(nameInput) {
  saveDatabase();
  const manifest = loadManifest();
  const numStr = getNextDatabaseNumber(manifest);
  const id = `db_${numStr}`;
  const trimmedName = typeof nameInput === "string" ? nameInput.trim().slice(0, 100) : "";
  const name = trimmedName || `\u30A2\u30EB\u30D0\u30E0_${numStr}`;
  const filename = `${id}.json`;
  const filePath = validateDatabaseFilename(filename, getDbDir());
  if (!filePath) {
    throw new Error("Failed to resolve safe database path");
  }
  const newDb = {
    settings: {
      ...DEFAULT_APP_SETTINGS,
      is_initialized: true,
      database_name: name
    },
    movies: [],
    keyRatings: createSafeRecord(),
    keyTags: createSafeRecord()
  };
  import_fs2.default.writeFileSync(filePath, JSON.stringify(newDb, null, 2), "utf-8");
  manifest.databases.push({
    id,
    name,
    filename,
    created_at: (/* @__PURE__ */ new Date()).toISOString()
  });
  manifest.activeId = id;
  saveManifest(manifest);
  currentDbId = id;
  currentDbFilePath = filePath;
  jsonDb = newDb;
  return {
    state: getDatabaseState(),
    settings: jsonDb.settings
  };
}
function duplicateDatabase(nameInput) {
  if (!jsonDb) initDatabase();
  saveDatabase();
  const manifest = loadManifest();
  const numStr = getNextDatabaseNumber(manifest);
  const id = `db_${numStr}`;
  const filename = `${id}.json`;
  const filePath = validateDatabaseFilename(filename, getDbDir());
  if (!filePath) {
    throw new Error("Failed to resolve safe database path");
  }
  const sourceName = jsonDb.settings.database_name || "\u30A2\u30EB\u30D0\u30E0_00";
  const trimmedName = typeof nameInput === "string" ? nameInput.trim().slice(0, 100) : "";
  const finalName = trimmedName || `${sourceName}_copy`;
  const duplicatedDb = {
    settings: {
      ...JSON.parse(JSON.stringify(jsonDb.settings)),
      database_name: finalName
    },
    movies: JSON.parse(JSON.stringify(jsonDb.movies || [])),
    keyRatings: createSafeRecord(JSON.parse(JSON.stringify(jsonDb.keyRatings || {}))),
    keyTags: createSafeRecord(JSON.parse(JSON.stringify(jsonDb.keyTags || {})))
  };
  import_fs2.default.writeFileSync(filePath, JSON.stringify(duplicatedDb, null, 2), "utf-8");
  manifest.databases.push({
    id,
    name: finalName,
    filename,
    created_at: (/* @__PURE__ */ new Date()).toISOString()
  });
  manifest.activeId = id;
  saveManifest(manifest);
  currentDbId = id;
  currentDbFilePath = filePath;
  jsonDb = duplicatedDb;
  return {
    state: getDatabaseState(),
    settings: jsonDb.settings
  };
}
function deleteDatabase(id) {
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("Invalid database id");
  }
  const manifest = loadManifest();
  if (manifest.databases.length <= 1) {
    throw new Error("Cannot delete the only database");
  }
  const targetIdx = manifest.databases.findIndex((d) => d.id === id);
  if (targetIdx === -1) {
    throw new Error(`Database with id ${id} not found`);
  }
  const dbDir = getDbDir();
  const target = manifest.databases[targetIdx];
  const targetFilePath = validateDatabaseFilename(target.filename, dbDir);
  if (!targetFilePath) {
    throw new Error(`Invalid database filename for id ${id}`);
  }
  const targetBakPath = `${targetFilePath}.bak`;
  try {
    if (import_fs2.default.existsSync(targetFilePath)) import_fs2.default.unlinkSync(targetFilePath);
    if (import_fs2.default.existsSync(targetBakPath)) import_fs2.default.unlinkSync(targetBakPath);
  } catch (err) {
    console.error("Failed to unlink db file during deletion:", err);
  }
  manifest.databases.splice(targetIdx, 1);
  const firstDb = manifest.databases[0];
  const firstDbPath = validateDatabaseFilename(firstDb.filename, dbDir);
  if (!firstDbPath) {
    throw new Error(`Invalid database filename for id ${firstDb.id}`);
  }
  manifest.activeId = firstDb.id;
  saveManifest(manifest);
  currentDbId = firstDb.id;
  currentDbFilePath = firstDbPath;
  jsonDb = loadDatabaseFile(currentDbFilePath, firstDb.name);
  saveDatabase();
  return {
    state: getDatabaseState(),
    settings: jsonDb.settings
  };
}
function generateGroupId() {
  return `grp_${import_crypto.default.randomUUID()}`;
}
function migrateDatabaseGrouping(db) {
  if (!Array.isArray(db.settings.grouping_fields) || db.settings.grouping_fields.length === 0) {
    db.settings.grouping_fields = normalizeGroupingFields(
      null,
      db.settings.key_fields,
      db.settings
    );
  } else {
    db.settings.grouping_fields = normalizeGroupingFields(
      db.settings.grouping_fields,
      db.settings.key_fields,
      db.settings
    );
  }
  const movies = db.movies || [];
  const hasLegacyGrouped = movies.some(
    (m) => !m.group_id && (m.is_grouped || m.parent_movie_id !== null && m.parent_movie_id !== void 0)
  );
  if (hasLegacyGrouped) {
    const legacyKeyFields = db.settings.key_fields || ["genre"];
    const visited = /* @__PURE__ */ new Set();
    const isLegacyLinked = (a, b) => {
      if (a.group_id && b.group_id) {
        return a.group_id === b.group_id;
      }
      if (a.parent_movie_id === b.id || b.parent_movie_id === a.id || a.parent_movie_id != null && a.parent_movie_id === b.parent_movie_id) {
        return true;
      }
      if (!a.group_id && !b.group_id && a.is_grouped && b.is_grouped) {
        return isMatchingGroupMovie(a, b, legacyKeyFields);
      }
      return false;
    };
    for (const startMovie of movies) {
      if (visited.has(startMovie.id)) continue;
      const component = [];
      const queue = [startMovie];
      visited.add(startMovie.id);
      while (queue.length > 0) {
        const curr = queue.shift();
        component.push(curr);
        for (const candidate of movies) {
          if (visited.has(candidate.id)) continue;
          if (isLegacyLinked(curr, candidate)) {
            visited.add(candidate.id);
            queue.push(candidate);
          }
        }
      }
      const existingGroupId = component.find((m) => m.group_id)?.group_id || null;
      const shouldBeGrouped = component.length > 1 || Boolean(existingGroupId) || component.some((m) => Boolean(m.is_grouped));
      if (shouldBeGrouped) {
        const gid = existingGroupId || generateGroupId();
        for (const m of component) {
          m.group_id = gid;
          m.is_grouped = true;
          m.parent_movie_id = null;
        }
      } else {
        for (const m of component) {
          m.group_id = null;
          m.is_grouped = false;
          m.parent_movie_id = null;
        }
      }
    }
  }
  for (const m of movies) {
    if (m.group_id === void 0) {
      m.group_id = null;
    }
  }
}
function syncGroupingForMovie(movie, oldMovie) {
  if (!jsonDb) return;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const groupingFields = normalizeGroupingFields(
    jsonDb.settings.grouping_fields,
    jsonDb.settings.key_fields,
    jsonDb.settings
  );
  if (movie.is_grouped) {
    const oldGroupId = oldMovie?.group_id || null;
    const oldGroupHasOthers = Boolean(
      oldGroupId && jsonDb.movies.some((m) => m.id !== movie.id && m.group_id === oldGroupId)
    );
    const wasInExistingGroup = Boolean(oldMovie?.is_grouped && oldGroupId && oldGroupHasOthers);
    const groupingAttrsUnchanged = Boolean(
      oldMovie && isMatchingGroupingFields(movie, oldMovie, groupingFields)
    );
    if (wasInExistingGroup && groupingAttrsUnchanged) {
      movie.group_id = oldGroupId;
      movie.is_grouped = true;
      movie.parent_movie_id = null;
      return;
    }
    const matched = jsonDb.movies.filter(
      (m) => m.id !== movie.id && isMatchingGroupingFields(movie, m, groupingFields)
    );
    if (matched.length === 0) {
      movie.group_id = oldGroupId && !oldGroupHasOthers ? oldGroupId : generateGroupId();
      movie.is_grouped = true;
      movie.parent_movie_id = null;
      return;
    }
    const matchedGroupIds = /* @__PURE__ */ new Set();
    for (const m of matched) {
      if (m.group_id) {
        matchedGroupIds.add(m.group_id);
      }
    }
    let targetGroupId;
    if (matchedGroupIds.size > 0) {
      targetGroupId = matchedGroupIds.values().next().value;
      if (matchedGroupIds.size > 1) {
        for (const m of jsonDb.movies) {
          if (m.id === movie.id) continue;
          if (m.group_id && matchedGroupIds.has(m.group_id) && m.group_id !== targetGroupId) {
            m.group_id = targetGroupId;
            m.is_grouped = true;
            m.parent_movie_id = null;
            m.updated_at = now;
          }
        }
      }
    } else {
      targetGroupId = oldGroupId && !oldGroupHasOthers ? oldGroupId : generateGroupId();
    }
    for (const m of matched) {
      if (m.group_id !== targetGroupId || !m.is_grouped || m.parent_movie_id !== null) {
        m.group_id = targetGroupId;
        m.is_grouped = true;
        m.parent_movie_id = null;
        m.updated_at = now;
      }
    }
    movie.group_id = targetGroupId;
    movie.is_grouped = true;
    movie.parent_movie_id = null;
  } else {
    const targetGroupId = oldMovie?.group_id || movie.group_id || null;
    const targetOld = oldMovie || movie;
    for (const m of jsonDb.movies) {
      if (m.id === movie.id) continue;
      const isSamePersistedGroup = Boolean(targetGroupId && m.group_id === targetGroupId);
      const isLegacyChild = m.parent_movie_id === targetOld.id || m.parent_movie_id === movie.id;
      const isLegacyParentOrSibling = Boolean(
        targetOld.parent_movie_id && (m.id === targetOld.parent_movie_id || m.parent_movie_id === targetOld.parent_movie_id)
      );
      if (isSamePersistedGroup || isLegacyChild || isLegacyParentOrSibling) {
        m.is_grouped = false;
        m.group_id = null;
        m.parent_movie_id = null;
        m.updated_at = now;
      }
    }
    movie.is_grouped = false;
    movie.group_id = null;
    movie.parent_movie_id = null;
  }
}
function buildKeyCombinations(movie, keyFields) {
  let combinations = [{}];
  for (const kf of keyFields) {
    const values = getSplitValues(movie[kf]);
    const nextCombinations = [];
    for (const comb of combinations) {
      for (const val of values) {
        nextCombinations.push({ ...comb, [kf]: val });
      }
    }
    combinations = nextCombinations;
  }
  return combinations;
}
function getAppSettings() {
  if (!jsonDb) initDatabase();
  return jsonDb.settings;
}
function saveAppSettings(rawInput) {
  if (!jsonDb) initDatabase();
  const input = sanitizeSettingsInput(rawInput);
  const newDatabaseName = input.database_name !== void 0 ? input.database_name.trim() : jsonDb.settings.database_name;
  if (newDatabaseName) {
    const manifest = loadManifest();
    const currentMeta = manifest.databases.find((d) => d.id === currentDbId);
    if (currentMeta && currentMeta.name !== newDatabaseName) {
      currentMeta.name = newDatabaseName;
      saveManifest(manifest);
    }
  }
  const oldKeyFields = jsonDb.settings.key_fields || ["genre"];
  const newKeyFields = input.key_fields || oldKeyFields;
  const nextSettingsCandidate = {
    ...jsonDb.settings,
    ...input,
    id: jsonDb.settings.id,
    database_name: newDatabaseName,
    is_initialized: input.is_initialized !== void 0 ? input.is_initialized : jsonDb.settings.is_initialized,
    genre_label: input.genre_label !== void 0 ? input.genre_label : jsonDb.settings.genre_label || null,
    cast_label: input.cast_label !== void 0 ? input.cast_label : jsonDb.settings.cast_label || null,
    custom_field_1_display_in_list: input.custom_field_1_display_in_list !== void 0 ? input.custom_field_1_display_in_list : jsonDb.settings.custom_field_1_display_in_list !== false,
    custom_field_2_display_in_list: input.custom_field_2_display_in_list !== void 0 ? input.custom_field_2_display_in_list : jsonDb.settings.custom_field_2_display_in_list !== false,
    custom_field_3_display_in_list: input.custom_field_3_display_in_list !== void 0 ? input.custom_field_3_display_in_list : jsonDb.settings.custom_field_3_display_in_list !== false,
    key_fields: newKeyFields,
    field_order: input.field_order || jsonDb.settings.field_order || DEFAULT_FIELD_ORDER,
    autocomplete_fields: input.autocomplete_fields !== void 0 ? input.autocomplete_fields : jsonDb.settings.autocomplete_fields || [],
    language: input.language !== void 0 ? input.language : jsonDb.settings.language || "auto",
    theme: input.theme !== void 0 ? input.theme : jsonDb.settings.theme || "dark",
    hover_preview_enabled: input.hover_preview_enabled !== void 0 ? input.hover_preview_enabled : jsonDb.settings.hover_preview_enabled !== false
  };
  nextSettingsCandidate.grouping_fields = normalizeGroupingFields(
    input.grouping_fields !== void 0 ? input.grouping_fields : jsonDb.settings.grouping_fields,
    newKeyFields,
    nextSettingsCandidate
  );
  jsonDb.settings = nextSettingsCandidate;
  saveDatabase();
  return jsonDb.settings;
}
function getAllMovies() {
  if (!jsonDb) initDatabase();
  return [...jsonDb.movies].sort((a, b) => b.id - a.id);
}
function getMovieById(id) {
  if (!jsonDb) initDatabase();
  return jsonDb.movies.find((m) => m.id === id) || null;
}
function getMovieByFilePath(filePath) {
  if (!jsonDb) initDatabase();
  if (typeof filePath !== "string" || !filePath) return null;
  const targetNorm = normalizeComparablePath(filePath);
  return jsonDb.movies.find(
    (m) => m.file_path === filePath || m.file_path && normalizeComparablePath(m.file_path) === targetNorm
  ) || null;
}
function isRegisteredMoviePath(filePath) {
  return getMovieByFilePath(filePath) !== null;
}
function addMovie(rawMovie) {
  if (!jsonDb) initDatabase();
  const movie = sanitizeCreateMovieInput(rawMovie, getThumbnailsDir());
  const existing = getMovieByFilePath(movie.file_path);
  if (existing) {
    return updateMovie({ ...movie, id: existing.id });
  }
  const maxId = jsonDb.movies.reduce((max, m) => Math.max(max, m.id), 0);
  const newId = maxId + 1;
  const newMovie = {
    id: newId,
    file_path: movie.file_path,
    file_name: movie.file_name,
    summary_image_path: movie.summary_image_path || null,
    timeline_image_path: movie.timeline_image_path || null,
    title: movie.title || null,
    genre: movie.genre || null,
    cast: movie.cast || null,
    cast_kana: movie.cast_kana || null,
    release_year: movie.release_year || null,
    release_date: movie.release_date || null,
    rating: sanitizeRating(movie.rating, 3),
    comment: movie.comment || null,
    tags: movie.tags || null,
    custom_field_1: movie.custom_field_1 || null,
    custom_field_2: movie.custom_field_2 || null,
    custom_field_3: movie.custom_field_3 || null,
    duration: movie.duration || null,
    captured_time: movie.captured_time !== void 0 ? movie.captured_time : null,
    width: movie.width !== void 0 ? movie.width : null,
    height: movie.height !== void 0 ? movie.height : null,
    frame_rate: movie.frame_rate !== void 0 ? movie.frame_rate : null,
    file_size: movie.file_size !== void 0 ? movie.file_size : null,
    is_grouped: movie.is_grouped !== void 0 ? movie.is_grouped : false,
    group_id: movie.group_id !== void 0 ? movie.group_id : null,
    parent_movie_id: movie.parent_movie_id !== void 0 ? movie.parent_movie_id : null,
    created_at: (/* @__PURE__ */ new Date()).toISOString(),
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  };
  jsonDb.movies.push(newMovie);
  syncGroupingForMovie(newMovie);
  saveDatabase();
  return newMovie;
}
function updateMovie(rawMovie) {
  if (!jsonDb) initDatabase();
  const movie = sanitizeUpdateMovieInput(rawMovie, getThumbnailsDir());
  const index = jsonDb.movies.findIndex((m) => m.id === movie.id);
  if (index === -1) throw new Error(`Movie with id ${movie.id} not found.`);
  const oldMovie = { ...jsonDb.movies[index] };
  const updatedMovie = {
    ...jsonDb.movies[index],
    ...movie,
    id: oldMovie.id,
    created_at: oldMovie.created_at,
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  };
  jsonDb.movies[index] = updatedMovie;
  syncGroupingForMovie(updatedMovie, oldMovie);
  saveDatabase();
  return updatedMovie;
}
function deleteMovie(id) {
  if (!jsonDb) initDatabase();
  if (typeof id !== "number" || !Number.isInteger(id)) return false;
  const index = jsonDb.movies.findIndex((m) => m.id === id);
  if (index !== -1) {
    for (const m of jsonDb.movies) {
      if (m.parent_movie_id === id) {
        m.parent_movie_id = null;
        m.updated_at = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
    jsonDb.movies.splice(index, 1);
    saveDatabase();
    return true;
  }
  return false;
}
function updateMovieRating(id, rating) {
  if (!jsonDb) initDatabase();
  if (typeof id !== "number" || !Number.isInteger(id)) {
    throw new Error("Invalid movie id");
  }
  const movie = jsonDb.movies.find((m) => m.id === id);
  if (!movie) throw new Error(`Movie with id ${id} not found.`);
  movie.rating = sanitizeRating(rating, movie.rating || 3);
  movie.updated_at = (/* @__PURE__ */ new Date()).toISOString();
  saveDatabase();
  return movie;
}
function getKeyItemGroups(field) {
  const settings = getAppSettings();
  const keyFields = typeof field === "string" && ALLOWED_KEY_GROUP_FIELDS.has(field) ? [field] : settings.key_fields;
  const movies = getAllMovies();
  if (!keyFields || keyFields.length === 0) return [];
  const groupsMap = /* @__PURE__ */ new Map();
  for (const movie of movies) {
    const combinations = buildKeyCombinations(movie, keyFields);
    for (const keyValues of combinations) {
      const signature = JSON.stringify(keyValues);
      if (!groupsMap.has(signature)) {
        groupsMap.set(signature, { keyValues, movies: [] });
      }
      groupsMap.get(signature).movies.push(movie);
    }
  }
  const result = [];
  for (const [signature, group] of groupsMap.entries()) {
    const sortedMovies = [...group.movies].sort((a, b) => b.rating - a.rating);
    const topMovie = sortedMovies.find((m) => m.summary_image_path) || sortedMovies[0];
    const hasRating = !isUnsafeObjectKey(signature) && Object.prototype.hasOwnProperty.call(jsonDb.keyRatings, signature);
    const groupRating = hasRating ? jsonDb.keyRatings[signature] : 3;
    let sortKey = Object.values(group.keyValues).join(" / ");
    if (keyFields.includes("cast")) {
      const targetCastVal = group.keyValues["cast"];
      let foundKana = "";
      for (const movie of group.movies) {
        const kana = getKanaForCast(movie.cast, movie.cast_kana, targetCastVal);
        if (kana) {
          foundKana = kana;
          break;
        }
      }
      if (foundKana) {
        sortKey = foundKana;
      }
    }
    const hasTags = !isUnsafeObjectKey(signature) && jsonDb.keyTags && Object.prototype.hasOwnProperty.call(jsonDb.keyTags, signature);
    const tags = hasTags && jsonDb.keyTags[signature] ? jsonDb.keyTags[signature] : null;
    result.push({
      key_signature: signature,
      key_values: group.keyValues,
      sort_key: sortKey,
      summary_image_path: topMovie ? topMovie.summary_image_path : null,
      rating: groupRating,
      movie_count: group.movies.length,
      tags
    });
  }
  return result;
}
function updateKeyItemRating(key_signature, rating) {
  if (!jsonDb) initDatabase();
  if (isUnsafeObjectKey(key_signature) || key_signature.length > 4e3) {
    throw new Error("Invalid key_signature");
  }
  jsonDb.keyRatings[key_signature] = sanitizeRating(rating, 3);
  saveDatabase();
}
function updateKeyItemDetails(input) {
  if (!jsonDb) initDatabase();
  if (!input || typeof input !== "object") {
    throw new Error("Invalid key item input");
  }
  if (!jsonDb.keyTags) jsonDb.keyTags = createSafeRecord();
  if (!jsonDb.keyRatings) jsonDb.keyRatings = createSafeRecord();
  const { key_signature, cast_kana, tags, rating } = input;
  if (isUnsafeObjectKey(key_signature) || key_signature.length > 4e3) {
    throw new Error("Invalid key_signature");
  }
  if (tags !== void 0) {
    const safeTags = typeof tags === "string" ? tags.slice(0, 2e3) : "";
    jsonDb.keyTags[key_signature] = safeTags;
  }
  if (rating !== void 0) {
    jsonDb.keyRatings[key_signature] = sanitizeRating(rating, 3);
  }
  if (cast_kana !== void 0) {
    const safeCastKana = typeof cast_kana === "string" ? cast_kana.slice(0, 1e3) : null;
    const movies = jsonDb.movies;
    let targetCastVal = null;
    let matchFields = ["cast"];
    try {
      const parsedKeyValues = JSON.parse(key_signature);
      if (parsedKeyValues && typeof parsedKeyValues === "object" && !Array.isArray(parsedKeyValues)) {
        const filteredFields = Object.keys(parsedKeyValues).filter(
          (k) => ALLOWED_KEY_GROUP_FIELDS.has(k)
        );
        if (filteredFields.length > 0) {
          matchFields = filteredFields;
        }
        if (typeof parsedKeyValues.cast === "string") {
          targetCastVal = parsedKeyValues.cast;
        }
      }
    } catch (e) {
      console.error("Failed to parse key_signature in updateKeyItemDetails:", e);
    }
    for (const movie of movies) {
      const combinations = buildKeyCombinations(movie, matchFields);
      const isMatch = combinations.some((comb) => JSON.stringify(comb) === key_signature);
      if (isMatch) {
        if (targetCastVal && movie.cast) {
          const castSplits = movie.cast.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean);
          const kanaSplits = movie.cast_kana ? movie.cast_kana.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean) : [];
          const idx = castSplits.findIndex((c) => c === targetCastVal.trim());
          if (idx !== -1) {
            const updatedKanaSplits = [...kanaSplits];
            while (updatedKanaSplits.length <= idx) {
              const lastKana = updatedKanaSplits.length > 0 ? updatedKanaSplits[updatedKanaSplits.length - 1] : "";
              updatedKanaSplits.push(lastKana);
            }
            updatedKanaSplits[idx] = safeCastKana || "";
            movie.cast_kana = updatedKanaSplits.join(",");
          } else {
            movie.cast_kana = safeCastKana;
          }
        } else {
          movie.cast_kana = safeCastKana;
        }
        movie.updated_at = (/* @__PURE__ */ new Date()).toISOString();
      }
    }
  }
  saveDatabase();
}
function resetAllData() {
  if (!jsonDb) initDatabase();
  const currentDbName = jsonDb.settings.database_name || "\u30A2\u30EB\u30D0\u30E0_00";
  jsonDb = {
    settings: {
      ...DEFAULT_APP_SETTINGS,
      database_name: currentDbName
    },
    movies: [],
    keyRatings: createSafeRecord(),
    keyTags: createSafeRecord()
  };
  saveDatabase();
  return jsonDb.settings;
}
async function cleanOrphanThumbnails() {
  const thumbDir = import_path2.default.join(import_electron.app.getPath("userData"), "thumbnails");
  if (!import_fs2.default.existsSync(thumbDir)) {
    return { deletedCount: 0 };
  }
  const dbDir = getDbDir();
  const usedFilenames = /* @__PURE__ */ new Set();
  try {
    const dbFiles = import_fs2.default.readdirSync(dbDir).filter((file) => file.endsWith(".json") && file !== "databases.json");
    for (const file of dbFiles) {
      const fullPath = import_path2.default.join(dbDir, file);
      try {
        const raw = import_fs2.default.readFileSync(fullPath, "utf-8");
        const dbContent = JSON.parse(raw);
        if (dbContent && Array.isArray(dbContent.movies)) {
          for (const m of dbContent.movies) {
            if (m.summary_image_path) {
              const basename = import_path2.default.basename(m.summary_image_path).toLowerCase();
              usedFilenames.add(basename);
            }
            if (m.timeline_image_path) {
              const basename = import_path2.default.basename(m.timeline_image_path).toLowerCase();
              usedFilenames.add(basename);
            }
          }
        }
      } catch (err) {
        console.warn(`[cleanOrphanThumbnails] Could not read db file ${file}:`, err);
      }
    }
  } catch (err) {
    console.error("[cleanOrphanThumbnails] Failed to read db directory:", err);
    return { deletedCount: 0 };
  }
  let deletedCount = 0;
  const ONE_HOUR_MS = 60 * 60 * 1e3;
  const now = Date.now();
  try {
    const files = import_fs2.default.readdirSync(thumbDir);
    for (const filename of files) {
      if (filename.startsWith(".")) continue;
      const lowerName = filename.toLowerCase();
      if (!/\.(png|jpe?g|webp|bmp)$/i.test(lowerName)) continue;
      if (usedFilenames.has(lowerName)) continue;
      const fullThumbPath = import_path2.default.join(thumbDir, filename);
      try {
        const stat = import_fs2.default.statSync(fullThumbPath);
        if (now - stat.mtimeMs > ONE_HOUR_MS) {
          import_fs2.default.unlinkSync(fullThumbPath);
          deletedCount++;
        }
      } catch (statErr) {
        console.warn(`[cleanOrphanThumbnails] Failed to inspect/delete ${filename}:`, statErr);
      }
    }
  } catch (err) {
    console.error("[cleanOrphanThumbnails] Failed to read thumbnails directory:", err);
  }
  if (deletedCount > 0) {
    console.log(`[cleanOrphanThumbnails] Cleaned up ${deletedCount} orphan thumbnail image(s).`);
  }
  return { deletedCount };
}

// electron/metadataParser.ts
var import_fs4 = __toESM(require("fs"));
var import_path4 = __toESM(require("path"));
var import_child_process = require("child_process");

// electron/ffmpegPath.ts
var import_path3 = __toESM(require("path"));
var import_fs3 = __toESM(require("fs"));
var import_electron2 = require("electron");
function getFFmpegPath() {
  try {
    if (import_electron2.app?.isPackaged && process.resourcesPath) {
      const extraResourcePath = import_path3.default.join(process.resourcesPath, "ffmpeg", "ffmpeg.exe");
      if (import_fs3.default.existsSync(extraResourcePath)) {
        return extraResourcePath;
      }
      const unpackedFallbackPath = import_path3.default.join(
        process.resourcesPath,
        "app.asar.unpacked",
        "node_modules",
        "ffmpeg-static",
        "ffmpeg.exe"
      );
      if (import_fs3.default.existsSync(unpackedFallbackPath)) {
        return unpackedFallbackPath;
      }
      console.error("Bundled FFmpeg binary was not found in packaged resources.");
      return null;
    }
    let binaryPath = null;
    try {
      const ffmpegStatic = require("ffmpeg-static");
      binaryPath = typeof ffmpegStatic === "string" ? ffmpegStatic : ffmpegStatic?.default;
    } catch {
    }
    if (binaryPath && import_fs3.default.existsSync(binaryPath)) {
      return binaryPath;
    }
  } catch (err) {
    console.warn("Failed to resolve ffmpeg-static path:", err);
  }
  return null;
}

// electron/metadataParser.ts
var MAX_PARSE_DEPTH = 32;
var MAX_BOX_ITERATIONS = 1e4;
var MAX_EBML_ELEMENTS = 2e4;
async function extractVideoMetadata(filePath) {
  try {
    const validPath = validateExistingVideoFilePath(filePath);
    if (!validPath) {
      return null;
    }
    const stat = import_fs4.default.statSync(validPath);
    const fileSize = stat.size;
    const ext = import_path4.default.extname(validPath).toLowerCase();
    let meta = null;
    if (ext === ".webm" || ext === ".mkv") {
      meta = extractWebmMetadataNative(validPath, fileSize);
    } else if (ext === ".avi") {
      meta = extractAviMetadataNative(validPath);
    }
    if (!meta || !meta.frameRate && ext !== ".webm" && ext !== ".mkv" && ext !== ".avi") {
      const mp4Meta = extractMp4MetadataNative(validPath, fileSize);
      if (mp4Meta) {
        meta = {
          duration: mp4Meta.duration ?? meta?.duration,
          width: mp4Meta.width ?? meta?.width,
          height: mp4Meta.height ?? meta?.height,
          frameRate: mp4Meta.frameRate ?? meta?.frameRate,
          videoCodec: mp4Meta.videoCodec ?? meta?.videoCodec
        };
      }
    }
    if (!meta || !meta.duration || !meta.width) {
      const ffmpegMeta = await extractMetadataWithFFmpeg(validPath);
      if (ffmpegMeta) {
        meta = {
          duration: meta?.duration ?? ffmpegMeta.duration,
          width: meta?.width ?? ffmpegMeta.width,
          height: meta?.height ?? ffmpegMeta.height,
          frameRate: meta?.frameRate ?? ffmpegMeta.frameRate,
          videoCodec: meta?.videoCodec ?? ffmpegMeta.videoCodec
        };
      }
    }
    return {
      file_size: fileSize,
      duration: meta?.duration ?? null,
      width: meta?.width ?? null,
      height: meta?.height ?? null,
      frame_rate: meta?.frameRate ?? null,
      video_codec: meta?.videoCodec ?? null
    };
  } catch (err) {
    console.error("Failed to extract video metadata:", err);
    return null;
  }
}
async function extractMetadataWithFFmpeg(filePath) {
  const validPath = validateExistingVideoFilePath(filePath);
  const ffmpegBin = getFFmpegPath();
  if (!validPath || !ffmpegBin) {
    return null;
  }
  return new Promise((resolve) => {
    (0, import_child_process.execFile)(
      ffmpegBin,
      ["-hide_banner", "-protocol_whitelist", "file", "-i", toFFmpegFileInput(validPath)],
      {
        encoding: "utf8",
        timeout: 8e3
      },
      (err, _stdout, stderr) => {
        const output = (stderr || "") + (_stdout || "") + (err?.message || "");
        if (!output) {
          resolve(null);
          return;
        }
        let duration;
        let width;
        let height;
        let frameRate;
        let videoCodec;
        const durMatch = output.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (durMatch) {
          const h = parseFloat(durMatch[1]);
          const m = parseFloat(durMatch[2]);
          const s = parseFloat(durMatch[3]);
          duration = Math.round((h * 3600 + m * 60 + s) * 100) / 100;
        }
        const streamMatch = output.match(/Stream #\d+:\d+.*?: Video:\s*([a-zA-Z0-9_-]+).*? (\d{2,5})x(\d{2,5})/);
        if (streamMatch) {
          videoCodec = streamMatch[1].toLowerCase();
          width = parseInt(streamMatch[2], 10);
          height = parseInt(streamMatch[3], 10);
        } else {
          const codecOnlyMatch = output.match(/Stream #\d+:\d+.*?: Video:\s*([a-zA-Z0-9_-]+)/);
          if (codecOnlyMatch) {
            videoCodec = codecOnlyMatch[1].toLowerCase();
          }
        }
        const fpsMatch = output.match(/(\d+(?:\.\d+)?)\s*fps/);
        if (fpsMatch) {
          frameRate = Math.round(parseFloat(fpsMatch[1]) * 100) / 100;
        }
        if (duration || width || height || videoCodec) {
          resolve({ duration, width, height, frameRate, videoCodec });
        } else {
          resolve(null);
        }
      }
    );
  });
}
function reverseBits32(n) {
  let result = 0;
  for (let i = 0; i < 32; i++) {
    result = result * 2 + (n >>> i & 1);
  }
  return result >>> 0;
}
function parseVideoCodecFromStsd(buf, contentStart, contentEnd) {
  if (contentStart + 16 > contentEnd) return void 0;
  const entryCount = buf.readUInt32BE(contentStart + 4);
  if (entryCount < 1) return void 0;
  const entryOffset = contentStart + 8;
  const entrySize = buf.readUInt32BE(entryOffset);
  if (entrySize < 8) return void 0;
  const entryEnd = Math.min(contentEnd, entryOffset + entrySize);
  const fourcc = buf.toString("ascii", entryOffset + 4, entryOffset + 8);
  if (!/^[\x20-\x7E]{4}$/.test(fourcc)) return void 0;
  const hex2 = (v) => v.toString(16).toUpperCase().padStart(2, "0");
  const dec2 = (v) => v.toString(10).padStart(2, "0");
  const childrenStart = entryOffset + 86;
  if (childrenStart + 8 <= entryEnd) {
    let p = childrenStart;
    let childCount = 0;
    while (p + 8 <= entryEnd && childCount < MAX_BOX_ITERATIONS) {
      childCount++;
      const childSize32 = buf.readUInt32BE(p);
      const childType = buf.toString("ascii", p + 4, p + 8);
      if (childSize32 === 1 && p + 16 > entryEnd) break;
      const childSize = childSize32 === 1 ? Number(buf.readBigUInt64BE(p + 8)) : childSize32;
      const childHeaderLen = childSize32 === 1 ? 16 : 8;
      if (!Number.isSafeInteger(childSize) || childSize < childHeaderLen || p + childSize > entryEnd) break;
      const cStart = p + childHeaderLen;
      const cEnd = p + childSize;
      if ((fourcc === "avc1" || fourcc === "avc3") && childType === "avcC" && cStart + 4 <= cEnd) {
        const profile = buf.readUInt8(cStart + 1);
        const compat = buf.readUInt8(cStart + 2);
        const level = buf.readUInt8(cStart + 3);
        return `${fourcc}.${hex2(profile)}${hex2(compat)}${hex2(level)}`;
      }
      if ((fourcc === "hvc1" || fourcc === "hev1") && childType === "hvcC" && cStart + 13 <= cEnd) {
        const b1 = buf.readUInt8(cStart + 1);
        const profileSpaceIdx = b1 >> 6 & 3;
        const profileSpace = ["", "A", "B", "C"][profileSpaceIdx] || "";
        const tier = (b1 >> 5 & 1) === 1 ? "H" : "L";
        const profileIdc = b1 & 31;
        const compatFlags = buf.readUInt32BE(cStart + 2);
        const compatHex = reverseBits32(compatFlags).toString(16).toUpperCase();
        const levelIdc = buf.readUInt8(cStart + 12);
        const constraintBytes = [];
        for (let i = 0; i < 6; i++) {
          constraintBytes.push(buf.readUInt8(cStart + 6 + i));
        }
        while (constraintBytes.length > 1 && constraintBytes[constraintBytes.length - 1] === 0) {
          constraintBytes.pop();
        }
        const constraintStr = constraintBytes.map((b) => b.toString(16).toUpperCase()).join(".");
        return `${fourcc}.${profileSpace}${profileIdc}.${compatHex}.${tier}${levelIdc}.${constraintStr}`;
      }
      if (fourcc === "av01" && childType === "av1C" && cStart + 4 <= cEnd) {
        const b1 = buf.readUInt8(cStart + 1);
        const b2 = buf.readUInt8(cStart + 2);
        const seqProfile = b1 >> 5 & 7;
        const seqLevelIdx0 = b1 & 31;
        const seqTier0 = (b2 >> 7 & 1) === 1 ? "H" : "M";
        const highBitdepth = (b2 >> 6 & 1) === 1;
        const twelveBit = (b2 >> 5 & 1) === 1;
        const bitDepth = highBitdepth ? twelveBit ? 12 : 10 : 8;
        return `av01.${seqProfile}.${dec2(seqLevelIdx0)}${seqTier0}.${dec2(bitDepth)}`;
      }
      if (fourcc === "vp09" && childType === "vpcC" && cStart + 7 <= cEnd) {
        const profile = buf.readUInt8(cStart + 4);
        const level = buf.readUInt8(cStart + 5);
        const bitDepth = buf.readUInt8(cStart + 6) >> 4 & 15;
        if (bitDepth > 0) {
          return `vp09.${dec2(profile)}.${dec2(level)}.${dec2(bitDepth)}`;
        }
      }
      p += childSize;
    }
  }
  return fourcc.trim();
}
function extractMp4MetadataNative(filePath, fileSize) {
  let fd = null;
  try {
    let parseBoxes2 = function(buf, start, end, depth = 0) {
      if (depth > MAX_PARSE_DEPTH) return;
      let curr = start;
      while (curr + 8 <= end && totalBoxesVisited < MAX_BOX_ITERATIONS) {
        totalBoxesVisited++;
        const size32 = buf.readUInt32BE(curr);
        const type = buf.toString("ascii", curr + 4, curr + 8);
        if (size32 === 1 && curr + 16 > end) break;
        let boxSize = size32 === 1 ? Number(buf.readBigUInt64BE(curr + 8)) : size32;
        const headerLen = size32 === 1 ? 16 : 8;
        if (size32 === 0 || !Number.isSafeInteger(boxSize) || curr + boxSize > end) {
          boxSize = end - curr;
        }
        if (boxSize < headerLen) break;
        const contentStart = curr + headerLen;
        const contentEnd = curr + boxSize;
        if (type === "mvhd") {
          if (contentStart + 1 <= contentEnd) {
            const version = buf.readUInt8(contentStart);
            if (version === 1 && contentStart + 32 <= contentEnd) {
              mvhdTimescale = buf.readUInt32BE(contentStart + 20);
              mvhdDuration = Number(buf.readBigUInt64BE(contentStart + 24));
            } else if (version === 0 && contentStart + 20 <= contentEnd) {
              mvhdTimescale = buf.readUInt32BE(contentStart + 12);
              mvhdDuration = buf.readUInt32BE(contentStart + 16);
            }
          }
        } else if (type === "trak") {
          parseTrak2(buf, contentStart, contentEnd, depth + 1);
        } else if (type === "moov" || type === "mdia" || type === "minf" || type === "stbl") {
          parseBoxes2(buf, contentStart, contentEnd, depth + 1);
        }
        curr += boxSize;
      }
    }, parseTrak2 = function(buf, start, end, baseDepth = 0) {
      let isVideoTrack = false;
      let width = 0;
      let height = 0;
      let timescale = 0;
      let duration = 0;
      let sampleCount = 0;
      let trackCodec;
      function scanTrakNodes(curr, stop, depth) {
        if (depth > MAX_PARSE_DEPTH) return;
        while (curr + 8 <= stop && totalBoxesVisited < MAX_BOX_ITERATIONS) {
          totalBoxesVisited++;
          const size32 = buf.readUInt32BE(curr);
          const type = buf.toString("ascii", curr + 4, curr + 8);
          if (size32 === 1 && curr + 16 > stop) break;
          let boxSize = size32 === 1 ? Number(buf.readBigUInt64BE(curr + 8)) : size32;
          const headerLen = size32 === 1 ? 16 : 8;
          if (size32 === 0 || !Number.isSafeInteger(boxSize) || curr + boxSize > stop) {
            boxSize = stop - curr;
          }
          if (boxSize < headerLen) break;
          const contentStart = curr + headerLen;
          const contentEnd = curr + boxSize;
          if (type === "hdlr") {
            if (contentStart + 12 <= contentEnd) {
              const handlerType = buf.toString("ascii", contentStart + 8, contentStart + 12);
              if (handlerType === "vide") {
                isVideoTrack = true;
              }
            }
          } else if (type === "tkhd") {
            if (contentStart + 1 <= contentEnd) {
              const version = buf.readUInt8(contentStart);
              const widthOffset = version === 1 ? 84 : 76;
              if (contentStart + widthOffset + 8 <= contentEnd) {
                width = buf.readUInt32BE(contentStart + widthOffset) >> 16;
                height = buf.readUInt32BE(contentStart + widthOffset + 4) >> 16;
              }
            }
          } else if (type === "mdhd") {
            if (contentStart + 1 <= contentEnd) {
              const version = buf.readUInt8(contentStart);
              if (version === 1 && contentStart + 32 <= contentEnd) {
                timescale = buf.readUInt32BE(contentStart + 20);
                duration = Number(buf.readBigUInt64BE(contentStart + 24));
              } else if (version === 0 && contentStart + 20 <= contentEnd) {
                timescale = buf.readUInt32BE(contentStart + 12);
                duration = buf.readUInt32BE(contentStart + 16);
              }
            }
          } else if (type === "stsd") {
            if (!trackCodec) {
              trackCodec = parseVideoCodecFromStsd(buf, contentStart, contentEnd);
            }
          } else if (type === "stsz") {
            if (contentStart + 8 <= contentEnd) {
              const count = buf.readUInt32BE(contentStart + 4);
              if (count > 0) sampleCount = count;
            }
          } else if (type === "stts") {
            if (sampleCount === 0 && contentStart + 8 <= contentEnd) {
              const entryCount = buf.readUInt32BE(contentStart + 4);
              let total = 0;
              let entryPos = contentStart + 8;
              const maxEntries = Math.min(entryCount, 5e5);
              for (let i = 0; i < maxEntries && entryPos + 8 <= contentEnd; i++) {
                total += buf.readUInt32BE(entryPos);
                entryPos += 8;
              }
              if (total > 0) sampleCount = total;
            }
          } else if (type === "mdia" || type === "minf" || type === "stbl") {
            scanTrakNodes(contentStart, contentEnd, depth + 1);
          }
          curr += boxSize;
        }
      }
      scanTrakNodes(start, end, baseDepth);
      if (isVideoTrack || width > 0 && height > 0 && videoWidth === 0) {
        if (width > 0) videoWidth = width;
        if (height > 0) videoHeight = height;
        if (timescale > 0) videoTimescale = timescale;
        if (duration > 0) videoDuration = duration;
        if (sampleCount > 0) videoSampleCount = sampleCount;
        if (trackCodec && !videoCodec) videoCodec = trackCodec;
      }
    };
    var parseBoxes = parseBoxes2, parseTrak = parseTrak2;
    fd = import_fs4.default.openSync(filePath, "r");
    let moovBuf = null;
    let moovStartOffset = 0;
    let pos = 0;
    let topBoxes = 0;
    const headerBuf = Buffer.alloc(16);
    while (pos + 8 <= fileSize && topBoxes < MAX_BOX_ITERATIONS) {
      topBoxes++;
      const bytesRead = import_fs4.default.readSync(fd, headerBuf, 0, 8, pos);
      if (bytesRead < 8) break;
      const size32 = headerBuf.readUInt32BE(0);
      const type = headerBuf.toString("ascii", 4, 8);
      let boxSize = BigInt(size32);
      let headerLen = 8;
      if (size32 === 1) {
        const read64 = import_fs4.default.readSync(fd, headerBuf, 8, 8, pos + 8);
        if (read64 < 8) break;
        boxSize = headerBuf.readBigUInt64BE(8);
        headerLen = 16;
      } else if (size32 === 0) {
        boxSize = BigInt(fileSize - pos);
      }
      if (boxSize < BigInt(headerLen)) break;
      if (type === "moov") {
        const moovLen = Number(boxSize);
        if (Number.isSafeInteger(moovLen) && moovLen >= headerLen && moovLen <= 64 * 1024 * 1024) {
          moovBuf = Buffer.alloc(moovLen);
          import_fs4.default.readSync(fd, moovBuf, 0, moovLen, pos);
          moovStartOffset = pos;
        }
        break;
      }
      const nextPos = pos + Number(boxSize);
      if (!Number.isSafeInteger(nextPos) || nextPos <= pos) break;
      pos = nextPos;
    }
    if (!moovBuf && fileSize > 8) {
      const searchSize = Math.min(fileSize, 16 * 1024 * 1024);
      const tailBuf = Buffer.alloc(searchSize);
      const startReadPos = fileSize - searchSize;
      import_fs4.default.readSync(fd, tailBuf, 0, searchSize, startReadPos);
      for (let i = tailBuf.length - 4; i >= 0; i--) {
        if (tailBuf[i] === 109 && tailBuf[i + 1] === 111 && tailBuf[i + 2] === 111 && tailBuf[i + 3] === 118) {
          if (i >= 4) {
            const moovSize32 = tailBuf.readUInt32BE(i - 4);
            const absoluteMoovPos = startReadPos + (i - 4);
            if (moovSize32 > 0 && absoluteMoovPos + moovSize32 <= fileSize) {
              moovBuf = Buffer.alloc(moovSize32);
              import_fs4.default.readSync(fd, moovBuf, 0, moovSize32, absoluteMoovPos);
              moovStartOffset = absoluteMoovPos;
              break;
            }
          }
        }
      }
    }
    import_fs4.default.closeSync(fd);
    fd = null;
    if (!moovBuf) return null;
    let mvhdTimescale = 0;
    let mvhdDuration = 0;
    let videoWidth = 0;
    let videoHeight = 0;
    let videoTimescale = 0;
    let videoDuration = 0;
    let videoSampleCount = 0;
    let videoCodec;
    let totalBoxesVisited = 0;
    parseBoxes2(moovBuf, 0, moovBuf.length);
    let finalDuration;
    if (videoTimescale > 0 && videoDuration > 0) {
      finalDuration = videoDuration / videoTimescale;
    } else if (mvhdTimescale > 0 && mvhdDuration > 0) {
      finalDuration = mvhdDuration / mvhdTimescale;
    }
    let frameRate;
    if (finalDuration && finalDuration > 0 && videoSampleCount > 0) {
      frameRate = Math.round(videoSampleCount / finalDuration * 100) / 100;
    }
    return {
      duration: finalDuration ? Math.round(finalDuration * 100) / 100 : void 0,
      width: videoWidth || void 0,
      height: videoHeight || void 0,
      frameRate,
      videoCodec
    };
  } catch (err) {
    if (fd !== null) {
      try {
        import_fs4.default.closeSync(fd);
      } catch (e) {
      }
    }
    return null;
  }
}
function extractWebmMetadataNative(filePath, fileSize) {
  let fd = null;
  try {
    let readVint2 = function(p) {
      if (p >= buf.length) return null;
      const b0 = buf[p];
      let mask = 128;
      let length = 1;
      while (length <= 8 && (b0 & mask) === 0) {
        mask >>= 1;
        length++;
      }
      if (length > 8) return null;
      let val = b0 & mask - 1;
      for (let i = 1; i < length; i++) {
        if (p + i >= buf.length) return null;
        val = val * 256 + buf[p + i];
      }
      return { value: val, length };
    }, readElementHeader2 = function(p) {
      if (p >= buf.length) return null;
      let idLen = 1;
      const b0 = buf[p];
      if ((b0 & 128) !== 0) idLen = 1;
      else if ((b0 & 64) !== 0) idLen = 2;
      else if ((b0 & 32) !== 0) idLen = 3;
      else if ((b0 & 16) !== 0) idLen = 4;
      else return null;
      if (p + idLen > buf.length) return null;
      let id = 0;
      for (let i = 0; i < idLen; i++) {
        id = id * 256 + buf[p + i];
      }
      const vint = readVint2(p + idLen);
      if (!vint) return null;
      return {
        id,
        idLen,
        dataLen: vint.value,
        headerLen: idLen + vint.length
      };
    }, parseEbml2 = function(start, end, depth = 0) {
      if (depth > MAX_PARSE_DEPTH) return;
      let p = start;
      while (p < end && elementsVisited < MAX_EBML_ELEMENTS) {
        elementsVisited++;
        const header = readElementHeader2(p);
        if (!header || header.headerLen <= 0 || header.dataLen < 0) break;
        const elemEnd = p + header.headerLen + header.dataLen;
        if (!Number.isSafeInteger(elemEnd) || elemEnd <= p) break;
        if (header.id === 408125543 || header.id === 374648427 || header.id === 174 || header.id === 224) {
          parseEbml2(p + header.headerLen, Math.min(elemEnd, end), depth + 1);
        } else if (header.id === 2352003) {
          const dataStart = p + header.headerLen;
          if (header.dataLen === 4 && dataStart + 4 <= buf.length) {
            defaultDurationNs = buf.readUInt32BE(dataStart);
          } else if (header.dataLen === 8 && dataStart + 8 <= buf.length) {
            defaultDurationNs = Number(buf.readBigUInt64BE(dataStart));
          }
        } else if (header.id === 176) {
          const dataStart = p + header.headerLen;
          if (header.dataLen === 2 && dataStart + 2 <= buf.length) width = buf.readUInt16BE(dataStart);
          else if (header.dataLen === 4 && dataStart + 4 <= buf.length) width = buf.readUInt32BE(dataStart);
        } else if (header.id === 186) {
          const dataStart = p + header.headerLen;
          if (header.dataLen === 2 && dataStart + 2 <= buf.length) height = buf.readUInt16BE(dataStart);
          else if (header.dataLen === 4 && dataStart + 4 <= buf.length) height = buf.readUInt32BE(dataStart);
        }
        p = elemEnd;
      }
    };
    var readVint = readVint2, readElementHeader = readElementHeader2, parseEbml = parseEbml2;
    fd = import_fs4.default.openSync(filePath, "r");
    const readSize = Math.min(fileSize, 4 * 1024 * 1024);
    const buf = Buffer.alloc(readSize);
    import_fs4.default.readSync(fd, buf, 0, readSize, 0);
    import_fs4.default.closeSync(fd);
    fd = null;
    let defaultDurationNs;
    let width;
    let height;
    let elementsVisited = 0;
    parseEbml2(0, buf.length);
    let frameRate;
    if (defaultDurationNs && defaultDurationNs > 0) {
      frameRate = Math.round(1e9 / defaultDurationNs * 100) / 100;
    }
    return {
      width,
      height,
      frameRate
    };
  } catch (err) {
    if (fd !== null) {
      try {
        import_fs4.default.closeSync(fd);
      } catch (e) {
      }
    }
    return null;
  }
}
function extractAviMetadataNative(filePath) {
  let fd = null;
  try {
    fd = import_fs4.default.openSync(filePath, "r");
    const buf = Buffer.alloc(64 * 1024);
    const bytesRead = import_fs4.default.readSync(fd, buf, 0, buf.length, 0);
    import_fs4.default.closeSync(fd);
    fd = null;
    if (bytesRead < 56) return null;
    const riffType = buf.toString("ascii", 0, 4);
    const aviType = buf.toString("ascii", 8, 12);
    if (riffType !== "RIFF" || aviType !== "AVI ") return null;
    let microSecPerFrame = 0;
    let totalFrames = 0;
    let width = 0;
    let height = 0;
    for (let i = 12; i < bytesRead - 40; i++) {
      if (buf.toString("ascii", i, i + 4) === "avih") {
        const content = i + 8;
        microSecPerFrame = buf.readUInt32LE(content);
        totalFrames = buf.readUInt32LE(content + 16);
        width = buf.readUInt32LE(content + 32);
        height = buf.readUInt32LE(content + 36);
        break;
      }
    }
    let frameRate;
    if (microSecPerFrame > 0) {
      frameRate = Math.round(1e6 / microSecPerFrame * 100) / 100;
    }
    let duration;
    if (frameRate && totalFrames > 0) {
      duration = Math.round(totalFrames / frameRate * 100) / 100;
    }
    return {
      duration,
      width: width || void 0,
      height: height || void 0,
      frameRate
    };
  } catch (err) {
    if (fd !== null) {
      try {
        import_fs4.default.closeSync(fd);
      } catch (e) {
      }
    }
    return null;
  }
}

// electron/main.ts
import_electron3.protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: "media",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);
var isDev = !import_electron3.app.isPackaged && process.env.NODE_ENV !== "production";
var sessionAllowedVideoPaths = /* @__PURE__ */ new Set();
function getThumbnailsDir2() {
  return import_path5.default.join(import_electron3.app.getPath("userData"), "thumbnails");
}
function isAuthorizedVideoPath(filePath) {
  const norm = normalizeComparablePath(filePath);
  return sessionAllowedVideoPaths.has(norm) || isRegisteredMoviePath(filePath);
}
function handleSecureIpc(channel, handler) {
  import_electron3.ipcMain.handle(channel, async (event, ...args) => {
    assertValidIpcSender(event, isDev);
    return handler(event, ...args);
  });
}
var mainWindow = null;
var THEME_WINDOW_COLORS = {
  dark: {
    backgroundColor: "#0b0f19",
    overlayColor: "#090d16",
    symbolColor: "#94a3b8"
  },
  light: {
    backgroundColor: "#f8fafc",
    overlayColor: "#f1f5f9",
    symbolColor: "#475569"
  }
};
function resolveIsDarkTheme(themeSetting) {
  if (themeSetting === "light") return false;
  if (themeSetting === "auto") return import_electron3.nativeTheme.shouldUseDarkColors;
  return true;
}
function applyWindowTheme(themeSetting) {
  const effectiveSetting = themeSetting || "dark";
  import_electron3.nativeTheme.themeSource = effectiveSetting === "auto" ? "system" : effectiveSetting;
  const isDark = resolveIsDarkTheme(effectiveSetting);
  const colors = isDark ? THEME_WINDOW_COLORS.dark : THEME_WINDOW_COLORS.light;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.setBackgroundColor(colors.backgroundColor);
    } catch {
    }
    if (typeof mainWindow.setTitleBarOverlay === "function") {
      try {
        mainWindow.setTitleBarOverlay({
          color: colors.overlayColor,
          symbolColor: colors.symbolColor,
          height: 36
        });
      } catch {
      }
    }
  }
}
function createWindow() {
  const iconPath = import_path5.default.join(__dirname, "../build/icon.png");
  const winIcon = import_fs5.default.existsSync(iconPath) ? iconPath : void 0;
  const initialSettings = getAppSettings();
  const initialTheme = initialSettings?.theme || "dark";
  import_electron3.nativeTheme.themeSource = initialTheme === "auto" ? "system" : initialTheme;
  const initialColors = resolveIsDarkTheme(initialTheme) ? THEME_WINDOW_COLORS.dark : THEME_WINDOW_COLORS.light;
  mainWindow = new import_electron3.BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    title: "movieAlbum",
    icon: winIcon,
    backgroundColor: initialColors.backgroundColor,
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: initialColors.overlayColor,
      symbolColor: initialColors.symbolColor,
      height: 36
    },
    autoHideMenuBar: true,
    webPreferences: {
      preload: import_path5.default.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      sandbox: true
    }
  });
  mainWindow.setMenu(null);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, navigationUrl) => {
    if (!isAllowedAppUrl(navigationUrl, isDev)) {
      console.warn("Blocked unauthorized navigation:", navigationUrl);
      event.preventDefault();
    }
  });
  mainWindow.webContents.on("will-redirect", (event, redirectUrl) => {
    if (!isAllowedAppUrl(redirectUrl, isDev)) {
      console.warn("Blocked unauthorized redirect:", redirectUrl);
      event.preventDefault();
    }
  });
  if (isDev) {
    mainWindow.loadURL("http://localhost:3000");
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadURL("app://localhost/");
  }
}
function registerCspHeaders() {
  const cspHeader = buildCspHeader(isDev);
  const urlPatterns = isDev ? ["http://localhost:3000/*", "app://localhost/*"] : ["app://localhost/*"];
  import_electron3.session.defaultSession.webRequest.onHeadersReceived(
    { urls: urlPatterns },
    (details, callback) => {
      const responseHeaders = { ...details.responseHeaders || {} };
      responseHeaders["Content-Security-Policy"] = [cspHeader];
      responseHeaders["X-Content-Type-Options"] = ["nosniff"];
      callback({ responseHeaders });
    }
  );
}
function registerAppProtocol() {
  const outDir = import_path5.default.resolve(__dirname, "../out");
  const cspHeader = buildCspHeader(isDev);
  import_electron3.protocol.handle("app", async (request) => {
    try {
      const reqUrl = new URL(request.url);
      if (reqUrl.hostname !== "localhost") {
        return new Response("Forbidden", { status: 403 });
      }
      const decodedPathname = decodeURIComponent(reqUrl.pathname);
      if (decodedPathname.includes("\0")) {
        return new Response("Forbidden", { status: 403 });
      }
      const trimmedRel = decodedPathname.replace(/^[/\\]+/, "");
      const relativePath = trimmedRel === "" ? "index.html" : trimmedRel;
      let filePath = import_path5.default.resolve(outDir, relativePath);
      if (!isPathInsideDir(filePath, outDir)) {
        return new Response("Forbidden", { status: 403 });
      }
      if (!import_fs5.default.existsSync(filePath)) {
        if (import_fs5.default.existsSync(filePath + ".html")) {
          filePath = filePath + ".html";
        } else if (import_fs5.default.existsSync(import_path5.default.join(filePath, "index.html"))) {
          filePath = import_path5.default.join(filePath, "index.html");
        } else {
          filePath = import_path5.default.join(outDir, "index.html");
        }
      } else if (import_fs5.default.statSync(filePath).isDirectory()) {
        const indexPath = import_path5.default.join(filePath, "index.html");
        if (import_fs5.default.existsSync(indexPath)) {
          filePath = indexPath;
        }
      }
      if (!isPathInsideDir(filePath, outDir) || !import_fs5.default.existsSync(filePath) || !import_fs5.default.statSync(filePath).isFile()) {
        return new Response("Not Found", { status: 404 });
      }
      const upstream = await import_electron3.net.fetch(import_url.default.pathToFileURL(filePath).toString());
      const headers = new Headers(upstream.headers);
      headers.set("X-Content-Type-Options", "nosniff");
      if (import_path5.default.extname(filePath).toLowerCase() === ".html") {
        headers.set("Content-Security-Policy", cspHeader);
      }
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers
      });
    } catch (error) {
      console.error("Failed to handle app protocol:", error);
      return new Response("Not Found", { status: 404 });
    }
  });
}
var MIME_TYPES = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".ogv": "video/ogg",
  ".ogg": "video/ogg",
  ".mov": "video/quicktime",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".wmv": "video/x-ms-wmv",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif"
};
function registerMediaProtocol() {
  const allowedOrigin = getAllowedAppOrigin(isDev);
  import_electron3.protocol.handle("media", (request) => {
    try {
      const rawUrl = request.url.replace(/^media:\/\/(local\/)?/, "");
      const cleanUrl = rawUrl.split("?")[0].split("#")[0];
      let decodedPath = decodeURIComponent(cleanUrl);
      if (process.platform === "win32") {
        if (/^\/[a-zA-Z]:/.test(decodedPath)) {
          decodedPath = decodedPath.slice(1);
        }
      }
      if (!decodedPath || decodedPath.includes("\0") || isUncOrDevicePath(decodedPath) || !import_path5.default.isAbsolute(decodedPath)) {
        return new Response("Forbidden", { status: 403 });
      }
      const normalizedPath = import_path5.default.resolve(decodedPath);
      const ext = import_path5.default.extname(normalizedPath).toLowerCase();
      const thumbDir = getThumbnailsDir2();
      const isAllowedThumbnail = ALLOWED_THUMBNAIL_EXTENSIONS.has(ext) && isPathInsideDir(normalizedPath, thumbDir);
      const isAllowedVideo = validateExistingVideoFilePath(normalizedPath) !== null && isAuthorizedVideoPath(normalizedPath);
      if (!isAllowedThumbnail && !isAllowedVideo) {
        return new Response("Forbidden", { status: 403 });
      }
      if (!import_fs5.default.existsSync(normalizedPath)) {
        return new Response("Media Not Found", { status: 404 });
      }
      const stats = import_fs5.default.statSync(normalizedPath);
      if (!stats.isFile()) {
        return new Response("Forbidden", { status: 403 });
      }
      const contentType = MIME_TYPES[ext] || "application/octet-stream";
      const rangeHeader = request.headers.get("range");
      const baseHeaders = {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
        "Access-Control-Allow-Origin": allowedOrigin,
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "Range",
        "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges",
        Vary: "Origin"
      };
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: baseHeaders
        });
      }
      if (!rangeHeader) {
        const stream = import_fs5.default.createReadStream(normalizedPath);
        return new Response(import_stream.Readable.toWeb(stream), {
          status: 200,
          headers: {
            ...baseHeaders,
            "Content-Length": stats.size.toString()
          }
        });
      }
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (!match) {
        return new Response("Invalid Range", { status: 416 });
      }
      const start = parseInt(match[1], 10);
      const end = match[2] ? parseInt(match[2], 10) : stats.size - 1;
      if (start >= stats.size || end >= stats.size || start > end) {
        return new Response("Requested Range Not Satisfiable", {
          status: 416,
          headers: {
            "Content-Range": `bytes */${stats.size}`
          }
        });
      }
      const chunkSize = end - start + 1;
      const fileStream = import_fs5.default.createReadStream(normalizedPath, { start, end });
      return new Response(import_stream.Readable.toWeb(fileStream), {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Length": chunkSize.toString(),
          "Content-Range": `bytes ${start}-${end}/${stats.size}`
        }
      });
    } catch (error) {
      console.error("Failed to handle media file protocol:", error);
      return new Response("Internal Server Error", { status: 500 });
    }
  });
}
async function generateThumbnailWithFFmpeg(filePath, targetTimeInput) {
  const validPath = validateExistingVideoFilePath(filePath);
  const ffmpegBin = getFFmpegPath();
  if (!validPath || !ffmpegBin) {
    return null;
  }
  const ffmpegInput = toFFmpegFileInput(validPath);
  const meta = await extractVideoMetadata(validPath);
  const duration = meta?.duration || null;
  let targetTime = targetTimeInput;
  if (targetTime === void 0 || targetTime === null || isNaN(targetTime)) {
    targetTime = duration && duration > 0 ? duration * 0.5 : 0;
  }
  return new Promise(async (resolve) => {
    const thumbDir = getThumbnailsDir2();
    if (!import_fs5.default.existsSync(thumbDir)) {
      import_fs5.default.mkdirSync(thumbDir, { recursive: true });
    }
    const filename = `thumb_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.png`;
    const fullPath = import_path5.default.join(thumbDir, filename);
    const execFFmpeg = (args) => {
      return new Promise((res) => {
        (0, import_child_process2.execFile)(ffmpegBin, args, { timeout: 15e3 }, (err) => {
          if (!err && import_fs5.default.existsSync(fullPath)) {
            res(true);
          } else {
            res(false);
          }
        });
      });
    };
    const ffmpegArgs = ["-y", "-protocol_whitelist", "file"];
    if (targetTime <= 3) {
      ffmpegArgs.push("-ss", Math.max(0, targetTime).toFixed(3), "-i", ffmpegInput);
    } else {
      const fastSeek = (targetTime - 3).toFixed(3);
      ffmpegArgs.push("-ss", fastSeek, "-i", ffmpegInput, "-ss", "3.000");
    }
    ffmpegArgs.push(
      "-vframes",
      "1",
      "-vf",
      "scale=720:405:force_original_aspect_ratio=decrease,pad=720:405:(ow-iw)/2:(oh-ih)/2",
      fullPath
    );
    const success = await execFFmpeg(ffmpegArgs);
    if (success) {
      resolve({ imagePath: fullPath, duration, targetTime });
      return;
    }
    const fallbackDirectArgs = [
      "-y",
      "-protocol_whitelist",
      "file",
      "-ss",
      Math.max(0, targetTime).toFixed(3),
      "-i",
      ffmpegInput,
      "-vframes",
      "1",
      "-vf",
      "scale=720:405:force_original_aspect_ratio=decrease,pad=720:405:(ow-iw)/2:(oh-ih)/2",
      fullPath
    ];
    if (await execFFmpeg(fallbackDirectArgs)) {
      resolve({ imagePath: fullPath, duration, targetTime });
      return;
    }
    if (targetTime > 0.5) {
      const fallbackEarlier = Math.max(0, targetTime - 0.8);
      const fallbackEarlierArgs = [
        "-y",
        "-protocol_whitelist",
        "file",
        "-ss",
        fallbackEarlier.toFixed(3),
        "-i",
        ffmpegInput,
        "-vframes",
        "1",
        "-vf",
        "scale=720:405:force_original_aspect_ratio=decrease,pad=720:405:(ow-iw)/2:(oh-ih)/2",
        fullPath
      ];
      if (await execFFmpeg(fallbackEarlierArgs)) {
        resolve({ imagePath: fullPath, duration, targetTime: fallbackEarlier });
        return;
      }
    }
    console.error("FFmpeg thumbnail generation failed after fallbacks for:", validPath, "at targetTime:", targetTime);
    resolve(null);
  });
}
var TIMELINE_RATIOS = [0.08, 0.2, 0.32, 0.46, 0.58, 0.7, 0.82, 0.94];
async function generateTimelineThumbnailWithFFmpeg(filePath, durationInput, widthInput, heightInput) {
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
  const thumbDir = getThumbnailsDir2();
  if (!import_fs5.default.existsSync(thumbDir)) {
    import_fs5.default.mkdirSync(thumbDir, { recursive: true });
  }
  const filename = `timeline_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.png`;
  const fullPath = import_path5.default.join(thumbDir, filename);
  const buildFilterComplex = (portrait) => {
    const cellWidth = portrait ? 90 : 180;
    const scales = TIMELINE_RATIOS.map(
      (_, i) => `[${i}:v]scale=${cellWidth}:-1,setsar=1[v${i}]`
    ).join(";");
    if (portrait) {
      return `${scales};[v0][v1][v2][v3][v4][v5][v6][v7]hstack=inputs=8[out]`;
    }
    return `${scales};[v0][v1][v2][v3]hstack=inputs=4[r0];[v4][v5][v6][v7]hstack=inputs=4[r1];[r0][r1]vstack=inputs=2[out]`;
  };
  const filterComplex = buildFilterComplex(isPortrait);
  const runFFmpegTimeline = (timestamps) => {
    return new Promise((res) => {
      const args = ["-y"];
      for (const t of timestamps) {
        args.push("-protocol_whitelist", "file", "-ss", Math.max(0, t).toFixed(3), "-i", ffmpegInput);
      }
      args.push(
        "-filter_complex",
        filterComplex,
        "-map",
        "[out]",
        "-frames:v",
        "1",
        fullPath
      );
      (0, import_child_process2.execFile)(ffmpegBin, args, { timeout: 3e4 }, (err) => {
        if (!err && import_fs5.default.existsSync(fullPath)) {
          res(true);
        } else {
          res(false);
        }
      });
    });
  };
  const validDur = duration && duration > 0 ? duration : 0;
  const primaryTimes = TIMELINE_RATIOS.map((r) => validDur > 0 ? validDur * r : 0);
  if (await runFFmpegTimeline(primaryTimes)) {
    return { imagePath: fullPath, duration, width, height };
  }
  if (validDur > 0.5) {
    const safeDur = Math.max(0.1, validDur - 0.8);
    const fallbackTimes = TIMELINE_RATIOS.map((r) => Math.max(0, safeDur * r * 0.9));
    if (await runFFmpegTimeline(fallbackTimes)) {
      return { imagePath: fullPath, duration, width, height };
    }
  }
  if (validDur > 0) {
    const zeroTimes = TIMELINE_RATIOS.map(() => 0);
    if (await runFFmpegTimeline(zeroTimes)) {
      return { imagePath: fullPath, duration, width, height };
    }
  }
  console.error("FFmpeg timeline thumbnail generation failed for:", filePath);
  return null;
}
import_electron3.app.whenReady().then(() => {
  import_electron3.Menu.setApplicationMenu(null);
  registerCspHeaders();
  registerAppProtocol();
  registerMediaProtocol();
  initDatabase();
  createWindow();
  import_electron3.nativeTheme.on("updated", () => {
    const currentSettings = getAppSettings();
    if (currentSettings?.theme === "auto") {
      applyWindowTheme("auto");
    }
  });
  setTimeout(() => {
    cleanOrphanThumbnails().catch((err) => {
      console.error("Failed to clean orphan thumbnails:", err);
    });
  }, 3e3);
  import_electron3.app.on("activate", () => {
    if (import_electron3.BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
import_electron3.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") import_electron3.app.quit();
});
import_electron3.ipcMain.on("app:registerDroppedFile", (event, filePath) => {
  try {
    assertValidIpcSender(event, isDev);
    const validPath = validateExistingVideoFilePath(filePath);
    if (validPath) {
      sessionAllowedVideoPaths.add(normalizeComparablePath(validPath));
      event.returnValue = true;
      return;
    }
  } catch (err) {
    console.warn("Rejected dropped file registration:", err);
  }
  event.returnValue = false;
});
handleSecureIpc("settings:get", async () => getAppSettings());
handleSecureIpc("settings:save", async (_, input) => {
  const saved = saveAppSettings(input);
  applyWindowTheme(saved.theme);
  return saved;
});
handleSecureIpc("databases:getState", async () => getDatabaseState());
handleSecureIpc("databases:switch", async (_, id) => {
  const res = switchDatabase(id);
  applyWindowTheme(res.settings.theme);
  return res;
});
handleSecureIpc("databases:create", async (_, name) => {
  const res = createDatabase(name);
  applyWindowTheme(res.settings.theme);
  return res;
});
handleSecureIpc("databases:duplicate", async (_, name) => {
  const res = duplicateDatabase(name);
  applyWindowTheme(res.settings.theme);
  return res;
});
handleSecureIpc("databases:delete", async (_, id) => {
  const res = deleteDatabase(id);
  applyWindowTheme(res.settings.theme);
  return res;
});
handleSecureIpc("movies:getAll", async () => getAllMovies());
handleSecureIpc("movies:getById", async (_, id) => getMovieById(id));
handleSecureIpc("movies:getByPath", async (_, filePath) => getMovieByFilePath(filePath));
handleSecureIpc("movies:add", async (_, movie) => {
  if (!movie || typeof movie !== "object") {
    throw new Error("INVALID_MOVIE_INPUT");
  }
  const validPath = validateVideoFilePathSyntax(movie.file_path);
  if (!validPath || !isAuthorizedVideoPath(validPath)) {
    throw new Error("UNAUTHORIZED_MOVIE_PATH");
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
      console.error("Failed to auto-generate timeline image on movies:add:", err);
    }
  }
  return addMovie(movieCopy);
});
handleSecureIpc("movies:update", async (_, movie) => {
  if (!movie || typeof movie !== "object") {
    throw new Error("INVALID_MOVIE_INPUT");
  }
  if (movie.file_path !== void 0) {
    const validPath = validateVideoFilePathSyntax(movie.file_path);
    if (!validPath || !isAuthorizedVideoPath(validPath)) {
      throw new Error("UNAUTHORIZED_MOVIE_PATH");
    }
  }
  return updateMovie(movie);
});
handleSecureIpc("movies:delete", async (_, id) => deleteMovie(id));
handleSecureIpc(
  "movies:updateRating",
  async (_, payload) => updateMovieRating(payload?.id, payload?.rating)
);
handleSecureIpc("movies:extractMetadata", async (_, filePath) => {
  const validPath = validateExistingVideoFilePath(filePath);
  if (!validPath || !isAuthorizedVideoPath(validPath)) {
    return null;
  }
  return extractVideoMetadata(validPath);
});
handleSecureIpc("keyItems:getAll", async (_, field) => getKeyItemGroups(field));
handleSecureIpc(
  "keyItems:updateRating",
  async (_, payload) => updateKeyItemRating(payload?.key_signature, payload?.rating)
);
handleSecureIpc(
  "keyItems:updateDetails",
  async (_, input) => updateKeyItemDetails(input)
);
handleSecureIpc("app:resetData", async () => {
  const reset = resetAllData();
  applyWindowTheme(reset.theme);
  return reset;
});
handleSecureIpc("app:openMoviePlayer", async (_, filePath) => {
  try {
    const validSyntaxPath = validateVideoFilePathSyntax(filePath);
    if (!validSyntaxPath || !isAuthorizedVideoPath(validSyntaxPath)) {
      return { success: false, code: "LAUNCH_FAILED", error: "INVALID_VIDEO_PATH" };
    }
    if (!import_fs5.default.existsSync(validSyntaxPath)) {
      return { success: false, code: "FILE_NOT_FOUND" };
    }
    const stat = import_fs5.default.statSync(validSyntaxPath);
    if (!stat.isFile()) {
      return { success: false, code: "LAUNCH_FAILED", error: "NOT_A_FILE" };
    }
    const errorMsg = await import_electron3.shell.openPath(validSyntaxPath);
    if (errorMsg) {
      return { success: false, code: "LAUNCH_FAILED", error: errorMsg };
    }
    return { success: true };
  } catch (err) {
    return { success: false, code: "LAUNCH_FAILED", error: err?.message };
  }
});
handleSecureIpc("app:checkFileExists", async (_, filePath) => {
  try {
    if (typeof filePath !== "string" || !filePath || filePath.includes("\0") || isUncOrDevicePath(filePath) || !import_path5.default.isAbsolute(filePath)) {
      return false;
    }
    const resolved = import_path5.default.resolve(filePath);
    const thumbDir = getThumbnailsDir2();
    const isAllowedThumb = ALLOWED_THUMBNAIL_EXTENSIONS.has(import_path5.default.extname(resolved).toLowerCase()) && isPathInsideDir(resolved, thumbDir);
    const isAllowedVideo = validateVideoFilePathSyntax(resolved) !== null && isAuthorizedVideoPath(resolved);
    if (!isAllowedThumb && !isAllowedVideo) {
      return false;
    }
    return import_fs5.default.existsSync(resolved) && import_fs5.default.statSync(resolved).isFile();
  } catch {
    return false;
  }
});
handleSecureIpc("app:saveSummaryImage", async (_, base64Data) => {
  try {
    const { buffer, ext } = validateAndDecodeSummaryImage(base64Data);
    const thumbDir = getThumbnailsDir2();
    if (!import_fs5.default.existsSync(thumbDir)) {
      import_fs5.default.mkdirSync(thumbDir, { recursive: true });
    }
    const filename = `thumb_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${ext}`;
    const fullPath = import_path5.default.resolve(thumbDir, filename);
    if (!isPathInsideDir(fullPath, thumbDir)) {
      throw new Error("INVALID_THUMBNAIL_PATH");
    }
    import_fs5.default.writeFileSync(fullPath, buffer);
    return fullPath;
  } catch (err) {
    console.error("Failed to save summary image:", err);
    throw new Error("SAVE_SUMMARY_FAILED");
  }
});
handleSecureIpc(
  "app:generateThumbnail",
  async (_, payload) => {
    const validPath = validateExistingVideoFilePath(payload?.filePath);
    if (!validPath || !isAuthorizedVideoPath(validPath)) {
      return null;
    }
    return generateThumbnailWithFFmpeg(validPath, payload?.targetTime);
  }
);
handleSecureIpc(
  "app:generateTimelineThumbnail",
  async (_, payload) => {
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
handleSecureIpc("app:cleanThumbnails", async () => {
  return cleanOrphanThumbnails();
});
handleSecureIpc("app:openExternal", async (_, targetUrl) => {
  try {
    const safeUrl = validateExternalUrl(targetUrl);
    if (safeUrl) {
      await import_electron3.shell.openExternal(safeUrl);
      return true;
    }
    return false;
  } catch (err) {
    console.error("Failed to open external URL:", err);
    return false;
  }
});
handleSecureIpc("app:getFFmpegLicense", async () => {
  try {
    const candidatePaths = [
      import_path5.default.join(process.resourcesPath, "../LICENSE-FFMPEG.txt"),
      import_path5.default.join(process.resourcesPath, "app.asar.unpacked", "node_modules", "ffmpeg-static", "ffmpeg.exe.LICENSE"),
      import_path5.default.join(__dirname, "../licenses/LICENSE-FFMPEG.txt"),
      import_path5.default.join(__dirname, "../node_modules/ffmpeg-static/ffmpeg.exe.LICENSE"),
      import_path5.default.join(process.cwd(), "licenses/LICENSE-FFMPEG.txt"),
      import_path5.default.join(process.cwd(), "node_modules/ffmpeg-static/ffmpeg.exe.LICENSE")
    ];
    for (const p of candidatePaths) {
      if (import_fs5.default.existsSync(p)) {
        return import_fs5.default.readFileSync(p, "utf-8");
      }
    }
    return "GNU General Public License v3.0\n\nPlease refer to https://www.gnu.org/licenses/gpl-3.0.html for full license details.";
  } catch (err) {
    console.error("Failed to read FFmpeg license:", err);
    return "GNU General Public License v3.0\n\nPlease refer to https://www.gnu.org/licenses/gpl-3.0.html";
  }
});
handleSecureIpc("app:getThirdPartyLicenses", async () => {
  try {
    const candidatePaths = [
      import_path5.default.join(process.resourcesPath, "../THIRD_PARTY_LICENSES.txt"),
      import_path5.default.join(__dirname, "../licenses/THIRD_PARTY_LICENSES.txt"),
      import_path5.default.join(process.cwd(), "licenses/THIRD_PARTY_LICENSES.txt")
    ];
    for (const p of candidatePaths) {
      if (import_fs5.default.existsSync(p)) {
        return import_fs5.default.readFileSync(p, "utf-8");
      }
    }
    return "Third-Party Licenses file not found.";
  } catch (err) {
    console.error("Failed to read Third-Party licenses:", err);
    return "Failed to load Third-Party licenses.";
  }
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  generateThumbnailWithFFmpeg,
  generateTimelineThumbnailWithFFmpeg
});
