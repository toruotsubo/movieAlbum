import {
  Movie,
  AppSettings,
  ALL_BASE_FIELDS,
  KeyItemGroup,
  GroupingFieldId,
  GROUPING_FIELD_IDS,
} from './types';

export function formatMediaUrl(
  filePath: string | null | undefined,
  cacheBust: boolean = true
): string {
  if (!filePath) return '';
  if (filePath.startsWith('data:') || filePath.startsWith('http://') || filePath.startsWith('https://')) {
    return filePath;
  }

  // Remove existing media:// prefix and query params if any
  let cleanPath = filePath.replace(/^media:\/\/(local\/)?/, '').split('?')[0].split('#')[0];

  // Convert Windows backslashes \ to /
  let normalized = cleanPath.replace(/\\/g, '/');

  // Ensure Windows drive letter starts with / e.g. /F:/path/to/file
  if (/^[a-zA-Z]:/.test(normalized)) {
    normalized = '/' + normalized;
  }

  const segments = normalized.split('/');
  const encodedSegments = segments.map((seg) => {
    // Preserve Windows drive letter colon e.g. F:
    if (/^[a-zA-Z]:$/.test(seg)) {
      return seg;
    }
    return encodeURIComponent(seg);
  });

  // Use media://local/... format to prevent Chromium from stripping drive letter colons
  const url = `media://local${encodedSegments.join('/')}`;

  if (cacheBust) {
    return `${url}?v=${Date.now()}`;
  }

  return url;
}

export function getSplitValues(val: any): string[] {
  if (val === null || val === undefined || val === '') {
    return ['-'];
  }
  const str = String(val);
  const parts = Array.from(
    new Set(
      str
        .split(/[,|、|，]/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  return parts.length > 0 ? parts : ['-'];
}

export function formatReleaseDate(year?: number | null, dateStr?: string | null, language: string = 'ja'): string {
  if (!year && !dateStr) return '-';

  const isEn = language === 'en';
  let yearPart = '';
  if (year) {
    yearPart = isEn ? `${year}` : `${year}年`;
  }

  let datePart = '';
  if (dateStr) {
    const trimmed = dateStr.trim();
    const match = trimmed.match(/^(\d{1,2})[-/](\d{1,2})$/);
    if (match) {
      const month = match[1].padStart(2, '0');
      const day = match[2].padStart(2, '0');
      datePart = isEn ? `${month}-${day}` : `${month}月${day}日`;
    } else {
      datePart = trimmed;
    }
  }

  if (yearPart && datePart) {
    return isEn ? `${yearPart}-${datePart}` : `${yearPart}${datePart}`;
  }

  return yearPart || datePart || '-';
}

export function getKanaForCast(
  cast: string | null | undefined,
  castKana: string | null | undefined,
  targetCastVal: string
): string | null {
  if (!cast || !castKana) return null;

  const castSplits = cast.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean);
  const kanaSplits = castKana.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean);

  if (castSplits.length === 0 || kanaSplits.length === 0) return null;

  const idx = castSplits.findIndex((c) => c === targetCastVal.trim());
  if (idx !== -1) {
    if (idx < kanaSplits.length) {
      return kanaSplits[idx];
    } else {
      // 名前の数に名前ふりがなが足りないときは、直前のふりがな（末尾のふりがな）を使う
      return kanaSplits[kanaSplits.length - 1];
    }
  }

  return null;
}

export const INLINE_PLAYBACK_EXTENSIONS = new Set(['mp4', 'm4v', 'webm', 'ogv', 'ogg']);

/**
 * Ratios used by electron/main.ts to generate the 8-point timeline composite screenshot.
 */
export const TIMELINE_RATIOS = [0.08, 0.20, 0.32, 0.46, 0.58, 0.70, 0.82, 0.94] as const;

export const VIDEO_EXTENSIONS = new Set([
  'mp4', 'm4v', 'mkv', 'avi', 'wmv', 'mov', 'flv', 'webm',
  'mpg', 'mpeg', 'm2v', '3gp', '3g2', 'ts', 'mts', 'm2ts',
  'vob', 'ogv', 'ogg', 'rm', 'rmvb', 'asf', 'divx', 'f4v'
]);

export function isVideoFile(fileNameOrPath: string | null | undefined, mimeType?: string): boolean {
  if (mimeType && mimeType.startsWith('video/')) {
    return true;
  }
  if (!fileNameOrPath) return false;
  const ext = fileNameOrPath.split('.').pop()?.toLowerCase() || '';
  return VIDEO_EXTENSIONS.has(ext);
}

export function isUnsupportedInlinePlayback(filePath: string | null | undefined): boolean {
  if (!filePath) return false;
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  return !INLINE_PLAYBACK_EXTENSIONS.has(ext);
}

const KNOWN_UNSUPPORTED_VIDEO_CODECS = new Set([
  'mp4v', 'mpeg4', 'xvid', 'divx', 'dx50', 'mp42', 'mp43',
  'mjpeg', 'mjpg', 'jpeg', 'dmb1',
  'prores', 'apch', 'apcn', 'apcs', 'apco', 'ap4h', 'ap4x',
  'mpeg1video', 'mpeg2video', 'mp2v', 'mpg2', 'm2v1', 'hdv1', 'hdv2', 'hdv3',
  'h263', 's263', 'h261',
  'wmv1', 'wmv2', 'wmv3', 'vc1', 'wvc1',
  'flv1', 'rv40', 'dnxhd', 'avdn', 'svq3', 'rpza',
  'dvh1', 'dvhe', 'dvc ', 'dvcp', 'dvpp',
]);

const INLINE_MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  ogg: 'video/ogg',
};

/**
 * Pre-check whether a video codec in an otherwise inline-playable container (e.g. .mp4)
 * is unsupported by the current Chromium/Electron <video> element.
 * Returns true only when the codec is known to be unsupported; returns false when unknown
 * or playable so runtime detection can handle edge cases safely.
 */
export function isCodecUnsupportedInBrowser(
  filePath: string | null | undefined,
  videoCodec: string | null | undefined
): boolean {
  if (!filePath || !videoCodec) return false;
  if (isUnsupportedInlinePlayback(filePath)) return true;

  const trimmed = videoCodec.trim();
  if (!trimmed) return false;

  const lower = trimmed.toLowerCase();
  const baseCodec = lower.split('.')[0];
  if (KNOWN_UNSUPPORTED_VIDEO_CODECS.has(lower) || KNOWN_UNSUPPORTED_VIDEO_CODECS.has(baseCodec)) {
    return true;
  }

  if (typeof document === 'undefined') return false;

  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const mime = INLINE_MIME_BY_EXT[ext];
  if (!mime) return false;

  const testVideo = document.createElement('video');
  if (typeof testVideo.canPlayType !== 'function') return false;

  const canPlayAny = (candidates: string[]) =>
    candidates.some((c) => testVideo.canPlayType(`${mime}; codecs="${c}"`) !== '');

  // Full RFC 6381 codec string (e.g. avc1.640028, hvc1.1.6.L93.B0, av01.0.08M.08, vp09.00.41.08)
  if (trimmed.includes('.')) {
    return !canPlayAny([trimmed]);
  }

  // Fallback for bare FourCC or FFmpeg codec names without profile/level suffix
  if (lower === 'hevc' || lower === 'hvc1' || lower === 'hev1') {
    return !canPlayAny(['hvc1.1.6.L93.B0', 'hev1.1.6.L93.B0']);
  }
  if (lower === 'h264' || lower === 'avc1' || lower === 'avc3') {
    return !canPlayAny(['avc1.42E01E', 'avc1.640028']);
  }
  if (lower === 'av1' || lower === 'av01') {
    return !canPlayAny(['av01.0.04M.08']);
  }
  if (lower === 'vp9' || lower === 'vp09') {
    return !canPlayAny(['vp09.00.10.08', 'vp9']);
  }
  if (lower === 'vp8' || lower === 'vp08') {
    return !canPlayAny(['vp8']);
  }
  if (lower === 'theora' || lower === 'theo') {
    return !canPlayAny(['theora']);
  }

  return false;
}

/**
 * Split an 8-digit numeric string (YYYYMMDD) into year (number) and date (MM-DD)
 */
export function split8DigitYear(
  yearVal: number | string | null | undefined
): { year: number; date: string } | null {
  if (!yearVal && yearVal !== 0) return null;
  const str = String(yearVal).trim().replace(/[０-９]/g, (s) =>
    String.fromCharCode(s.charCodeAt(0) - 0xfee0)
  );
  if (/^\d{8}$/.test(str)) {
    const y = Number(str.slice(0, 4));
    const m = str.slice(4, 6);
    const d = str.slice(6, 8);
    return {
      year: y,
      date: `${m}-${d}`,
    };
  }
  return null;
}

/**
 * Get display label for the 'genre' field with custom setting fallback
 */
export function getGenreLabel(
  settings: AppSettings | null | undefined,
  tFunc: (k: any, params?: Record<string, string | number>) => string
): string {
  const custom = settings?.genre_label?.trim();
  return custom || tFunc('field_genre');
}

/**
 * Get display label for the 'cast' field with custom setting fallback
 */
export function getCastLabel(
  settings: AppSettings | null | undefined,
  tFunc: (k: any, params?: Record<string, string | number>) => string
): string {
  const custom = settings?.cast_label?.trim();
  return custom || tFunc('field_cast');
}

/**
 * Get display label for the 'cast_kana' field linked to 'cast' label
 */
export function getCastKanaLabel(
  settings: AppSettings | null | undefined,
  tFunc: (k: any, params?: Record<string, string | number>) => string
): string {
  const castLabel = getCastLabel(settings, tFunc);
  return tFunc('field_cast_kana', { label: castLabel });
}

/**
 * Get display label for a key field ID with translation fallback
 */
export function getKeyFieldLabel(
  keyId: string,
  settings: AppSettings | null,
  tFunc: (k: any, params?: Record<string, string | number>) => string
): string {
  if (keyId === 'title') return tFunc('field_title');
  if (keyId === 'genre') return getGenreLabel(settings, tFunc);
  if (keyId === 'cast') return getCastLabel(settings, tFunc);
  if (keyId === 'release_year') return tFunc('field_release_year');
  if (keyId === 'release_date') return tFunc('field_release_date');
  if (keyId === 'rating') return tFunc('field_rating');

  if (keyId === 'custom_field_1') return settings?.custom_field_1_name || tFunc('field_custom_1_default');
  if (keyId === 'custom_field_2') return settings?.custom_field_2_name || tFunc('field_custom_2_default');
  if (keyId === 'custom_field_3') return settings?.custom_field_3_name || tFunc('field_custom_3_default');

  const base = ALL_BASE_FIELDS.find((f) => f.id === keyId);
  return base ? tFunc(`field_${base.id}` as any) : tFunc('field_key_item');
}

const ALLOWED_GROUPING_FIELD_SET = new Set<string>(GROUPING_FIELD_IDS);

function isCustomFieldActive(
  fieldId: string,
  settings?: Pick<AppSettings, 'custom_field_1_name' | 'custom_field_2_name' | 'custom_field_3_name'> | null
): boolean {
  if (!settings) return true;
  if (fieldId === 'custom_field_1') return Boolean(settings.custom_field_1_name?.trim());
  if (fieldId === 'custom_field_2') return Boolean(settings.custom_field_2_name?.trim());
  if (fieldId === 'custom_field_3') return Boolean(settings.custom_field_3_name?.trim());
  return true;
}

/**
 * Derive normalized grouping condition fields (excluding 'rating', treating year+date as 'release').
 * When groupingFields is unset (legacy DB), derives equivalent fields from legacy rules + keyFields.
 */
export function normalizeGroupingFields(
  groupingFields?: readonly string[] | null,
  keyFields?: readonly string[] | null,
  settings?: Pick<AppSettings, 'custom_field_1_name' | 'custom_field_2_name' | 'custom_field_3_name'> | null
): GroupingFieldId[] {
  const selected = new Set<GroupingFieldId>();

  if (Array.isArray(groupingFields) && groupingFields.length > 0) {
    for (const raw of groupingFields) {
      if (raw === 'release_year' || raw === 'release_date') {
        selected.add('release');
      } else if (ALLOWED_GROUPING_FIELD_SET.has(raw) && isCustomFieldActive(raw, settings)) {
        selected.add(raw as GroupingFieldId);
      }
    }
  } else {
    // Legacy compatibility: title + genre + release (year & date) + key_fields (excluding rating)
    selected.add('title');
    selected.add('genre');
    selected.add('release');
    if (Array.isArray(keyFields)) {
      for (const kf of keyFields) {
        if (kf === 'rating') continue;
        if (kf === 'release_year' || kf === 'release_date') {
          selected.add('release');
        } else if (ALLOWED_GROUPING_FIELD_SET.has(kf) && isCustomFieldActive(kf, settings)) {
          selected.add(kf as GroupingFieldId);
        }
      }
    }
  }

  const ordered = GROUPING_FIELD_IDS.filter((id) => selected.has(id));
  return ordered.length > 0 ? ordered : ['title'];
}

/**
 * Get display label for a grouping condition field ID
 */
export function getGroupingFieldLabel(
  fieldId: GroupingFieldId,
  settings: AppSettings | null,
  tFunc: (k: any, params?: Record<string, string | number>) => string
): string {
  if (fieldId === 'release') {
    return tFunc('field_release_full');
  }
  return getKeyFieldLabel(fieldId, settings, tFunc);
}

const MULTI_VALUE_GROUPING_FIELDS = new Set<GroupingFieldId>([
  'genre',
  'cast',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
]);

function normalizeMultiValueGroupingField(val: unknown): string[] | null {
  if (val === null || val === undefined) return null;
  const parts = Array.from(
    new Set(
      String(val)
        .split(/[,、，]/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).sort();
  return parts.length > 0 ? parts : null;
}

/**
 * Check if two movies share identical values for all configured grouping fields.
 * Multi-value fields (genre, cast, custom fields) are compared as order-insensitive sets,
 * ignoring separator style (comma / ideographic comma) and surrounding whitespace.
 */
export function isMatchingGroupingFields(
  movieA: Movie,
  movieB: Movie,
  groupingFields: readonly GroupingFieldId[]
): boolean {
  if (!groupingFields || groupingFields.length === 0) return false;

  for (const field of groupingFields) {
    if (field === 'release') {
      if ((movieA.release_year || null) !== (movieB.release_year || null)) return false;
      if ((movieA.release_date || null) !== (movieB.release_date || null)) return false;
    } else if (MULTI_VALUE_GROUPING_FIELDS.has(field)) {
      const valsA = normalizeMultiValueGroupingField((movieA as any)[field]);
      const valsB = normalizeMultiValueGroupingField((movieB as any)[field]);
      if (valsA === null && valsB === null) continue;
      if (valsA === null || valsB === null || valsA.length !== valsB.length) return false;
      for (let i = 0; i < valsA.length; i++) {
        if (valsA[i] !== valsB[i]) return false;
      }
    } else {
      const rawA = (movieA as any)[field];
      const rawB = (movieB as any)[field];
      const valA = typeof rawA === 'string' ? rawA.trim() || null : rawA || null;
      const valB = typeof rawB === 'string' ? rawB.trim() || null : rawB || null;
      if (valA !== valB) return false;
    }
  }
  return true;
}

/**
 * Check if two movies share identical attributes under legacy grouping rules
 */
export function isMatchingGroupMovie(
  movieA: Movie,
  movieB: Movie,
  keyFields: string[]
): boolean {
  if ((movieA.title || null) !== (movieB.title || null)) return false;
  if ((movieA.genre || null) !== (movieB.genre || null)) return false;
  if ((movieA.release_year || null) !== (movieB.release_year || null)) return false;
  if ((movieA.release_date || null) !== (movieB.release_date || null)) return false;

  for (const kf of keyFields) {
    if (((movieA as any)[kf] || null) !== ((movieB as any)[kf] || null)) return false;
  }
  return true;
}

/**
 * Separate file name into base name (without extension) and extension
 */
export function splitFileName(filename: string): { base: string; ext: string } {
  const dotIndex = filename.lastIndexOf('.');
  if (dotIndex <= 0) {
    return { base: filename, ext: '' };
  }
  return {
    base: filename.slice(0, dotIndex),
    ext: filename.slice(dotIndex),
  };
}

/**
 * Compare two file names by base name first (without extension), then by extension
 */
export function compareFileNames(fileA: string, fileB: string): number {
  const { base: baseA, ext: extA } = splitFileName(fileA);
  const { base: baseB, ext: extB } = splitFileName(fileB);

  const baseCompare = baseA.localeCompare(baseB, 'ja', { numeric: true });
  if (baseCompare !== 0) return baseCompare;

  return extA.localeCompare(extB, 'ja', { numeric: true });
}

/**
 * Sort movies by file_name (natural alphanumeric sort comparing base name first, with title/id fallback)
 */
export function sortMoviesByFileName(movies: Movie[]): Movie[] {
  return [...movies].sort((a, b) => {
    const fileA = a.file_name || a.title || '';
    const fileB = b.file_name || b.title || '';
    const fileCompare = compareFileNames(fileA, fileB);
    if (fileCompare !== 0) return fileCompare;
    return a.id - b.id;
  });
}

/**
 * Get all movies belonging to the same group as targetMovie, sorted by file_name.
 * Uses persisted group_id so existing groups are unaffected when grouping settings change.
 */
export function getGroupMatches(
  targetMovie: Movie,
  allMovies: Movie[],
  keyFields: string[] = []
): Movie[] {
  if (targetMovie.group_id) {
    const matches = allMovies.filter(
      (m) => m.id === targetMovie.id || m.group_id === targetMovie.group_id
    );
    return sortMoviesByFileName(matches);
  }

  // Fallback for legacy unmigrated records without group_id
  const matches = allMovies.filter((m) => {
    if (m.id === targetMovie.id) return true;
    if (m.group_id) return false;

    // Legacy parent_movie_id relationship
    if (targetMovie.parent_movie_id && (m.id === targetMovie.parent_movie_id || m.parent_movie_id === targetMovie.parent_movie_id)) {
      return true;
    }
    if (m.parent_movie_id === targetMovie.id || targetMovie.parent_movie_id === m.id) {
      return true;
    }

    // Legacy attribute match (only when both lack group_id and both are grouped)
    if (targetMovie.is_grouped && m.is_grouped) {
      return isMatchingGroupMovie(targetMovie, m, keyFields);
    }

    return false;
  });

  const uniqueMatches = Array.from(new Map(matches.map((m) => [m.id, m])).values());
  return sortMoviesByFileName(uniqueMatches);
}

/**
 * Group all movies into groups (each group sorted by file_name)
 */
export function groupAllMovies(movies: Movie[], keyFields: string[] = []): Movie[][] {
  const visited = new Set<number>();
  const groups: Movie[][] = [];
  const moviesByGroupId = new Map<string, Movie[]>();

  for (const movie of movies) {
    if (movie.group_id) {
      const list = moviesByGroupId.get(movie.group_id);
      if (list) {
        list.push(movie);
      } else {
        moviesByGroupId.set(movie.group_id, [movie]);
      }
    }
  }

  for (const movie of movies) {
    if (visited.has(movie.id)) continue;

    let group: Movie[];
    if (movie.group_id) {
      group = sortMoviesByFileName(moviesByGroupId.get(movie.group_id) || [movie]);
    } else {
      group = getGroupMatches(movie, movies, keyFields);
    }

    for (const m of group) {
      visited.add(m.id);
    }
    groups.push(group);
  }

  return groups;
}

/**
 * Find initial kana for the cast in a key item group
 */
export function findInitialCastKana(
  group: KeyItemGroup | null,
  movies: Movie[]
): string {
  if (!group) return '';
  const targetCastVal = group.key_values['cast'];
  if (!targetCastVal) return '';

  for (const m of movies) {
    if (m.cast && m.cast_kana) {
      const kana = getKanaForCast(m.cast, m.cast_kana, targetCastVal);
      if (kana) return kana;
    }
  }
  return '';
}

/**
 * Find furigana for cast name(s) from existing movies.
 * Searches existing movie data for matching cast names and returns their kana.
 * Supports comma-separated multiple cast names.
 */
export function findKanaForCast(
  inputCast: string,
  movies: Movie[],
  currentCastKana?: string
): string | null {
  if (!inputCast || !movies || movies.length === 0) {
    return null;
  }

  const castNames = inputCast.split(/[,|、|，]/).map((s) => s.trim());
  if (castNames.every((n) => n === '')) {
    return null;
  }

  const existingKanas = currentCastKana
    ? currentCastKana.split(/[,|、|，]/).map((s) => s.trim())
    : [];

  let foundAny = false;
  const resultKanas: string[] = [];

  for (let i = 0; i < castNames.length; i++) {
    const name = castNames[i];
    if (!name) {
      if (i < existingKanas.length && existingKanas[i]) {
        resultKanas.push(existingKanas[i]);
      } else {
        resultKanas.push('');
      }
      continue;
    }

    let matchedKana: string | null = null;
    for (const m of movies) {
      if (m.cast && m.cast_kana) {
        const kana = getKanaForCast(m.cast, m.cast_kana, name);
        if (kana) {
          matchedKana = kana;
          foundAny = true;
          break;
        }
      }
    }

    if (matchedKana) {
      resultKanas.push(matchedKana);
    } else if (i < existingKanas.length && existingKanas[i]) {
      resultKanas.push(existingKanas[i]);
    } else {
      resultKanas.push('');
    }
  }

  if (!foundAny) {
    return null;
  }

  // Remove trailing empty elements
  while (resultKanas.length > 0 && !resultKanas[resultKanas.length - 1]) {
    resultKanas.pop();
  }

  if (resultKanas.length === 0) {
    return null;
  }

  return resultKanas.join(', ');
}

export type MultiValueAutocompleteFieldId =
  | 'genre'
  | 'cast'
  | 'custom_field_1'
  | 'custom_field_2'
  | 'custom_field_3';

export type AutocompleteFieldId =
  | MultiValueAutocompleteFieldId
  | 'release_year'
  | 'release_date';

const AUTOCOMPLETE_MULTI_VALUE_FIELDS = new Set<AutocompleteFieldId>([
  'genre',
  'cast',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
]);

function isMultiValueAutocompleteField(
  fieldId: AutocompleteFieldId
): fieldId is MultiValueAutocompleteFieldId {
  return AUTOCOMPLETE_MULTI_VALUE_FIELDS.has(fieldId);
}

const AUTOCOMPLETE_ALLOWED_FIELDS = new Set<string>([
  'genre',
  'cast',
  'release_year',
  'release_date',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
]);

interface NormalizedCandidate {
  original: string;
  normalized: string;
}

function normalizeForAutocomplete(str: string): string {
  return str.normalize('NFC').toLowerCase();
}

function getPathSegmentsForAutocomplete(filePath: string, fileName: string): string[] {
  const normalized = (filePath || '').replace(/\\/g, '/');
  const rawSegments = normalized.split('/').filter(Boolean);

  // Exclude Windows drive letter (e.g. "C:", "D:")
  const segments =
    rawSegments.length > 0 && /^[a-zA-Z]:$/.test(rawSegments[0])
      ? rawSegments.slice(1)
      : rawSegments;

  if (segments.length > 0) {
    const dirSegments = segments.slice(0, -1);
    const lastBase = splitFileName(segments[segments.length - 1]).base;
    return [...dirSegments, lastBase].map((s) => s.trim()).filter(Boolean);
  }

  const fallbackBase = splitFileName(fileName || '').base.trim();
  return fallbackBase ? [fallbackBase] : [];
}

function collectRegisteredCandidates(
  fieldId: AutocompleteFieldId,
  movies: Movie[]
): NormalizedCandidate[] {
  const seen = new Map<string, string>();

  for (const movie of movies) {
    const rawVal = movie[fieldId];
    if (rawVal === null || rawVal === undefined) continue;

    if (fieldId === 'release_year') {
      const str = String(rawVal).trim();
      if (!str) continue;
      const norm = normalizeForAutocomplete(str);
      if (!seen.has(norm)) seen.set(norm, str);
      continue;
    }

    if (fieldId === 'release_date') {
      const str = String(rawVal).trim();
      if (!str || str === '-') continue;
      const norm = normalizeForAutocomplete(str);
      if (!seen.has(norm)) seen.set(norm, str);
      continue;
    }

    // Multi-value string fields (comma-separated)
    const parts = String(rawVal)
      .split(/[,、，]/)
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && s !== '-');

    for (const part of parts) {
      const norm = normalizeForAutocomplete(part);
      if (!seen.has(norm)) {
        seen.set(norm, part);
      }
    }
  }

  return Array.from(seen.entries())
    .map(([normalized, original]) => ({ original, normalized }))
    .sort((a, b) => b.normalized.length - a.normalized.length);
}

function matchCandidatesInSegment(
  segment: string,
  sortedCandidates: NormalizedCandidate[]
): { start: number; original: string; normalized: string }[] {
  const normSeg = normalizeForAutocomplete(segment);
  if (!normSeg) return [];

  const occupied = new Array<boolean>(normSeg.length).fill(false);
  const matches: { start: number; original: string; normalized: string }[] = [];

  for (const cand of sortedCandidates) {
    const len = cand.normalized.length;
    if (len === 0 || len > normSeg.length) continue;

    let searchFrom = 0;
    while (searchFrom <= normSeg.length - len) {
      const idx = normSeg.indexOf(cand.normalized, searchFrom);
      if (idx === -1) break;

      let overlaps = false;
      for (let i = idx; i < idx + len; i++) {
        if (occupied[i]) {
          overlaps = true;
          break;
        }
      }

      if (!overlaps) {
        for (let i = idx; i < idx + len; i++) {
          occupied[i] = true;
        }
        matches.push({ start: idx, original: cand.original, normalized: cand.normalized });
        break;
      }

      searchFrom = idx + 1;
    }
  }

  matches.sort((a, b) => a.start - b.start);
  return matches;
}

/**
 * Extract autocomplete values for configured fields by scanning directory names
 * (all levels excluding drive letter) and file base name against existing movie data.
 */
export function extractAutocompleteFieldsFromPath(
  filePath: string,
  fileName: string,
  settings: AppSettings | null | undefined,
  movies: Movie[],
  showKana: boolean = false
): Partial<Movie> {
  const configuredFields = settings?.autocomplete_fields;
  if (!configuredFields || configuredFields.length === 0 || !movies || movies.length === 0) {
    return {};
  }

  const segments = getPathSegmentsForAutocomplete(filePath, fileName);
  if (segments.length === 0) {
    return {};
  }

  const result: Partial<Movie> = {};

  for (const rawFieldId of configuredFields) {
    if (!AUTOCOMPLETE_ALLOWED_FIELDS.has(rawFieldId)) continue;
    const fieldId = rawFieldId as AutocompleteFieldId;

    // Skip custom fields that have no configured name
    if (fieldId === 'custom_field_1' && !settings?.custom_field_1_name?.trim()) continue;
    if (fieldId === 'custom_field_2' && !settings?.custom_field_2_name?.trim()) continue;
    if (fieldId === 'custom_field_3' && !settings?.custom_field_3_name?.trim()) continue;

    const candidates = collectRegisteredCandidates(fieldId, movies);
    if (candidates.length === 0) continue;

    if (isMultiValueAutocompleteField(fieldId)) {
      const matchedValues: string[] = [];
      const seenNormalized = new Set<string>();

      for (const seg of segments) {
        const segMatches = matchCandidatesInSegment(seg, candidates);
        for (const m of segMatches) {
          if (!seenNormalized.has(m.normalized)) {
            seenNormalized.add(m.normalized);
            matchedValues.push(m.original);
          }
        }
      }

      if (matchedValues.length > 0) {
        result[fieldId] = matchedValues.join(', ');
      }
    } else {
      // Single-value fields (release_year, release_date): prioritize file name and closer parent directories
      const reversedSegments = [...segments].reverse();
      for (const seg of reversedSegments) {
        const segMatches = matchCandidatesInSegment(seg, candidates);
        if (segMatches.length > 0) {
          if (fieldId === 'release_year') {
            const parsed = parseInt(segMatches[0].original, 10);
            if (!isNaN(parsed)) {
              result.release_year = parsed;
            }
          } else if (fieldId === 'release_date') {
            result.release_date = segMatches[0].original;
          }
          break;
        }
      }
    }
  }

  if (result.cast && showKana) {
    const autoKana = findKanaForCast(result.cast, movies);
    if (autoKana) {
      result.cast_kana = autoKana;
    }
  }

  return result;
}

export const RECENTLY_ADDED_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Check whether a movie was newly registered within the last 24 hours.
 */
export function isRecentlyAddedMovie(
  movie: Pick<Movie, 'created_at'>,
  nowMs: number = Date.now()
): boolean {
  if (!movie.created_at) return false;
  const createdTime = Date.parse(movie.created_at);
  if (Number.isNaN(createdTime)) return false;
  return nowMs - createdTime <= RECENTLY_ADDED_WINDOW_MS;
}

const SLIDER_POS_KEY = 'movie_album_slider_positions';

/**
 * Get saved slider index for a movie group
 */
export function getSavedSliderIndex(groupId: number): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = sessionStorage.getItem(SLIDER_POS_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw);
    const val = map[groupId];
    return typeof val === 'number' && !isNaN(val) ? val : 0;
  } catch {
    return 0;
  }
}

/**
 * Save slider index for a movie group
 */
export function saveSliderIndex(groupId: number, index: number): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = sessionStorage.getItem(SLIDER_POS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[groupId] = index;
    sessionStorage.setItem(SLIDER_POS_KEY, JSON.stringify(map));
  } catch {}
}




