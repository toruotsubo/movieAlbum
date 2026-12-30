'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppSettings, Movie, KeyItemGroup, DatabaseInfo, DatabaseState, DroppedVideoFile } from '../lib/types';
import { Navbar } from './Navbar';
import { TitleBar } from './TitleBar';
import { InitialSetupModal } from './InitialSetupModal';
import { MovieFormModal } from './MovieFormModal';
import { KeyItemFormModal } from './KeyItemFormModal';
import { ConfirmModal } from './ConfirmModal';
import { DragDropWrapper } from './DragDropWrapper';
import { isVideoFile, findInitialCastKana, extractAutocompleteFieldsFromPath } from '../lib/utils';

import { Language, TranslationKey, t as translate } from '../lib/translations';

interface AppContextType {
  settings: AppSettings | null;
  movies: Movie[];
  keyGroups: KeyItemGroup[];
  databaseState: DatabaseState;
  loading: boolean;
  lang: Language;
  showKana: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  refreshData: () => Promise<void>;
  switchDatabase: (id: string) => Promise<void>;
  createDatabase: (name?: string) => Promise<void>;
  duplicateDatabase: (name?: string) => Promise<void>;
  deleteDatabase: (id: string) => Promise<void>;
  updateMovieRating: (id: number, rating: number) => Promise<void>;
  updateKeyItemRating: (signature: string, rating: number) => Promise<void>;
  openMoviePlayer: (filePath: string) => Promise<void>;
  openEditMovieModal: (movie: Partial<Movie>) => void;
  openEditKeyItemModal: (group: KeyItemGroup) => void;
  openSettingsModal: () => void;
  resetData: () => Promise<void>;
  deleteMovie: (id: number) => Promise<void>;
  headerMovieCount: number | null;
  setHeaderMovieCount: (count: number | null) => void;
  headerFilterText: string | null;
  setHeaderFilterText: (text: string | null) => void;
  headerSelectedTags: string[];
  setHeaderSelectedTags: (tags: string[]) => void;
  onRemoveHeaderTag: ((tag: string) => void) | null;
  setOnRemoveHeaderTag: (handler: ((tag: string) => void) | null) => void;
}

const AppContext = createContext<AppContextType | null>(null);

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [keyGroups, setKeyGroups] = useState<KeyItemGroup[]>([]);
  const [databaseState, setDatabaseState] = useState<DatabaseState>({ databases: [], activeId: '' });
  const [loading, setLoading] = useState(true);
  const [headerMovieCount, setHeaderMovieCount] = useState<number | null>(null);
  const [headerFilterText, setHeaderFilterText] = useState<string | null>(null);
  const [headerSelectedTags, setHeaderSelectedTags] = useState<string[]>([]);
  const [onRemoveHeaderTag, setOnRemoveHeaderTagState] = useState<((tag: string) => void) | null>(null);
  const setOnRemoveHeaderTag = React.useCallback((handler: ((tag: string) => void) | null) => {
    setOnRemoveHeaderTagState(() => handler);
  }, []);
  const [detectedLang, setDetectedLang] = useState<Language>('ja');
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('dark');

  // Detect OS Language & Color Scheme
  useEffect(() => {
    if (typeof window !== 'undefined' && window.navigator) {
      const navLang = (window.navigator.language || '').toLowerCase();
      if (navLang.startsWith('ja')) {
        setDetectedLang('ja');
      } else if (navLang.startsWith('zh-tw') || navLang.startsWith('zh-hk') || navLang.startsWith('zh-mo') || navLang.includes('hant')) {
        setDetectedLang('zh-TW');
      } else if (navLang.startsWith('zh')) {
        setDetectedLang('zh-CN');
      } else {
        setDetectedLang('en');
      }
    }

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      setSystemTheme(mediaQuery.matches ? 'dark' : 'light');
      const handleChange = (e: MediaQueryListEvent) => {
        setSystemTheme(e.matches ? 'dark' : 'light');
      };
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
  }, []);

  const resolvedTheme: 'dark' | 'light' = React.useMemo(() => {
    if (settings?.theme === 'light') return 'light';
    if (settings?.theme === 'auto') return systemTheme;
    return 'dark';
  }, [settings?.theme, systemTheme]);

  // Apply theme class to document root and cache for initial load
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isDark = resolvedTheme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = resolvedTheme;
    try {
      localStorage.setItem('movie_album_theme', resolvedTheme);
    } catch {}
  }, [resolvedTheme]);

  const currentLang: Language = React.useMemo(() => {
    if (settings?.language === 'ja') return 'ja';
    if (settings?.language === 'en') return 'en';
    if (settings?.language === 'zh-CN') return 'zh-CN';
    if (settings?.language === 'zh-TW') return 'zh-TW';
    return detectedLang;
  }, [settings?.language, detectedLang]);

  const showKana = currentLang === 'ja';

  const tFunc = React.useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => {
      return translate(key, currentLang, params);
    },
    [currentLang]
  );

  // Modal States
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [activeMovie, setActiveMovie] = useState<Partial<Movie> | null>(null);
  const [batchFiles, setBatchFiles] = useState<DroppedVideoFile[] | null>(null);
  const isBatchSavingRef = React.useRef(false);

  const [isKeyItemFormOpen, setIsKeyItemFormOpen] = useState(false);
  const [activeKeyGroup, setActiveKeyGroup] = useState<KeyItemGroup | null>(null);

  const [errorModalState, setErrorModalState] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
  } | null>(null);

  const refreshData = async () => {
    if (typeof window === 'undefined' || !window.api) {
      setLoading(false);
      return;
    }
    try {
      if (window.api.getDatabaseState) {
        const dbState = await window.api.getDatabaseState();
        setDatabaseState(dbState);
      }

      const currentSettings = await window.api.getSettings();
      setSettings(currentSettings);

      if (!currentSettings.is_initialized) {
        setIsSettingsOpen(true);
      }

      const allMovies = await window.api.getMovies();
      setMovies(allMovies);

      const groups = await window.api.getKeyItemGroups();
      setKeyGroups(groups);
    } catch (err) {
      console.error('Failed to load application data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  const clearPageFilters = () => {
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem('movie_manager_key_items_page_state');
        sessionStorage.removeItem('movie_manager_movies_page_state');
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const key = sessionStorage.key(i);
          if (key && key.startsWith('movie_manager_key_items_page_state_')) {
            sessionStorage.removeItem(key);
          }
        }
      } catch (e) {
        console.error('Failed to clear sessionStorage filters:', e);
      }
    }
    setHeaderFilterText(null);
    setHeaderSelectedTags([]);
  };

  const handleSwitchDatabase = async (id: string) => {
    if (window.api?.switchDatabase) {
      setLoading(true);
      clearPageFilters();
      try {
        const res = await window.api.switchDatabase(id);
        setDatabaseState(res.state);
        setSettings(res.settings);
        await refreshData();
      } catch (err) {
        console.error('Failed to switch database:', err);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleCreateDatabase = async (name?: string) => {
    if (window.api?.createDatabase) {
      setLoading(true);
      clearPageFilters();
      try {
        const res = await window.api.createDatabase(name);
        setDatabaseState(res.state);
        setSettings(res.settings);
        await refreshData();
      } catch (err) {
        console.error('Failed to create database:', err);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleDuplicateDatabase = async (name?: string) => {
    if (window.api?.duplicateDatabase) {
      setLoading(true);
      clearPageFilters();
      try {
        const res = await window.api.duplicateDatabase(name);
        setDatabaseState(res.state);
        setSettings(res.settings);
        await refreshData();
      } catch (err) {
        console.error('Failed to duplicate database:', err);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleDeleteDatabase = async (id: string) => {
    if (window.api?.deleteDatabase) {
      setLoading(true);
      clearPageFilters();
      try {
        const res = await window.api.deleteDatabase(id);
        setDatabaseState(res.state);
        setSettings(res.settings);
        await refreshData();
      } catch (err) {
        console.error('Failed to delete database:', err);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleSaveSettings = async (newSettings: any) => {
    if (window.api) {
      const updated = await window.api.saveSettings(newSettings);
      setSettings(updated);
      await refreshData();
    }
    setIsSettingsOpen(false);
  };

  const handleCancelInitialSetup = async () => {
    if (window.api && settings && !settings.is_initialized) {
      const updated = await window.api.saveSettings({
        ...settings,
        is_initialized: true,
      });
      setSettings(updated);
      await refreshData();
    }
    setIsSettingsOpen(false);
  };

  const updateMovieRating = async (id: number, rating: number) => {
    // Optimistic Update
    setMovies((prev) => prev.map((m) => (m.id === id ? { ...m, rating } : m)));
    if (window.api) {
      await window.api.updateMovieRating(id, rating);
      await refreshData();
    }
  };

  const updateKeyItemRating = async (signature: string, rating: number) => {
    // Optimistic Update
    setKeyGroups((prev) =>
      prev.map((g) => (g.key_signature === signature ? { ...g, rating } : g))
    );
    if (window.api) {
      await window.api.updateKeyItemRating(signature, rating);
      await refreshData();
    }
  };

  const openMoviePlayer = async (filePath: string) => {
    if (window.api) {
      const result = await window.api.openMoviePlayer(filePath);
      if (!result.success) {
        const msg =
          result.code === 'FILE_NOT_FOUND'
            ? tFunc('error_file_not_found')
            : tFunc('error_player_launch_failed');
        setErrorModalState({
          isOpen: true,
          title: tFunc('error_title'),
          description: msg,
        });
      }
    }
  };

  const openEditMovieModal = (movie: Partial<Movie>) => {
    setBatchFiles(null);
    setActiveMovie(movie);
    setIsFormOpen(true);
  };

  const handleSaveMovie = async (movieData: Partial<Movie>) => {
    if (!window.api) return;
    if (movieData.id) {
      await window.api.updateMovie(movieData as any);
    } else {
      await window.api.addMovie(movieData as any);
    }
    await refreshData();
  };

  const handleSaveBatchMovies = async (
    commonData: Partial<Movie>,
    files: DroppedVideoFile[],
    onProgress: (current: number, total: number) => void
  ) => {
    if (!window.api) return;
    isBatchSavingRef.current = true;
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        onProgress(i + 1, files.length);

        try {
          const existingMovie = window.api.getMovieByPath
            ? await window.api.getMovieByPath(file.filePath)
            : movies.find((m) => m.file_path === file.filePath) || null;

          const fallbackTitle = file.fileName.replace(/\.[^/.]+$/, '') || file.fileName;
          const resolvedTitle = commonData.title || fallbackTitle;

          if (existingMovie) {
            await window.api.updateMovie({
              id: existingMovie.id,
              title: resolvedTitle,
              genre: commonData.genre ?? null,
              cast: commonData.cast ?? null,
              cast_kana: commonData.cast_kana ?? null,
              release_year: commonData.release_year ?? null,
              release_date: commonData.release_date ?? null,
              rating: commonData.rating ?? 3,
              comment: commonData.comment ?? null,
              tags: commonData.tags ?? null,
              custom_field_1: commonData.custom_field_1 ?? null,
              custom_field_2: commonData.custom_field_2 ?? null,
              custom_field_3: commonData.custom_field_3 ?? null,
              is_grouped: commonData.is_grouped ?? false,
            });
          } else {
            let meta = null;
            if (window.api.extractMetadata) {
              try {
                meta = await window.api.extractMetadata(file.filePath);
              } catch (err) {
                console.warn('Failed to extract metadata during batch add:', file.filePath, err);
              }
            }

            let summaryImagePath: string | null = null;
            let capturedTime: number | null = null;
            let duration = meta?.duration || null;

            if (window.api.generateThumbnail) {
              try {
                const targetTime = duration && duration > 0 ? duration * 0.5 : null;
                const thumbRes = await window.api.generateThumbnail(file.filePath, targetTime);
                if (thumbRes?.imagePath) {
                  summaryImagePath = thumbRes.imagePath;
                  if (thumbRes.duration && thumbRes.duration > 0 && (!duration || duration <= 0)) {
                    duration = thumbRes.duration;
                  }
                  capturedTime = Math.max(0.001, thumbRes.targetTime);
                }
              } catch (err) {
                console.warn('Failed to generate summary thumbnail during batch add:', file.filePath, err);
              }
            }

            await window.api.addMovie({
              file_path: file.filePath,
              file_name: file.fileName,
              title: resolvedTitle,
              genre: commonData.genre ?? null,
              cast: commonData.cast ?? null,
              cast_kana: commonData.cast_kana ?? null,
              release_year: commonData.release_year ?? null,
              release_date: commonData.release_date ?? null,
              rating: commonData.rating ?? 3,
              comment: commonData.comment ?? null,
              tags: commonData.tags ?? null,
              custom_field_1: commonData.custom_field_1 ?? null,
              custom_field_2: commonData.custom_field_2 ?? null,
              custom_field_3: commonData.custom_field_3 ?? null,
              is_grouped: commonData.is_grouped ?? false,
              summary_image_path: summaryImagePath,
              captured_time: capturedTime,
              duration,
              width: meta?.width || null,
              height: meta?.height || null,
              frame_rate: meta?.frame_rate || null,
              file_size: meta?.file_size || null,
            });
          }
        } catch (fileErr) {
          console.error('Failed to save dropped video in batch:', file.filePath, fileErr);
        }
      }
    } finally {
      isBatchSavingRef.current = false;
      await refreshData();
    }
  };

  const handleFileDrop = async (filePath: string, fileName: string) => {
    if (isBatchSavingRef.current) return;
    if (!isVideoFile(filePath || fileName)) {
      return;
    }

    let existingMovie = movies.find((m) => m.file_path === filePath);
    if (!existingMovie && window.api) {
      existingMovie = (await window.api.getMovieByPath(filePath)) || undefined;
    }

    if (existingMovie) {
      openEditMovieModal(existingMovie);
    } else {
      let meta = null;
      if (window.api?.extractMetadata) {
        meta = await window.api.extractMetadata(filePath);
      }

      const autocompleted = extractAutocompleteFieldsFromPath(
        filePath,
        fileName,
        settings,
        movies,
        showKana
      );

      openEditMovieModal({
        ...autocompleted,
        file_path: filePath,
        file_name: fileName,
        title: fileName.replace(/\.[^/.]+$/, ''),
        rating: 3,
        duration: meta?.duration || null,
        width: meta?.width || null,
        height: meta?.height || null,
        frame_rate: meta?.frame_rate || null,
        file_size: meta?.file_size || null,
      });
    }
  };

  const handleFilesDrop = (files: DroppedVideoFile[]) => {
    if (isBatchSavingRef.current || files.length === 0) return;
    if (files.length === 1) {
      void handleFileDrop(files[0].filePath, files[0].fileName);
      return;
    }

    const sortedFiles = [...files].sort((a, b) =>
      a.filePath.localeCompare(b.filePath, 'ja')
    );
    const firstFile = sortedFiles[0];
    const autocompleted = extractAutocompleteFieldsFromPath(
      firstFile.filePath,
      firstFile.fileName,
      settings,
      movies,
      showKana
    );

    setActiveMovie({
      ...autocompleted,
      rating: 3,
    });
    setBatchFiles(sortedFiles);
    setIsFormOpen(true);
  };

  const handleResetData = async () => {
    if (window.api) {
      clearPageFilters();
      const resetSettings = await window.api.resetData();
      setSettings(resetSettings);
      await refreshData();
    }
  };

  const openEditKeyItemModal = (group: KeyItemGroup) => {
    setActiveKeyGroup(group);
    setIsKeyItemFormOpen(true);
  };

  const handleSaveKeyItemDetails = async (data: { key_signature: string; cast_kana: string; tags: string; rating?: number }) => {
    if (window.api) {
      await window.api.updateKeyItemDetails(data);
      await refreshData();
    }
  };

  const handleDeleteMovie = async (id: number) => {
    if (window.api) {
      await window.api.deleteMovie(id);
      setMovies((prev) => prev.filter((m) => m.id !== id));
      await refreshData();
    }
  };

  return (
    <AppContext.Provider
      value={{
        settings,
        movies,
        keyGroups,
        databaseState,
        loading,
        lang: currentLang,
        showKana,
        t: tFunc,
        refreshData,
        switchDatabase: handleSwitchDatabase,
        createDatabase: handleCreateDatabase,
        duplicateDatabase: handleDuplicateDatabase,
        deleteDatabase: handleDeleteDatabase,
        updateMovieRating,
        updateKeyItemRating,
        openMoviePlayer,
        openEditMovieModal,
        openEditKeyItemModal,
        openSettingsModal: () => setIsSettingsOpen(true),
        resetData: handleResetData,
        deleteMovie: handleDeleteMovie,
        headerMovieCount,
        setHeaderMovieCount,
        headerFilterText,
        setHeaderFilterText,
        headerSelectedTags,
        setHeaderSelectedTags,
        onRemoveHeaderTag,
        setOnRemoveHeaderTag,
      }}
    >
      <DragDropWrapper onFileDrop={handleFileDrop} onFilesDrop={handleFilesDrop}>
        <TitleBar />
        <Navbar onOpenSettings={() => setIsSettingsOpen(true)} />
        <main className="px-6 py-8">{children}</main>

        <InitialSetupModal
          isOpen={isSettingsOpen}
          currentSettings={settings}
          databaseState={databaseState}
          onSwitchDatabase={handleSwitchDatabase}
          onCreateDatabase={handleCreateDatabase}
          onDuplicateDatabase={handleDuplicateDatabase}
          onDeleteDatabase={handleDeleteDatabase}
          onSave={handleSaveSettings}
          onCancelInitialSetup={handleCancelInitialSetup}
          onResetData={handleResetData}
          onClose={() => setIsSettingsOpen(false)}
        />

        <MovieFormModal
          isOpen={isFormOpen}
          movie={activeMovie}
          batchFiles={batchFiles}
          settings={settings}
          onSave={handleSaveMovie}
          onSaveBatch={handleSaveBatchMovies}
          onDelete={handleDeleteMovie}
          onClose={() => {
            setIsFormOpen(false);
            setActiveMovie(null);
            setBatchFiles(null);
          }}
        />

        <KeyItemFormModal
          isOpen={isKeyItemFormOpen}
          group={activeKeyGroup}
          initialCastKana={findInitialCastKana(activeKeyGroup, movies)}
          onSave={handleSaveKeyItemDetails}
          onClose={() => {
            setIsKeyItemFormOpen(false);
            setActiveKeyGroup(null);
          }}
        />

        {errorModalState && (
          <ConfirmModal
            isOpen={errorModalState.isOpen}
            title={errorModalState.title}
            description={errorModalState.description}
            confirmText="OK"
            showCancel={false}
            variant="danger"
            onConfirm={() => setErrorModalState(null)}
            onClose={() => setErrorModalState(null)}
          />
        )}
      </DragDropWrapper>
    </AppContext.Provider>
  );
};
