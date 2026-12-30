'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Movie, AppSettings, DroppedVideoFile } from '../lib/types';
import { split8DigitYear, findKanaForCast } from '../lib/utils';
import { Save, X, Trash2, Info } from 'lucide-react';
import { useApp } from './AppProvider';
import { ConfirmModal } from './ConfirmModal';
import { VideoThumbnailPlayer, VideoThumbnailPlayerHandle } from './movie-form/VideoThumbnailPlayer';
import { MovieMetadataFields, MovieFormData } from './movie-form/MovieMetadataFields';
import { useFocusTrap } from '../lib/useFocusTrap';

interface MovieFormModalProps {
  isOpen: boolean;
  movie: Partial<Movie> | null;
  batchFiles?: DroppedVideoFile[] | null;
  settings: AppSettings | null;
  onSave: (movieData: Partial<Movie>) => Promise<void> | void;
  onSaveBatch?: (
    commonData: Partial<Movie>,
    files: DroppedVideoFile[],
    onProgress: (current: number, total: number) => void
  ) => Promise<void>;
  onDelete?: (id: number) => Promise<void>;
  onClose: () => void;
}

interface MovieFormModalContentProps {
  movie: Partial<Movie> | null;
  batchFiles?: DroppedVideoFile[] | null;
  settings: AppSettings | null;
  onSave: (movieData: Partial<Movie>) => Promise<void> | void;
  onSaveBatch?: (
    commonData: Partial<Movie>,
    files: DroppedVideoFile[],
    onProgress: (current: number, total: number) => void
  ) => Promise<void>;
  onDelete?: (id: number) => Promise<void>;
  onClose: () => void;
}

const MovieFormModalContent: React.FC<MovieFormModalContentProps> = ({
  movie,
  batchFiles,
  settings,
  onSave,
  onSaveBatch,
  onDelete,
  onClose,
}) => {
  const { showKana, t, movies } = useApp();
  const playerRef = useRef<VideoThumbnailPlayerHandle>(null);
  const modalRef = useFocusTrap<HTMLDivElement>(true);
  const isBatchMode = Boolean(batchFiles && batchFiles.length > 1);

  // Form State (initialized synchronously from movie so first render has accurate data)
  const [formData, setFormData] = useState<MovieFormData>(() => {
    if (!movie) {
      return {
        title: '',
        genre: '',
        cast: '',
        castKana: '',
        releaseYear: '',
        releaseDate: '',
        rating: 3,
        comment: '',
        tags: '',
        custom1: '',
        custom2: '',
        custom3: '',
        isGrouped: false,
      };
    }

    let initYear: number | string = movie.release_year ?? '';
    let initDate: string = movie.release_date || '';
    const splitResult = split8DigitYear(initYear);
    if (splitResult) {
      initYear = splitResult.year;
      initDate = splitResult.date;
    }

    const isInitiallyGrouped = isBatchMode
      ? false
      : Boolean(
          movie.is_grouped ||
          movie.group_id ||
          movie.parent_movie_id ||
          (movie.id && movies.some((m) => m.parent_movie_id === movie.id))
        );

    return {
      title: isBatchMode ? '' : movie.title || movie.file_name || '',
      genre: movie.genre || '',
      cast: movie.cast || '',
      castKana: movie.cast_kana || '',
      releaseYear: initYear,
      releaseDate: initDate,
      rating: movie.rating || 3,
      comment: movie.comment || '',
      tags: movie.tags || '',
      custom1: movie.custom_field_1 || '',
      custom2: movie.custom_field_2 || '',
      custom3: movie.custom_field_3 || '',
      isGrouped: isInitiallyGrouped,
    };
  });

  // Media & Metadata State (initialized synchronously from movie to prevent stale/null props on mount)
  const [summaryImagePath, setSummaryImagePath] = useState<string | null>(
    () => movie?.summary_image_path || null
  );
  const [timelineImagePath, setTimelineImagePath] = useState<string | null>(
    () => movie?.timeline_image_path || null
  );
  const [isGeneratingTimeline, setIsGeneratingTimeline] = useState(false);
  const [capturedTime, setCapturedTime] = useState<number | null>(
    () => (movie?.captured_time !== undefined ? movie.captured_time : null)
  );
  const [duration, setDuration] = useState<number | null>(() => movie?.duration || null);
  const [width, setWidth] = useState<number | null>(() => movie?.width || null);
  const [height, setHeight] = useState<number | null>(() => movie?.height || null);
  const [frameRate, setFrameRate] = useState<number | null>(() => movie?.frame_rate || null);
  const [fileSize, setFileSize] = useState<number | null>(() => movie?.file_size || null);
  const [videoCodec, setVideoCodec] = useState<string | null>(null);

  const timelinePromiseRef = useRef<Promise<string | null> | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ current: number; total: number } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [errorModalState, setErrorModalState] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
  } | null>(null);

  // Extract metadata & generate 8-point timeline image when missing on mount (single mode only)
  useEffect(() => {
    if (isBatchMode || !movie) return;

    let cancelled = false;

    if (movie.file_path && window.api?.extractMetadata) {
      window.api
        .extractMetadata(movie.file_path)
        .then((meta) => {
          if (cancelled || !meta) return;
          if (meta.file_size) setFileSize(meta.file_size);
          if (meta.duration && (!movie.duration || movie.duration <= 0)) setDuration(meta.duration);
          if (meta.width) setWidth(meta.width);
          if (meta.height) setHeight(meta.height);
          if (meta.frame_rate && (!movie.frame_rate || movie.frame_rate <= 0)) setFrameRate(meta.frame_rate);
          if (meta.video_codec) setVideoCodec(meta.video_codec);
        })
        .catch((err) => console.warn('Failed to extract metadata in modal:', err));
    }

    if (!movie.timeline_image_path && movie.file_path && window.api?.generateTimelineThumbnail) {
      setIsGeneratingTimeline(true);
      timelinePromiseRef.current = window.api
        .generateTimelineThumbnail(
          movie.file_path,
          movie.duration || null,
          movie.width || null,
          movie.height || null
        )
        .then((res) => {
          if (cancelled) return res?.imagePath || null;
          if (res?.imagePath) {
            setTimelineImagePath(res.imagePath);
            if (res.duration && (!movie.duration || movie.duration <= 0)) setDuration(res.duration);
            if (res.width && !movie.width) setWidth(res.width);
            if (res.height && !movie.height) setHeight(res.height);
            return res.imagePath;
          }
          return null;
        })
        .catch((err) => {
          console.warn('Failed to generate timeline thumbnail in modal:', err);
          return null;
        })
        .finally(() => {
          if (!cancelled) {
            setIsGeneratingTimeline(false);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const handleFieldChange = <K extends keyof MovieFormData>(field: K, value: MovieFormData[K]) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'cast' && showKana && typeof value === 'string') {
        const autoKana = findKanaForCast(value, movies, prev.castKana);
        if (autoKana) {
          next.castKana = autoKana;
        }
      }
      return next;
    });
  };

  const handleToggleGrouping = () => {
    setFormData((prev) => ({ ...prev, isGrouped: !prev.isGrouped }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      let finalYear: number | null = null;
      let targetDateStr = formData.releaseDate;
      const splitResult = split8DigitYear(formData.releaseYear);
      if (splitResult) {
        finalYear = splitResult.year;
        targetDateStr = splitResult.date;
      } else if (typeof formData.releaseYear === 'number') {
        finalYear = formData.releaseYear;
      } else if (typeof formData.releaseYear === 'string' && formData.releaseYear.trim() !== '') {
        const parsed = parseInt(formData.releaseYear.trim(), 10);
        if (!isNaN(parsed)) finalYear = parsed;
      }

      let finalDate: string | null = null;
      if (targetDateStr && targetDateStr.trim() !== '') {
        const match = targetDateStr.trim().match(/^(\d{1,2})[-/](\d{1,2})$/);
        if (match) {
          const m = match[1].padStart(2, '0');
          const d = match[2].padStart(2, '0');
          finalDate = `${m}-${d}`;
        } else {
          finalDate = targetDateStr.trim();
        }
      }

      if (isBatchMode && batchFiles && onSaveBatch) {
        const commonPayload: Partial<Movie> = {
          title: formData.title.trim() || null,
          genre: formData.genre.trim() || null,
          cast: formData.cast.trim() || null,
          cast_kana: formData.castKana.trim() || null,
          release_year: finalYear,
          release_date: finalDate,
          rating: formData.rating,
          comment: formData.comment.trim() || null,
          tags: formData.tags.trim() || null,
          custom_field_1: formData.custom1.trim() || null,
          custom_field_2: formData.custom2.trim() || null,
          custom_field_3: formData.custom3.trim() || null,
          is_grouped: formData.isGrouped,
        };

        setSaveProgress({ current: 1, total: batchFiles.length });
        await onSaveBatch(commonPayload, batchFiles, (current, total) => {
          setSaveProgress({ current, total });
        });
        onClose();
        return;
      }

      let finalImagePath = summaryImagePath;
      let finalCapturedTime = capturedTime;

      // If inline video player is currently active, capture its current frame and timestamp
      if (playerRef.current) {
        const captured = await playerRef.current.captureFrame();
        if (captured) {
          finalImagePath = captured;
          const activePlayerTime = playerRef.current.getCurrentTime();
          if (activePlayerTime !== null) {
            finalCapturedTime = activePlayerTime;
          }
        }
      }

      let finalTimelineImagePath = timelineImagePath;
      if (!finalTimelineImagePath && timelinePromiseRef.current) {
        finalTimelineImagePath = await timelinePromiseRef.current;
      }

      const payload: Partial<Movie> = {
        ...movie,
        title: formData.title.trim() || movie?.file_name || null,
        genre: formData.genre.trim() || null,
        cast: formData.cast.trim() || null,
        cast_kana: formData.castKana.trim() || null,
        release_year: finalYear,
        release_date: finalDate,
        rating: formData.rating,
        comment: formData.comment.trim() || null,
        tags: formData.tags.trim() || null,
        custom_field_1: formData.custom1.trim() || null,
        custom_field_2: formData.custom2.trim() || null,
        custom_field_3: formData.custom3.trim() || null,
        is_grouped: formData.isGrouped,
        summary_image_path: finalImagePath,
        timeline_image_path: finalTimelineImagePath,
        captured_time: finalCapturedTime,
        duration,
        width,
        height,
        frame_rate: frameRate,
        file_size: fileSize,
      };

      await onSave(payload);
      onClose();
    } finally {
      setIsSaving(false);
      setSaveProgress(null);
    }
  };

  const handleDelete = () => {
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = async () => {
    if (!movie?.id) return;
    if (onDelete) {
      await onDelete(movie.id);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div ref={modalRef} className="glass-card w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-700/60 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-700/60 bg-slate-50/90 dark:bg-slate-900/60">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {!isBatchMode && movie?.id ? t('form_edit_title') : t('form_add_title')}
          </h2>
          <button
            onClick={onClose}
            disabled={isSaving}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-50 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {isBatchMode && batchFiles ? (
            <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-100">
              <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <p className="text-sm leading-relaxed">
                {t('form_multi_notice', { count: batchFiles.length })}
              </p>
            </div>
          ) : (
            /* Video Player & Thumbnail Capture */
            <VideoThumbnailPlayer
              ref={playerRef}
              filePath={movie?.file_path}
              summaryImagePath={summaryImagePath}
              timelineImagePath={timelineImagePath}
              isGeneratingTimeline={isGeneratingTimeline}
              capturedTime={capturedTime}
              presetDuration={duration}
              presetFrameRate={frameRate}
              videoWidth={width}
              videoHeight={height}
              videoCodec={videoCodec}
              onSummaryImageChange={(img, time) => {
                setSummaryImagePath(img);
                if (time !== null) setCapturedTime(time);
              }}
              onMetadataExtracted={(meta) => {
                if (meta.duration && meta.duration > 0) setDuration(meta.duration);
                if (meta.width) setWidth(meta.width);
                if (meta.height) setHeight(meta.height);
                if (meta.frame_rate && meta.frame_rate > 0) setFrameRate(meta.frame_rate);
              }}
              onErrorModal={(title, description) => {
                setErrorModalState({ isOpen: true, title, description });
              }}
            />
          )}

          {/* Form Fields */}
          <MovieMetadataFields
            formData={formData}
            settings={settings}
            showKana={showKana}
            titlePlaceholder={isBatchMode ? t('form_multi_title_placeholder') : undefined}
            onFieldChange={handleFieldChange}
            onToggleGrouping={handleToggleGrouping}
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-700/60 bg-slate-50/90 dark:bg-slate-900/60">
          <div>
            {!isBatchMode && movie?.id && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleDelete}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-300 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/40 dark:bg-red-600/10 dark:text-red-400 dark:hover:bg-red-600/20 text-sm font-medium transition-colors"
                title={t('delete')}
              >
                <Trash2 className="w-4 h-4" />
                <span>{t('delete')}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-50 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/80 transition-colors"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium shadow-lg shadow-blue-500/25 transition-all"
            >
              <Save className="w-4 h-4" />
              <span>
                {isSaving
                  ? saveProgress
                    ? t('saving_progress', saveProgress)
                    : t('saving')
                  : t('save')}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <ConfirmModal
          isOpen={showDeleteConfirm}
          title={t('delete')}
          description={t('confirmDelete')}
          confirmText={t('delete')}
          variant="danger"
          onConfirm={handleConfirmDelete}
          onClose={() => setShowDeleteConfirm(false)}
        />
      )}

      {/* Error / Alert Modal */}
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
    </div>
  );
};

export const MovieFormModal: React.FC<MovieFormModalProps> = ({
  isOpen,
  movie,
  batchFiles,
  settings,
  onSave,
  onSaveBatch,
  onDelete,
  onClose,
}) => {
  const isBatchMode = Boolean(batchFiles && batchFiles.length > 1);
  if (!isOpen || (!movie && !isBatchMode)) return null;

  const movieKey = isBatchMode && batchFiles
    ? `batch-${batchFiles.map((f) => f.filePath).join('|')}`
    : movie?.id != null
      ? `id-${movie.id}`
      : `path-${movie?.file_path || 'new'}`;

  return (
    <MovieFormModalContent
      key={movieKey}
      movie={movie}
      batchFiles={batchFiles}
      settings={settings}
      onSave={onSave}
      onSaveBatch={onSaveBatch}
      onDelete={onDelete}
      onClose={onClose}
    />
  );
};
