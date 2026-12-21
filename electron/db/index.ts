import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { app } from 'electron';
import {
  AppSettings,
  Movie,
  KeyItemGroup,
  CreateMovieInput,
  UpdateMovieInput,
  UpdateKeyItemInput,
  SaveSettingsInput,
  DEFAULT_APP_SETTINGS,
  DEFAULT_FIELD_ORDER,
  DatabaseInfo,
  DatabaseState,
} from '../../src/lib/types';
import {
  getSplitValues,
  getKanaForCast,
  normalizeGroupingFields,
  isMatchingGroupingFields,
  isMatchingGroupMovie,
} from '../../src/lib/utils';
import {
  isUnsafeObjectKey,
  normalizeComparablePath,
  sanitizeCreateMovieInput,
  sanitizeRating,
  sanitizeSettingsInput,
  sanitizeUpdateMovieInput,
  validateDatabaseFilename,
} from '../security';

const ALLOWED_KEY_GROUP_FIELDS = new Set([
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

function getThumbnailsDir(): string {
  return path.join(app.getPath('userData'), 'thumbnails');
}

function createSafeRecord<T>(source?: Record<string, T> | null): Record<string, T> {
  const safe: Record<string, T> = Object.create(null);
  if (source && typeof source === 'object') {
    for (const [k, v] of Object.entries(source)) {
      if (!isUnsafeObjectKey(k)) {
        safe[k] = v;
      }
    }
  }
  return safe;
}

interface JsonDatabaseSchema {
  settings: AppSettings;
  movies: Movie[];
  keyRatings: Record<string, number>;
  keyTags: Record<string, string>;
}

export interface DatabaseMeta {
  id: string; // e.g. "db_00"
  name: string; // e.g. "アルバム_00"
  filename: string; // e.g. "db_00.json"
  created_at: string;
}

export interface DatabaseManifest {
  activeId: string;
  databases: DatabaseMeta[];
}

let jsonDb: JsonDatabaseSchema | null = null;
let currentDbId = '';
let currentDbFilePath = '';

function getDbDir(): string {
  const userDataPath = app.getPath('userData');
  const dbDir = path.join(userDataPath, 'db');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  return dbDir;
}

function getManifestPath(): string {
  return path.join(getDbDir(), 'databases.json');
}

function loadManifest(): DatabaseManifest {
  const manifestPath = getManifestPath();
  const dbDir = getDbDir();

  if (fs.existsSync(manifestPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      if (data && Array.isArray(data.databases) && data.databases.length > 0) {
        const validDatabases = data.databases.filter(
          (d: any) =>
            d &&
            typeof d.id === 'string' &&
            typeof d.name === 'string' &&
            validateDatabaseFilename(d.filename, dbDir) !== null
        );
        if (validDatabases.length > 0) {
          return {
            activeId: typeof data.activeId === 'string' ? data.activeId : validDatabases[0].id,
            databases: validDatabases,
          } as DatabaseManifest;
        }
      }
    } catch (err) {
      console.error('Failed to parse databases.json, recreating manifest:', err);
    }
  }

  // Migrate from legacy single db (movie_manager.json) or create new default
  const legacyFilePath = path.join(dbDir, 'movie_manager.json');
  const initialId = 'db_00';
  const initialName = 'アルバム_00';
  const initialFilename = 'db_00.json';
  const targetInitialPath = path.join(dbDir, initialFilename);

  if (fs.existsSync(legacyFilePath) && !fs.existsSync(targetInitialPath)) {
    try {
      fs.copyFileSync(legacyFilePath, targetInitialPath);
    } catch (e) {
      console.error('Failed to copy legacy movie_manager.json to db_00.json:', e);
    }
  }

  const manifest: DatabaseManifest = {
    activeId: initialId,
    databases: [
      {
        id: initialId,
        name: initialName,
        filename: initialFilename,
        created_at: new Date().toISOString(),
      },
    ],
  };

  saveManifest(manifest);
  return manifest;
}

function saveManifest(manifest: DatabaseManifest): void {
  const manifestPath = getManifestPath();
  const tmpPath = `${manifestPath}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
    fs.renameSync(tmpPath, manifestPath);
  } catch (err) {
    console.error('Failed to save databases manifest:', err);
    try {
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
    } catch (directErr) {
      console.error('Direct manifest write failed:', directErr);
    }
  }
}

function getNextDatabaseNumber(manifest: DatabaseManifest): string {
  const usedNumbers = new Set<number>();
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
  return String(nextNum).padStart(2, '0');
}

function loadDatabaseFile(filePath: string, defaultName: string): JsonDatabaseSchema {
  let loadedDb: JsonDatabaseSchema | null = null;
  if (fs.existsSync(filePath)) {
    try {
      loadedDb = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } catch (err) {
      console.error(`Failed to parse db file ${filePath}, attempting backup:`, err);
      const bakPath = `${filePath}.bak`;
      if (fs.existsSync(bakPath)) {
        try {
          loadedDb = JSON.parse(fs.readFileSync(bakPath, 'utf-8'));
          console.warn('Successfully recovered from backup:', bakPath);
        } catch (bakErr) {
          console.error('Failed to recover from backup:', bakErr);
        }
      }
    }
  }

  if (!loadedDb) {
    loadedDb = {
      settings: {
        ...DEFAULT_APP_SETTINGS,
        database_name: defaultName,
      },
      movies: [],
      keyRatings: {},
      keyTags: {},
    };
  }

  // Ensure default values
  if (!loadedDb.settings.database_name) {
    loadedDb.settings.database_name = defaultName;
  }
  if (!loadedDb.settings.field_order) {
    loadedDb.settings.field_order = [...DEFAULT_FIELD_ORDER];
  }
  if (!loadedDb.settings.key_fields || loadedDb.settings.key_fields.length === 0) {
    loadedDb.settings.key_fields = ['genre'];
  }
  if (!Array.isArray(loadedDb.settings.autocomplete_fields)) {
    loadedDb.settings.autocomplete_fields = [];
  }
  if (typeof loadedDb.settings.hover_preview_enabled !== 'boolean') {
    loadedDb.settings.hover_preview_enabled = true;
  }
  loadedDb.keyRatings = createSafeRecord<number>(loadedDb.keyRatings);
  loadedDb.keyTags = createSafeRecord<string>(loadedDb.keyTags);

  migrateDatabaseGrouping(loadedDb);

  return loadedDb;
}

export function initDatabase() {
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
      fs.writeFileSync(tmpFilePath, jsonStr, 'utf-8');
      fs.renameSync(tmpFilePath, currentDbFilePath);

      try {
        fs.copyFileSync(currentDbFilePath, `${currentDbFilePath}.bak`);
      } catch {
        // Backup non-fatal
      }
    } catch (err) {
      console.error('Failed to save database atomically, falling back:', err);
      try {
        fs.writeFileSync(currentDbFilePath, jsonStr, 'utf-8');
      } catch (writeErr) {
        console.error('Direct database write failed:', writeErr);
      }
    }
  }
}

export function getDatabaseState(): DatabaseState {
  const manifest = loadManifest();
  return {
    databases: manifest.databases.map((d) => ({
      id: d.id,
      name: d.name,
    })),
    activeId: manifest.activeId,
  };
}

export function switchDatabase(id: string): { state: DatabaseState; settings: AppSettings } {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('Invalid database id');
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

  // Save current database before switching
  saveDatabase();

  manifest.activeId = id;
  saveManifest(manifest);

  currentDbId = targetMeta.id;
  currentDbFilePath = safePath;
  jsonDb = loadDatabaseFile(currentDbFilePath, targetMeta.name);
  saveDatabase();

  return {
    state: getDatabaseState(),
    settings: jsonDb.settings,
  };
}

export function createDatabase(nameInput?: string): { state: DatabaseState; settings: AppSettings } {
  saveDatabase();

  const manifest = loadManifest();
  const numStr = getNextDatabaseNumber(manifest);
  const id = `db_${numStr}`;
  const trimmedName = typeof nameInput === 'string' ? nameInput.trim().slice(0, 100) : '';
  const name = trimmedName || `アルバム_${numStr}`;
  const filename = `${id}.json`;
  const filePath = validateDatabaseFilename(filename, getDbDir());
  if (!filePath) {
    throw new Error('Failed to resolve safe database path');
  }

  const newDb: JsonDatabaseSchema = {
    settings: {
      ...DEFAULT_APP_SETTINGS,
      is_initialized: true,
      database_name: name,
    },
    movies: [],
    keyRatings: createSafeRecord<number>(),
    keyTags: createSafeRecord<string>(),
  };

  fs.writeFileSync(filePath, JSON.stringify(newDb, null, 2), 'utf-8');

  manifest.databases.push({
    id,
    name,
    filename,
    created_at: new Date().toISOString(),
  });
  manifest.activeId = id;
  saveManifest(manifest);

  currentDbId = id;
  currentDbFilePath = filePath;
  jsonDb = newDb;

  return {
    state: getDatabaseState(),
    settings: jsonDb.settings,
  };
}

export function duplicateDatabase(nameInput?: string): { state: DatabaseState; settings: AppSettings } {
  if (!jsonDb) initDatabase();
  saveDatabase();

  const manifest = loadManifest();
  const numStr = getNextDatabaseNumber(manifest);
  const id = `db_${numStr}`;
  const filename = `${id}.json`;
  const filePath = validateDatabaseFilename(filename, getDbDir());
  if (!filePath) {
    throw new Error('Failed to resolve safe database path');
  }

  const sourceName = jsonDb!.settings.database_name || 'アルバム_00';
  const trimmedName = typeof nameInput === 'string' ? nameInput.trim().slice(0, 100) : '';
  const finalName = trimmedName || `${sourceName}_copy`;

  const duplicatedDb: JsonDatabaseSchema = {
    settings: {
      ...JSON.parse(JSON.stringify(jsonDb!.settings)),
      database_name: finalName,
    },
    movies: JSON.parse(JSON.stringify(jsonDb!.movies || [])),
    keyRatings: createSafeRecord<number>(JSON.parse(JSON.stringify(jsonDb!.keyRatings || {}))),
    keyTags: createSafeRecord<string>(JSON.parse(JSON.stringify(jsonDb!.keyTags || {}))),
  };

  fs.writeFileSync(filePath, JSON.stringify(duplicatedDb, null, 2), 'utf-8');

  manifest.databases.push({
    id,
    name: finalName,
    filename,
    created_at: new Date().toISOString(),
  });
  manifest.activeId = id;
  saveManifest(manifest);

  currentDbId = id;
  currentDbFilePath = filePath;
  jsonDb = duplicatedDb;

  return {
    state: getDatabaseState(),
    settings: jsonDb.settings,
  };
}

export function deleteDatabase(id: string): { state: DatabaseState; settings: AppSettings } {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('Invalid database id');
  }
  const manifest = loadManifest();
  if (manifest.databases.length <= 1) {
    throw new Error('Cannot delete the only database');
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
    if (fs.existsSync(targetFilePath)) fs.unlinkSync(targetFilePath);
    if (fs.existsSync(targetBakPath)) fs.unlinkSync(targetBakPath);
  } catch (err) {
    console.error('Failed to unlink db file during deletion:', err);
  }

  manifest.databases.splice(targetIdx, 1);
  // 要件: 現在選択中のデータベースファイルが消去され、最初のデータベースファイルが選択される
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
    settings: jsonDb.settings,
  };
}

function generateGroupId(): string {
  return `grp_${crypto.randomUUID()}`;
}

/**
 * Migrate legacy databases:
 * 1. Initialize settings.grouping_fields from legacy rules if unset.
 * 2. Freeze existing legacy groups (parent_movie_id / is_grouped attribute matches)
 *    into explicit persisted group_id values so future setting changes never affect them.
 */
function migrateDatabaseGrouping(db: JsonDatabaseSchema): void {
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
    (m) =>
      !m.group_id &&
      (m.is_grouped || (m.parent_movie_id !== null && m.parent_movie_id !== undefined))
  );

  if (hasLegacyGrouped) {
    const legacyKeyFields = db.settings.key_fields || ['genre'];
    const visited = new Set<number>();

    const isLegacyLinked = (a: Movie, b: Movie): boolean => {
      if (a.group_id && b.group_id) {
        return a.group_id === b.group_id;
      }
      if (
        a.parent_movie_id === b.id ||
        b.parent_movie_id === a.id ||
        (a.parent_movie_id != null && a.parent_movie_id === b.parent_movie_id)
      ) {
        return true;
      }
      if (!a.group_id && !b.group_id && a.is_grouped && b.is_grouped) {
        return isMatchingGroupMovie(a, b, legacyKeyFields);
      }
      return false;
    };

    for (const startMovie of movies) {
      if (visited.has(startMovie.id)) continue;

      const component: Movie[] = [];
      const queue: Movie[] = [startMovie];
      visited.add(startMovie.id);

      while (queue.length > 0) {
        const curr = queue.shift()!;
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
      const shouldBeGrouped =
        component.length > 1 ||
        Boolean(existingGroupId) ||
        component.some((m) => Boolean(m.is_grouped));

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
    if (m.group_id === undefined) {
      m.group_id = null;
    }
  }
}

/**
 * Synchronize grouping relationships for a movie using persisted group_id values
 * and the user's configured grouping_fields.
 */
function syncGroupingForMovie(movie: Movie, oldMovie?: Movie): void {
  if (!jsonDb) return;
  const now = new Date().toISOString();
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

    // Keep existing multi-movie group membership intact when editing unrelated fields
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

    // Plan A: If matching movies already belong to an existing group, join that group_id
    const matchedGroupIds = new Set<string>();
    for (const m of matched) {
      if (m.group_id) {
        matchedGroupIds.add(m.group_id);
      }
    }

    let targetGroupId: string;
    if (matchedGroupIds.size > 0) {
      targetGroupId = matchedGroupIds.values().next().value as string;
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
    // Turning grouping OFF ungroups all members in the same group (current behavior)
    const targetGroupId = oldMovie?.group_id || movie.group_id || null;
    const targetOld = oldMovie || movie;

    for (const m of jsonDb.movies) {
      if (m.id === movie.id) continue;

      const isSamePersistedGroup = Boolean(targetGroupId && m.group_id === targetGroupId);
      const isLegacyChild =
        m.parent_movie_id === targetOld.id || m.parent_movie_id === movie.id;
      const isLegacyParentOrSibling = Boolean(
        targetOld.parent_movie_id &&
          (m.id === targetOld.parent_movie_id || m.parent_movie_id === targetOld.parent_movie_id)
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

/**
 * Build combinations of key field values for a movie
 */
function buildKeyCombinations(movie: Movie, keyFields: string[]): Record<string, string>[] {
  let combinations: Record<string, string>[] = [{}];
  for (const kf of keyFields) {
    const values = getSplitValues((movie as any)[kf]);
    const nextCombinations: Record<string, string>[] = [];
    for (const comb of combinations) {
      for (const val of values) {
        nextCombinations.push({ ...comb, [kf]: val });
      }
    }
    combinations = nextCombinations;
  }
  return combinations;
}

// === Settings Helpers ===
export function getAppSettings(): AppSettings {
  if (!jsonDb) initDatabase();
  return jsonDb!.settings;
}

export function saveAppSettings(rawInput: SaveSettingsInput): AppSettings {
  if (!jsonDb) initDatabase();

  const input = sanitizeSettingsInput(rawInput);
  const newDatabaseName = input.database_name !== undefined ? input.database_name.trim() : jsonDb!.settings.database_name;

  if (newDatabaseName) {
    const manifest = loadManifest();
    const currentMeta = manifest.databases.find((d) => d.id === currentDbId);
    if (currentMeta && currentMeta.name !== newDatabaseName) {
      currentMeta.name = newDatabaseName;
      saveManifest(manifest);
    }
  }

  const oldKeyFields = jsonDb!.settings.key_fields || ['genre'];
  const newKeyFields = input.key_fields || oldKeyFields;

  const nextSettingsCandidate: AppSettings = {
    ...jsonDb!.settings,
    ...input,
    id: jsonDb!.settings.id,
    database_name: newDatabaseName,
    is_initialized: input.is_initialized !== undefined ? input.is_initialized : jsonDb!.settings.is_initialized,
    genre_label: input.genre_label !== undefined ? input.genre_label : jsonDb!.settings.genre_label || null,
    cast_label: input.cast_label !== undefined ? input.cast_label : jsonDb!.settings.cast_label || null,
    custom_field_1_display_in_list:
      input.custom_field_1_display_in_list !== undefined
        ? input.custom_field_1_display_in_list
        : jsonDb!.settings.custom_field_1_display_in_list !== false,
    custom_field_2_display_in_list:
      input.custom_field_2_display_in_list !== undefined
        ? input.custom_field_2_display_in_list
        : jsonDb!.settings.custom_field_2_display_in_list !== false,
    custom_field_3_display_in_list:
      input.custom_field_3_display_in_list !== undefined
        ? input.custom_field_3_display_in_list
        : jsonDb!.settings.custom_field_3_display_in_list !== false,
    key_fields: newKeyFields,
    field_order: input.field_order || jsonDb!.settings.field_order || DEFAULT_FIELD_ORDER,
    autocomplete_fields:
      input.autocomplete_fields !== undefined
        ? input.autocomplete_fields
        : jsonDb!.settings.autocomplete_fields || [],
    language: input.language !== undefined ? input.language : jsonDb!.settings.language || 'auto',
    theme: input.theme !== undefined ? input.theme : jsonDb!.settings.theme || 'dark',
    hover_preview_enabled:
      input.hover_preview_enabled !== undefined
        ? input.hover_preview_enabled
        : jsonDb!.settings.hover_preview_enabled !== false,
  };

  nextSettingsCandidate.grouping_fields = normalizeGroupingFields(
    input.grouping_fields !== undefined
      ? input.grouping_fields
      : jsonDb!.settings.grouping_fields,
    newKeyFields,
    nextSettingsCandidate
  );

  jsonDb!.settings = nextSettingsCandidate;

  saveDatabase();
  return jsonDb!.settings;
}

// === Movies Helpers ===
export function getAllMovies(): Movie[] {
  if (!jsonDb) initDatabase();
  return [...jsonDb!.movies].sort((a, b) => b.id - a.id);
}

export function getMovieById(id: number): Movie | null {
  if (!jsonDb) initDatabase();
  return jsonDb!.movies.find((m) => m.id === id) || null;
}

export function getMovieByFilePath(filePath: string): Movie | null {
  if (!jsonDb) initDatabase();
  if (typeof filePath !== 'string' || !filePath) return null;
  const targetNorm = normalizeComparablePath(filePath);
  return (
    jsonDb!.movies.find(
      (m) => m.file_path === filePath || (m.file_path && normalizeComparablePath(m.file_path) === targetNorm)
    ) || null
  );
}

export function isRegisteredMoviePath(filePath: string): boolean {
  return getMovieByFilePath(filePath) !== null;
}

export function addMovie(rawMovie: CreateMovieInput): Movie {
  if (!jsonDb) initDatabase();
  const movie = sanitizeCreateMovieInput(rawMovie, getThumbnailsDir());
  const existing = getMovieByFilePath(movie.file_path);
  if (existing) {
    return updateMovie({ ...movie, id: existing.id });
  }

  const maxId = jsonDb!.movies.reduce((max, m) => Math.max(max, m.id), 0);
  const newId = maxId + 1;

  const newMovie: Movie = {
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
    captured_time: movie.captured_time !== undefined ? movie.captured_time : null,
    width: movie.width !== undefined ? movie.width : null,
    height: movie.height !== undefined ? movie.height : null,
    frame_rate: movie.frame_rate !== undefined ? movie.frame_rate : null,
    file_size: movie.file_size !== undefined ? movie.file_size : null,
    is_grouped: movie.is_grouped !== undefined ? movie.is_grouped : false,
    group_id: movie.group_id !== undefined ? movie.group_id : null,
    parent_movie_id: movie.parent_movie_id !== undefined ? movie.parent_movie_id : null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  jsonDb!.movies.push(newMovie);
  syncGroupingForMovie(newMovie);
  saveDatabase();
  return newMovie;
}

export function updateMovie(rawMovie: UpdateMovieInput): Movie {
  if (!jsonDb) initDatabase();
  const movie = sanitizeUpdateMovieInput(rawMovie, getThumbnailsDir());
  const index = jsonDb!.movies.findIndex((m) => m.id === movie.id);
  if (index === -1) throw new Error(`Movie with id ${movie.id} not found.`);

  const oldMovie = { ...jsonDb!.movies[index] };
  const updatedMovie: Movie = {
    ...jsonDb!.movies[index],
    ...movie,
    id: oldMovie.id,
    created_at: oldMovie.created_at,
    updated_at: new Date().toISOString(),
  };

  jsonDb!.movies[index] = updatedMovie;
  syncGroupingForMovie(updatedMovie, oldMovie);
  saveDatabase();
  return updatedMovie;
}

export function deleteMovie(id: number): boolean {
  if (!jsonDb) initDatabase();
  if (typeof id !== 'number' || !Number.isInteger(id)) return false;
  const index = jsonDb!.movies.findIndex((m) => m.id === id);
  if (index !== -1) {
    for (const m of jsonDb!.movies) {
      if (m.parent_movie_id === id) {
        m.parent_movie_id = null;
        m.updated_at = new Date().toISOString();
      }
    }

    jsonDb!.movies.splice(index, 1);
    saveDatabase();
    return true;
  }
  return false;
}

export function updateMovieRating(id: number, rating: number): Movie {
  if (!jsonDb) initDatabase();
  if (typeof id !== 'number' || !Number.isInteger(id)) {
    throw new Error('Invalid movie id');
  }
  const movie = jsonDb!.movies.find((m) => m.id === id);
  if (!movie) throw new Error(`Movie with id ${id} not found.`);

  movie.rating = sanitizeRating(rating, movie.rating || 3);
  movie.updated_at = new Date().toISOString();
  saveDatabase();
  return movie;
}

// === Key Items Helpers ===
export function getKeyItemGroups(field?: string): KeyItemGroup[] {
  const settings = getAppSettings();
  const keyFields =
    typeof field === 'string' && ALLOWED_KEY_GROUP_FIELDS.has(field)
      ? [field]
      : settings.key_fields;
  const movies = getAllMovies();

  if (!keyFields || keyFields.length === 0) return [];

  const groupsMap = new Map<string, { keyValues: Record<string, string>; movies: Movie[] }>();

  for (const movie of movies) {
    const combinations = buildKeyCombinations(movie, keyFields);
    for (const keyValues of combinations) {
      const signature = JSON.stringify(keyValues);
      if (!groupsMap.has(signature)) {
        groupsMap.set(signature, { keyValues, movies: [] });
      }
      groupsMap.get(signature)!.movies.push(movie);
    }
  }

  const result: KeyItemGroup[] = [];

  for (const [signature, group] of groupsMap.entries()) {
    const sortedMovies = [...group.movies].sort((a, b) => b.rating - a.rating);
    const topMovie = sortedMovies.find((m) => m.summary_image_path) || sortedMovies[0];

    const hasRating =
      !isUnsafeObjectKey(signature) &&
      Object.prototype.hasOwnProperty.call(jsonDb!.keyRatings, signature);
    const groupRating = hasRating ? jsonDb!.keyRatings[signature] : 3;

    let sortKey = Object.values(group.keyValues).join(' / ');
    if (keyFields.includes('cast')) {
      const targetCastVal = group.keyValues['cast'];
      let foundKana = '';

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

    const hasTags =
      !isUnsafeObjectKey(signature) &&
      jsonDb!.keyTags &&
      Object.prototype.hasOwnProperty.call(jsonDb!.keyTags, signature);
    const tags = hasTags && jsonDb!.keyTags[signature] ? jsonDb!.keyTags[signature] : null;

    result.push({
      key_signature: signature,
      key_values: group.keyValues,
      sort_key: sortKey,
      summary_image_path: topMovie ? topMovie.summary_image_path : null,
      rating: groupRating,
      movie_count: group.movies.length,
      tags: tags,
    });
  }

  return result;
}

export function updateKeyItemRating(key_signature: string, rating: number): void {
  if (!jsonDb) initDatabase();
  if (isUnsafeObjectKey(key_signature) || key_signature.length > 4000) {
    throw new Error('Invalid key_signature');
  }
  jsonDb!.keyRatings[key_signature] = sanitizeRating(rating, 3);
  saveDatabase();
}

export function updateKeyItemDetails(input: UpdateKeyItemInput): void {
  if (!jsonDb) initDatabase();
  if (!input || typeof input !== 'object') {
    throw new Error('Invalid key item input');
  }
  if (!jsonDb!.keyTags) jsonDb!.keyTags = createSafeRecord<string>();
  if (!jsonDb!.keyRatings) jsonDb!.keyRatings = createSafeRecord<number>();

  const { key_signature, cast_kana, tags, rating } = input;
  if (isUnsafeObjectKey(key_signature) || key_signature.length > 4000) {
    throw new Error('Invalid key_signature');
  }

  if (tags !== undefined) {
    const safeTags = typeof tags === 'string' ? tags.slice(0, 2000) : '';
    jsonDb!.keyTags[key_signature] = safeTags;
  }
  if (rating !== undefined) {
    jsonDb!.keyRatings[key_signature] = sanitizeRating(rating, 3);
  }

  if (cast_kana !== undefined) {
    const safeCastKana = typeof cast_kana === 'string' ? cast_kana.slice(0, 1000) : null;
    const movies = jsonDb!.movies;

    let targetCastVal: string | null = null;
    let matchFields: string[] = ['cast'];
    try {
      const parsedKeyValues = JSON.parse(key_signature);
      if (parsedKeyValues && typeof parsedKeyValues === 'object' && !Array.isArray(parsedKeyValues)) {
        const filteredFields = Object.keys(parsedKeyValues).filter((k) =>
          ALLOWED_KEY_GROUP_FIELDS.has(k)
        );
        if (filteredFields.length > 0) {
          matchFields = filteredFields;
        }
        if (typeof parsedKeyValues.cast === 'string') {
          targetCastVal = parsedKeyValues.cast;
        }
      }
    } catch (e) {
      console.error('Failed to parse key_signature in updateKeyItemDetails:', e);
    }

    for (const movie of movies) {
      const combinations = buildKeyCombinations(movie, matchFields);
      const isMatch = combinations.some((comb) => JSON.stringify(comb) === key_signature);
      if (isMatch) {
        if (targetCastVal && movie.cast) {
          const castSplits = movie.cast.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean);
          const kanaSplits = movie.cast_kana ? movie.cast_kana.split(/[,|、|，]/).map((s) => s.trim()).filter(Boolean) : [];
          const idx = castSplits.findIndex((c) => c === targetCastVal!.trim());

          if (idx !== -1) {
            const updatedKanaSplits = [...kanaSplits];
            while (updatedKanaSplits.length <= idx) {
              const lastKana = updatedKanaSplits.length > 0 ? updatedKanaSplits[updatedKanaSplits.length - 1] : '';
              updatedKanaSplits.push(lastKana);
            }
            updatedKanaSplits[idx] = safeCastKana || '';
            movie.cast_kana = updatedKanaSplits.join(',');
          } else {
            movie.cast_kana = safeCastKana;
          }
        } else {
          movie.cast_kana = safeCastKana;
        }

        movie.updated_at = new Date().toISOString();
      }
    }
  }

  saveDatabase();
}

export function resetAllData(): AppSettings {
  if (!jsonDb) initDatabase();

  const currentDbName = jsonDb!.settings.database_name || 'アルバム_00';

  jsonDb = {
    settings: {
      ...DEFAULT_APP_SETTINGS,
      database_name: currentDbName,
    },
    movies: [],
    keyRatings: createSafeRecord<number>(),
    keyTags: createSafeRecord<string>(),
  };

  saveDatabase();
  return jsonDb.settings;
}

/**
 * Scans all database JSON files to collect referenced summary image filenames,
 * then safely deletes orphan thumbnail files from the thumbnails directory.
 * A 1-hour grace period is applied to avoid deleting newly created uncommitted images.
 */
export async function cleanOrphanThumbnails(): Promise<{ deletedCount: number }> {
  const thumbDir = path.join(app.getPath('userData'), 'thumbnails');
  if (!fs.existsSync(thumbDir)) {
    return { deletedCount: 0 };
  }

  const dbDir = getDbDir();
  const usedFilenames = new Set<string>();

  // Collect all summary_image_path references across all database JSON files
  try {
    const dbFiles = fs.readdirSync(dbDir).filter((file) => file.endsWith('.json') && file !== 'databases.json');
    for (const file of dbFiles) {
      const fullPath = path.join(dbDir, file);
      try {
        const raw = fs.readFileSync(fullPath, 'utf-8');
        const dbContent = JSON.parse(raw);
        if (dbContent && Array.isArray(dbContent.movies)) {
          for (const m of dbContent.movies) {
            if (m.summary_image_path) {
              const basename = path.basename(m.summary_image_path).toLowerCase();
              usedFilenames.add(basename);
            }
            if (m.timeline_image_path) {
              const basename = path.basename(m.timeline_image_path).toLowerCase();
              usedFilenames.add(basename);
            }
          }
        }
      } catch (err) {
        console.warn(`[cleanOrphanThumbnails] Could not read db file ${file}:`, err);
      }
    }
  } catch (err) {
    console.error('[cleanOrphanThumbnails] Failed to read db directory:', err);
    return { deletedCount: 0 };
  }

  let deletedCount = 0;
  const ONE_HOUR_MS = 60 * 60 * 1000;
  const now = Date.now();

  try {
    const files = fs.readdirSync(thumbDir);
    for (const filename of files) {
      if (filename.startsWith('.')) continue;

      const lowerName = filename.toLowerCase();
      // Only check thumbnail image files
      if (!/\.(png|jpe?g|webp|bmp)$/i.test(lowerName)) continue;

      // If referenced in any database, keep it
      if (usedFilenames.has(lowerName)) continue;

      const fullThumbPath = path.join(thumbDir, filename);
      try {
        const stat = fs.statSync(fullThumbPath);
        // Only delete files older than 1 hour (grace period)
        if (now - stat.mtimeMs > ONE_HOUR_MS) {
          fs.unlinkSync(fullThumbPath);
          deletedCount++;
        }
      } catch (statErr) {
        console.warn(`[cleanOrphanThumbnails] Failed to inspect/delete ${filename}:`, statErr);
      }
    }
  } catch (err) {
    console.error('[cleanOrphanThumbnails] Failed to read thumbnails directory:', err);
  }

  if (deletedCount > 0) {
    console.log(`[cleanOrphanThumbnails] Cleaned up ${deletedCount} orphan thumbnail image(s).`);
  }

  return { deletedCount };
}

