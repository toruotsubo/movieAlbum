export type ThemeSetting = 'dark' | 'light' | 'auto';

export type GroupingFieldId =
  | 'title'
  | 'genre'
  | 'cast'
  | 'release'
  | 'custom_field_1'
  | 'custom_field_2'
  | 'custom_field_3';

export const GROUPING_FIELD_IDS: readonly GroupingFieldId[] = [
  'title',
  'genre',
  'cast',
  'release',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
] as const;

export const DEFAULT_GROUPING_FIELDS: GroupingFieldId[] = [
  'title',
  'genre',
  'cast',
  'release',
];

export interface AppSettings {
  id: number;
  is_initialized: boolean;
  genre_label?: string | null;
  cast_label?: string | null;
  custom_field_1_name: string | null;
  custom_field_2_name: string | null;
  custom_field_3_name: string | null;
  custom_field_1_display_in_list?: boolean;
  custom_field_2_display_in_list?: boolean;
  custom_field_3_display_in_list?: boolean;
  key_fields: string[]; // JSON array stored in DB
  field_order?: string[]; // Order of metadata fields
  autocomplete_fields?: string[]; // Fields to auto-complete from directory/file names on new registration
  grouping_fields?: GroupingFieldId[]; // Fields used to match movies when grouping is enabled
  language?: 'auto' | 'ja' | 'en' | 'zh-CN' | 'zh-TW' | null; // Language setting
  theme?: ThemeSetting | null; // Color theme setting
  hover_preview_enabled?: boolean; // Play 4s loop preview on thumbnail hover
  database_name?: string;
}

export interface DatabaseInfo {
  id: string;
  name: string;
}

export interface DatabaseState {
  databases: DatabaseInfo[];
  activeId: string;
}

export type SaveSettingsInput = Partial<Omit<AppSettings, 'id'>>;

export const DEFAULT_APP_SETTINGS: AppSettings = {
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
  key_fields: ['genre'],
  field_order: [
    'title',
    'rating',
    'genre',
    'cast',
    'release_year',
    'release_date',
    'custom_field_1',
    'custom_field_2',
    'custom_field_3',
  ],
  autocomplete_fields: [],
  grouping_fields: [...DEFAULT_GROUPING_FIELDS],
  language: 'auto',
  theme: 'dark',
  hover_preview_enabled: true,
  database_name: 'アルバム_00',
};

export interface Movie {
  id: number;
  file_path: string;
  file_name: string;
  summary_image_path: string | null;
  timeline_image_path?: string | null;
  title: string | null;
  genre: string | null;
  cast: string | null;
  cast_kana: string | null;
  release_year: number | null;
  release_date: string | null; // MM-DD
  rating: number; // 1 to 5
  comment: string | null;
  tags?: string | null;
  custom_field_1: string | null;
  custom_field_2: string | null;
  custom_field_3: string | null;
  duration: number | null;
  captured_time?: number | null;
  width?: number | null;
  height?: number | null;
  frame_rate?: number | null;
  file_size?: number | null;
  is_grouped?: boolean;
  group_id?: string | null;
  parent_movie_id?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface KeyItemGroup {
  key_signature: string; // JSON string e.g. {"genre":"Action","cast":"ActorA"}
  key_values: Record<string, string>; // e.g. { genre: "Action", cast: "ActorA" }
  sort_key?: string;
  summary_image_path: string | null;
  rating: number; // Key item rating (1-5)
  movie_count: number;
  tags?: string | null;
}

export interface UpdateKeyItemInput {
  key_signature: string;
  cast_kana?: string | null;
  tags?: string | null;
  rating?: number;
}

export interface DroppedVideoFile {
  filePath: string;
  fileName: string;
}

export interface CreateMovieInput {
  file_path: string;
  file_name: string;
  summary_image_path?: string | null;
  timeline_image_path?: string | null;
  title?: string | null;
  genre?: string | null;
  cast?: string | null;
  cast_kana?: string | null;
  release_year?: number | null;
  release_date?: string | null;
  rating?: number;
  comment?: string | null;
  tags?: string | null;
  custom_field_1?: string | null;
  custom_field_2?: string | null;
  custom_field_3?: string | null;
  duration?: number | null;
  captured_time?: number | null;
  width?: number | null;
  height?: number | null;
  frame_rate?: number | null;
  file_size?: number | null;
  is_grouped?: boolean;
  group_id?: string | null;
  parent_movie_id?: number | null;
}

export interface UpdateMovieInput extends Partial<CreateMovieInput> {
  id: number;
}

// Available fields that can be chosen as key items (excluding 'comment')
export const ALL_BASE_FIELDS = [
  { id: 'title', label: 'タイトル' },
  { id: 'genre', label: 'カテゴリ' },
  { id: 'cast', label: '名前' },
  { id: 'release_year', label: '公開年' },
  { id: 'release_date', label: '公開月日' },
  { id: 'rating', label: '評価' },
] as const;

export const DEFAULT_FIELD_ORDER = [
  'title',
  'rating',
  'genre',
  'cast',
  'release_year',
  'release_date',
  'custom_field_1',
  'custom_field_2',
  'custom_field_3',
];

