'use client';

import React, { useRef, useState, useEffect, useMemo, forwardRef, useImperativeHandle } from 'react';
import { formatMediaUrl, isUnsupportedInlinePlayback, isCodecUnsupportedInBrowser, TIMELINE_RATIOS } from '../../lib/utils';
import { clsx } from 'clsx';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Camera,
  Film,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../AppProvider';

export interface VideoThumbnailPlayerHandle {
  captureFrame: () => Promise<string | null>;
  getCurrentTime: () => number | null;
}

interface VideoThumbnailPlayerProps {
  filePath?: string | null;
  summaryImagePath: string | null;
  timelineImagePath?: string | null;
  isGeneratingTimeline?: boolean;
  capturedTime: number | null;
  presetDuration?: number | null;
  presetFrameRate?: number | null;
  videoWidth?: number | null;
  videoHeight?: number | null;
  videoCodec?: string | null;
  onSummaryImageChange: (imagePath: string | null, capturedTime: number | null) => void;
  onMetadataExtracted?: (meta: { duration?: number; width?: number; height?: number; frame_rate?: number }) => void;
  onErrorModal: (title: string, description: string) => void;
}

/**
 * Draw video frame onto a 720x405 canvas preserving original aspect ratio (letterbox/pillarbox)
 */
function drawVideoFrameContain(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  targetW = 720,
  targetH = 405
) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, targetW, targetH);

  const videoW = video.videoWidth || targetW;
  const videoH = video.videoHeight || targetH;

  const scale = Math.min(targetW / videoW, targetH / videoH);
  const drawW = Math.round(videoW * scale);
  const drawH = Math.round(videoH * scale);
  const dx = Math.round((targetW - drawW) / 2);
  const dy = Math.round((targetH - drawH) / 2);

  ctx.drawImage(video, dx, dy, drawW, drawH);
}

export const VideoThumbnailPlayer = forwardRef<VideoThumbnailPlayerHandle, VideoThumbnailPlayerProps>(
  (
    {
      filePath,
      summaryImagePath,
      timelineImagePath,
      isGeneratingTimeline = false,
      capturedTime,
      presetDuration,
      presetFrameRate,
      videoWidth,
      videoHeight,
      videoCodec,
      onSummaryImageChange,
      onMetadataExtracted,
      onErrorModal,
    },
    ref
  ) => {
    const { t, openMoviePlayer } = useApp();
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const videoNoFrameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [isPlayingVideo, setIsPlayingVideo] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(capturedTime || 0);
    const [duration, setDuration] = useState(presetDuration || 0);
    const [frameRate, setFrameRate] = useState(presetFrameRate || 30);
    const [isCapturing, setIsCapturing] = useState(false);
    const [isProcessingFFmpeg, setIsProcessingFFmpeg] = useState(false);
    const [isAutoGeneratingSummary, setIsAutoGeneratingSummary] = useState(false);
    const [videoError, setVideoError] = useState<string | null>(null);
    const [runtimeUnsupported, setRuntimeUnsupported] = useState(false);

    const isUnsupportedExt = isUnsupportedInlinePlayback(filePath);
    const isUnsupportedCodec = useMemo(
      () => isCodecUnsupportedInBrowser(filePath, videoCodec),
      [filePath, videoCodec]
    );
    const isUnsupportedPlayback = isUnsupportedExt || isUnsupportedCodec || runtimeUnsupported;
    const videoSrc = formatMediaUrl(filePath, false);
    const imageSrc = useMemo(() => formatMediaUrl(summaryImagePath), [summaryImagePath]);
    const timelineImageSrc = useMemo(() => formatMediaUrl(timelineImagePath), [timelineImagePath]);
    const isPortraitTimeline = Boolean(videoWidth && videoHeight && videoHeight > videoWidth);

    const clearVideoNoFrameTimer = () => {
      if (videoNoFrameTimerRef.current) {
        clearTimeout(videoNoFrameTimerRef.current);
        videoNoFrameTimerRef.current = null;
      }
    };

    // Reset runtime playback state when filePath changes
    useEffect(() => {
      clearVideoNoFrameTimer();
      setRuntimeUnsupported(false);
      setVideoError(null);
    }, [filePath]);

    // Clear no-frame detection timer on unmount or when leaving inline video mode
    useEffect(() => {
      if (!isPlayingVideo || isUnsupportedPlayback) {
        clearVideoNoFrameTimer();
      }
      return () => {
        clearVideoNoFrameTimer();
      };
    }, [isPlayingVideo, isUnsupportedPlayback]);

    // Format seconds to mm:ss or hh:mm:ss
    const formatTime = (timeInSeconds: number) => {
      if (isNaN(timeInSeconds) || timeInSeconds < 0) return '00:00';
      const totalSecs = Math.floor(timeInSeconds);
      const hours = Math.floor(totalSecs / 3600);
      const minutes = Math.floor((totalSecs % 3600) / 60);
      const seconds = totalSecs % 60;
      const pad = (n: number) => n.toString().padStart(2, '0');
      return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
    };

    // Sync props with state
    useEffect(() => {
      if (presetDuration && presetDuration > 0 && presetDuration !== duration) {
        setDuration(presetDuration);
      }
    }, [presetDuration]);

    useEffect(() => {
      if (presetFrameRate && presetFrameRate > 0 && presetFrameRate !== frameRate) {
        setFrameRate(presetFrameRate);
      }
    }, [presetFrameRate]);

    useEffect(() => {
      if (capturedTime !== null && capturedTime !== undefined && !isNaN(capturedTime)) {
        setCurrentTime(capturedTime);
      } else {
        setCurrentTime(0);
      }
    }, [capturedTime]);

    // Extract duration & frameRate for unsupported formats if missing or updated
    useEffect(() => {
      let cancelled = false;
      if (isUnsupportedPlayback && filePath) {
        if (window.api?.extractMetadata) {
          window.api.extractMetadata(filePath).then((meta) => {
            if (cancelled || !meta) return;
            if (meta.duration && meta.duration > 0) {
              setDuration(meta.duration);
              if (onMetadataExtracted) {
                onMetadataExtracted({ duration: meta.duration });
              }
            }
            if (meta.frame_rate && meta.frame_rate > 0) {
              setFrameRate(meta.frame_rate);
              if (onMetadataExtracted) {
                onMetadataExtracted({ frame_rate: meta.frame_rate });
              }
            }
            if (meta.width && meta.height && onMetadataExtracted) {
              onMetadataExtracted({
                width: meta.width,
                height: meta.height,
              });
            }
          }).catch((err) => console.warn('Failed to extract metadata for unsupported video:', err));
        }
      }
      return () => {
        cancelled = true;
      };
    }, [isUnsupportedPlayback, filePath]);

    // Auto-generate summary thumbnail if none exists
    useEffect(() => {
      if (summaryImagePath || !filePath) {
        setIsAutoGeneratingSummary(false);
        return;
      }

      let cancelled = false;
      let cancelGeneration: (() => void) | null = null;

      setIsAutoGeneratingSummary(true);
      generateDefaultSummary(
        filePath,
        duration || presetDuration,
        () => cancelled,
        (cancelFn) => {
          cancelGeneration = cancelFn;
        }
      )
        .then(({ imagePath, targetTime, duration: autoDur }) => {
          if (cancelled) return;
          if (imagePath) {
            onSummaryImageChange(imagePath, targetTime);
            setCurrentTime(targetTime);
          }
          if (autoDur && autoDur > 0) {
            setDuration(autoDur);
            if (onMetadataExtracted) {
              onMetadataExtracted({ duration: autoDur });
            }
          }
          setIsAutoGeneratingSummary(false);
        })
        .catch((err) => {
          if (cancelled) return;
          console.error('Failed to generate auto summary image:', err);
          setIsAutoGeneratingSummary(false);
        });

      return () => {
        cancelled = true;
        if (cancelGeneration) {
          cancelGeneration();
        }
      };
    }, [filePath, summaryImagePath]);

    const generateDefaultSummary = (
      path: string,
      dur?: number | null,
      isCancelled: () => boolean = () => false,
      onRegisterCancel?: (cancelFn: () => void) => void
    ): Promise<{ imagePath: string | null; targetTime: number; duration?: number | null }> => {
      return new Promise(async (resolve) => {
        if (typeof window === 'undefined' || isCancelled()) {
          resolve({ imagePath: null, targetTime: 0 });
          return;
        }

        // HTML5 unsupported format -> FFmpeg direct extraction
        if (isUnsupportedPlayback && window.api?.generateThumbnail) {
          try {
            const res = await window.api.generateThumbnail(path, dur ? dur * 0.5 : null);
            if (isCancelled()) {
              resolve({ imagePath: null, targetTime: 0 });
              return;
            }
            if (res) {
              resolve({ imagePath: res.imagePath, targetTime: res.targetTime, duration: res.duration });
              return;
            }
          } catch (e) {
            console.warn('FFmpeg thumbnail fallback error:', e);
          }
        }

        if (isCancelled()) {
          resolve({ imagePath: null, targetTime: 0 });
          return;
        }

        const video = document.createElement('video');
        video.crossOrigin = 'anonymous';
        video.src = formatMediaUrl(path, false);
        video.preload = 'metadata';
        video.muted = true;

        let timeoutId: NodeJS.Timeout;
        let settled = false;
        const cleanup = () => {
          clearTimeout(timeoutId);
          video.onloadedmetadata = null;
          video.onseeked = null;
          video.onerror = null;
          video.src = '';
          video.remove();
        };

        const finish = (result: { imagePath: string | null; targetTime: number; duration?: number | null }) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(result);
        };

        if (onRegisterCancel) {
          onRegisterCancel(() => {
            finish({ imagePath: null, targetTime: 0 });
          });
        }

        const fallbackViaFFmpeg = async () => {
          cleanup();
          if (isCancelled()) {
            finish({ imagePath: null, targetTime: 0 });
            return;
          }
          if (window.api?.checkFileExists) {
            try {
              const exists = await window.api.checkFileExists(path);
              if (!exists) {
                finish({ imagePath: null, targetTime: 0 });
                return;
              }
            } catch {}
          }
          if (!isCancelled()) {
            setRuntimeUnsupported(true);
          }
          if (window.api?.generateThumbnail) {
            try {
              const res = await window.api.generateThumbnail(path, (dur && dur > 0) ? dur * 0.5 : null);
              if (!isCancelled() && res) {
                finish({ imagePath: res.imagePath, targetTime: res.targetTime, duration: res.duration });
                return;
              }
            } catch (e) {
              console.error('FFmpeg fallback failed in auto summary generation:', e);
            }
          }
          finish({ imagePath: null, targetTime: 0 });
        };

        timeoutId = setTimeout(() => {
          void fallbackViaFFmpeg();
        }, 8000);

        video.onloadedmetadata = () => {
          if (isCancelled()) {
            finish({ imagePath: null, targetTime: 0 });
            return;
          }
          const vDur = video.duration && !isNaN(video.duration) && video.duration > 0 ? video.duration : dur || 0;
          const targetTime = vDur > 0 ? vDur * 0.5 : 0;

          // If audio-only decoded (unsupported video codec in .mp4), shorten timeout to fail over quickly
          if (video.videoWidth === 0 || video.videoHeight === 0) {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => {
              void fallbackViaFFmpeg();
            }, 2500);
          }

          video.onseeked = async () => {
            if (isCancelled()) {
              finish({ imagePath: null, targetTime: 0 });
              return;
            }
            // Guard against unsupported video codecs where Chromium seeks audio without decoding video frames
            if (video.videoWidth === 0 || video.videoHeight === 0 || video.readyState < 2) {
              await fallbackViaFFmpeg();
              return;
            }
            try {
              const canvas = document.createElement('canvas');
              canvas.width = 720;
              canvas.height = 405;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                drawVideoFrameContain(ctx, video, 720, 405);
                const dataUrl = canvas.toDataURL('image/png');
                if (isCancelled()) {
                  finish({ imagePath: null, targetTime: 0 });
                  return;
                }
                let savedPath = dataUrl;
                if (window.api?.saveSummaryImage) {
                  try {
                    savedPath = await window.api.saveSummaryImage(dataUrl);
                  } catch (err) {
                    console.error('Failed to save summary image:', err);
                    if (!isCancelled()) {
                      onErrorModal(t('error_title'), t('error_save_summary_failed'));
                    }
                  }
                }
                finish({ imagePath: isCancelled() ? null : savedPath, targetTime });
                return;
              }
            } catch (err) {
              console.error('Failed to capture frame in auto summary generation:', err);
            }
            await fallbackViaFFmpeg();
          };

          if (targetTime > 0) {
            video.currentTime = targetTime;
          } else {
            video.currentTime = 0.001;
          }
        };

        video.onerror = () => {
          void fallbackViaFFmpeg();
        };
      });
    };

    // Capture screenshot (720px x 405px, maintaining aspect ratio)
    const captureFrame = async (): Promise<string | null> => {
      if (!videoRef.current || !canvasRef.current) return null;
      const video = videoRef.current;
      if (video.videoWidth === 0 || video.videoHeight === 0) return null;
      const canvas = canvasRef.current;

      canvas.width = 720;
      canvas.height = 405;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      try {
        drawVideoFrameContain(ctx, video, 720, 405);
        const dataUrl = canvas.toDataURL('image/png');
        const capturedAt = Math.max(0.001, video.currentTime);

        if (window.api?.saveSummaryImage) {
          try {
            const savedPath = await window.api.saveSummaryImage(dataUrl);
            onSummaryImageChange(savedPath, capturedAt);
            return savedPath;
          } catch (err) {
            console.error('Failed to save summary image:', err);
            onErrorModal(t('error_title'), t('error_save_summary_failed'));
            return null;
          }
        }
        onSummaryImageChange(dataUrl, capturedAt);
        return dataUrl;
      } catch (err) {
        console.error('Failed to capture frame via canvas, attempting FFmpeg fallback:', err);
        if (filePath && window.api?.generateThumbnail) {
          try {
            const res = await window.api.generateThumbnail(filePath, video.currentTime);
            if (res?.imagePath) {
              onSummaryImageChange(res.imagePath, Math.max(0.001, res.targetTime));
              return res.imagePath;
            }
          } catch (ffmpegErr) {
            console.error('FFmpeg fallback capture failed:', ffmpegErr);
          }
        }
        return null;
      }
    };

    // Expose capture methods to parent via ref
    useImperativeHandle(ref, () => ({
      captureFrame: async () => {
        if (isUnsupportedPlayback) {
          return summaryImagePath;
        }
        return captureFrame();
      },
      getCurrentTime: () => (videoRef.current ? Math.max(0.001, videoRef.current.currentTime) : null),
    }));

    const togglePlay = async () => {
      if (!videoRef.current) return;
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        try {
          await videoRef.current.play();
          setIsPlaying(true);
        } catch (err: any) {
          console.error('Failed to play video:', err);
          if (err?.name === 'NotSupportedError' || videoRef.current?.error) {
            const switched = await enterRuntimeFFmpegMode(videoRef.current?.currentTime);
            if (switched) return;
          }
          setVideoError(t('error_video_play_failed'));
          setIsPlaying(false);
        }
      }
    };

    const seekTo = (targetTime: number) => {
      if (!videoRef.current) return;
      const validTime = Math.max(0, Math.min(duration || videoRef.current.duration || 0, targetTime));
      videoRef.current.currentTime = validTime;
      setCurrentTime(validTime);
    };

    const seekBy = (seconds: number) => {
      if (!videoRef.current) return;
      seekTo(videoRef.current.currentTime + seconds);
    };

    const stepFrame = (frames: number) => {
      if (!videoRef.current) return;
      const fps = frameRate > 0 ? frameRate : 30;
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      }
      seekTo(videoRef.current.currentTime + frames / fps);
    };

    // Switch seamlessly to FFmpeg mode (same UI as WMV) when inline <video> fails to decode an existing file
    const enterRuntimeFFmpegMode = async (fallbackTime?: number): Promise<boolean> => {
      if (!filePath) return false;
      if (window.api?.checkFileExists) {
        try {
          const exists = await window.api.checkFileExists(filePath);
          if (!exists) return false;
        } catch {
          return false;
        }
      }

      clearVideoNoFrameTimer();
      setIsPlaying(false);
      setVideoError(null);
      setRuntimeUnsupported(true);

      if (!summaryImagePath) {
        const target =
          fallbackTime !== undefined && !isNaN(fallbackTime) && fallbackTime > 0
            ? fallbackTime
            : currentTime > 0
              ? currentTime
              : duration > 0
                ? duration * 0.5
                : 0;
        void generateThumbnailAtTime(target);
      }
      return true;
    };

    // FFmpeg thumbnail generation for unsupported formats with concurrency lock
    const generateThumbnailAtTime = async (targetTime: number) => {
      if (!filePath || isProcessingFFmpeg) return;

      const maxDur = duration > 0 ? duration : 3600;
      const validTime = Math.max(0, Math.min(maxDur, targetTime));

      setIsProcessingFFmpeg(true);
      try {
        if (window.api?.generateThumbnail) {
          const res = await window.api.generateThumbnail(filePath, validTime);
          if (res && res.imagePath) {
            onSummaryImageChange(res.imagePath, validTime);
            setCurrentTime(validTime);
            if (res.duration && res.duration > 0) {
              setDuration(res.duration);
              if (onMetadataExtracted) {
                onMetadataExtracted({ duration: res.duration });
              }
            }
          } else {
            onErrorModal(t('error_title'), t('error_save_summary_failed'));
          }
        }
      } catch (err) {
        console.error('Failed to generate FFmpeg thumbnail:', err);
        onErrorModal(t('error_title'), t('error_save_summary_failed'));
      } finally {
        setIsProcessingFFmpeg(false);
      }
    };

    const handleSeekToStart = () => {
      if (isProcessingFFmpeg) return;
      generateThumbnailAtTime(0);
    };

    const handleSeekToEnd = async () => {
      if (isProcessingFFmpeg) return;

      let validDuration = duration;
      // If duration is not yet resolved, dynamically extract it first
      if ((!validDuration || validDuration <= 0) && filePath && window.api?.extractMetadata) {
        try {
          const meta = await window.api.extractMetadata(filePath);
          if (meta?.duration && meta.duration > 0) {
            validDuration = meta.duration;
            setDuration(meta.duration);
            if (onMetadataExtracted) {
              onMetadataExtracted({ duration: meta.duration });
            }
          }
        } catch (e) {
          console.warn('Failed to extract metadata in handleSeekToEnd:', e);
        }
      }

      if (!validDuration || validDuration <= 0) return;

      const fps = frameRate > 0 ? frameRate : 30;
      // Prevent EOF demuxer errors by seeking slightly before container end (safe margin)
      const safetyOffset = Math.max(1 / fps, 0.3);
      const endTarget = Math.max(0, validDuration - safetyOffset);
      generateThumbnailAtTime(endTarget);
    };

    const handleSeekRelative = (seconds: number) => {
      if (isProcessingFFmpeg) return;
      generateThumbnailAtTime(currentTime + seconds);
    };

    const handleStepFrameUnsupported = (frames: number) => {
      if (isProcessingFFmpeg) return;
      const fps = frameRate > 0 ? frameRate : 30;
      generateThumbnailAtTime(currentTime + frames / fps);
    };

    const effectiveDuration = duration > 0 ? duration : (videoRef.current?.duration && !isNaN(videoRef.current.duration) ? videoRef.current.duration : 0);
    const isTimelineInteractive = isPlayingVideo && !videoError && effectiveDuration > 0;

    const handleTimelineCellClick = (ratio: number) => {
      if (!isTimelineInteractive) return;
      const targetTime = effectiveDuration * ratio;
      if (isUnsupportedPlayback) {
        if (isProcessingFFmpeg) return;
        generateThumbnailAtTime(targetTime);
      } else {
        seekTo(targetTime);
      }
    };

    const unsupportedSeekButtons = [
      { label: t('form_seek_start'), action: handleSeekToStart, title: t('form_seek_start_tooltip') },
      { label: '<10m', action: () => handleSeekRelative(-600), title: t('form_seek_back_10m_tooltip') },
      { label: '<1m', action: () => handleSeekRelative(-60), title: t('form_seek_back_1m_tooltip') },
      { label: '<10s', action: () => handleSeekRelative(-10), title: t('form_seek_back_10s_tooltip') },
      { label: '<1s', action: () => handleSeekRelative(-1), title: t('form_seek_back_1s_tooltip') },
      { label: '<1f', action: () => handleStepFrameUnsupported(-1), title: t('form_seek_back_1f_tooltip') },
      { label: '1f>', action: () => handleStepFrameUnsupported(1), title: t('form_seek_forward_1f_tooltip') },
      { label: '1s>', action: () => handleSeekRelative(1), title: t('form_seek_forward_1s_tooltip') },
      { label: '10s>', action: () => handleSeekRelative(10), title: t('form_seek_forward_10s_tooltip') },
      { label: '1m>', action: () => handleSeekRelative(60), title: t('form_seek_forward_1m_tooltip') },
      { label: '10m>', action: () => handleSeekRelative(600), title: t('form_seek_forward_10m_tooltip') },
      { label: t('form_seek_end'), action: handleSeekToEnd, title: t('form_seek_end_tooltip') },
    ];

    return (
      <div className="space-y-2">
        <canvas ref={canvasRef} className="hidden" />

        <div className="relative w-full aspect-video max-w-[720px] mx-auto rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-xl group">
          {!isPlayingVideo ? (
            <button
              type="button"
              onClick={async () => {
                if (filePath && window.api?.checkFileExists) {
                  const exists = await window.api.checkFileExists(filePath);
                  if (!exists) {
                    onErrorModal(t('error_title'), t('error_file_not_found'));
                    return;
                  }
                }
                if (isUnsupportedPlayback && (!duration || duration <= 0) && filePath && window.api?.extractMetadata) {
                  try {
                    const meta = await window.api.extractMetadata(filePath);
                    if (meta?.duration && meta.duration > 0) {
                      setDuration(meta.duration);
                      if (onMetadataExtracted) {
                        onMetadataExtracted({ duration: meta.duration });
                      }
                    }
                    if (meta?.frame_rate && meta.frame_rate > 0) {
                      setFrameRate(meta.frame_rate);
                      if (onMetadataExtracted) {
                        onMetadataExtracted({ frame_rate: meta.frame_rate });
                      }
                    }
                  } catch (e) {
                    console.warn('Failed to extract metadata on open player:', e);
                  }
                }
                if (currentTime === 0 && capturedTime) {
                  setCurrentTime(capturedTime);
                } else if (currentTime === 0 && duration > 0) {
                  setCurrentTime(duration * 0.5);
                }
                setIsPlayingVideo(true);
              }}
              className="w-full h-full relative flex items-center justify-center group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset cursor-pointer"
            >
              {isAutoGeneratingSummary ? (
                <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900/90 text-slate-300 gap-3">
                  <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-sm font-medium text-slate-200">{t('form_generating_summary')}</span>
                </div>
              ) : imageSrc ? (
                <img
                  src={imageSrc}
                  alt="Summary Preview"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 group-focus-visible:scale-105"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-900 text-slate-400 dark:text-slate-500">
                  <Film className="w-12 h-12 mb-2 opacity-50" />
                  <span className="text-sm">{t('form_no_summary_click')}</span>
                </div>
              )}

              {!isAutoGeneratingSummary && (
                <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex items-center justify-center p-4">
                  {isUnsupportedPlayback ? (
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-blue-600/90 text-white font-medium shadow-lg backdrop-blur-sm transform group-hover:scale-105 group-focus-visible:scale-105 transition-transform">
                      <Camera className="w-5 h-5" />
                      <span>{t('form_capture_unsupported_btn')}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-blue-600/90 text-white font-medium shadow-lg backdrop-blur-sm transform group-hover:scale-105 group-focus-visible:scale-105 transition-transform">
                      <Play className="w-5 h-5 fill-current" />
                      <span>{t('form_play_capture_btn')}</span>
                    </div>
                  )}
                </div>
              )}
            </button>
          ) : isUnsupportedPlayback ? (
            /* Unsupported Video: Static Image Preview + FFmpeg Frame Controls */
            <div className="w-full h-full flex flex-col relative bg-black select-none">
              <div className="relative w-full h-full flex items-center justify-center bg-slate-950 overflow-hidden">
                {imageSrc ? (
                  <img
                    src={imageSrc}
                    alt="Frame Preview"
                    className="w-full h-full object-contain pointer-events-none"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-slate-500">
                    <Film className="w-12 h-12 mb-2 opacity-50" />
                    <span className="text-sm">{t('form_generating_thumbnail')}</span>
                  </div>
                )}

                {/* Processing Overlay to prevent user action and show progress */}
                {isProcessingFFmpeg && (
                  <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs flex flex-col items-center justify-center text-slate-200 gap-2.5 z-10 animate-fade-in">
                    <div className="w-9 h-9 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs font-medium text-slate-200 bg-slate-900/90 px-3.5 py-1.5 rounded-full border border-slate-700/80 shadow-lg">
                      {t('form_capturing_unsupported_notice')}
                    </span>
                  </div>
                )}
              </div>

              {/* Unsupported Player Controls Bar */}
              <div className="absolute bottom-0 inset-x-0 z-20 p-2.5 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent flex flex-col gap-1.5 backdrop-blur-xs">
                {/* Progress Bar (non-seekable, indicator only) */}
                <div className="flex items-center gap-2.5 text-xs text-slate-200">
                  <span className="font-mono text-[11px] text-slate-300 shrink-0 min-w-[36px]">
                    {formatTime(currentTime)}
                  </span>
                  <div className="w-full h-1.5 bg-slate-800/80 rounded-lg overflow-hidden relative">
                    <div
                      className="h-full bg-blue-500 rounded-lg transition-all duration-150"
                      style={{
                        width: `${duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-slate-300 shrink-0 min-w-[36px] text-right">
                    {formatTime(duration)}
                  </span>
                </div>

                {/* Buttons & Actions */}
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1 flex-wrap">
                    {unsupportedSeekButtons.map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        disabled={isProcessingFFmpeg}
                        onClick={btn.action}
                        title={btn.title}
                        className={clsx(
                          'p-1.5 rounded-lg border transition-all flex items-center justify-center text-[11px] px-2 whitespace-nowrap font-medium',
                          isProcessingFFmpeg
                            ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                            : 'bg-slate-800/80 hover:bg-slate-700/80 border-slate-700/60 text-slate-200 cursor-pointer active:scale-95'
                        )}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>

                  {/* Close Action */}
                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    <button
                      type="button"
                      onClick={() => setIsPlayingVideo(false)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600/90 hover:bg-blue-600 text-white text-xs font-medium shadow-md transition-colors cursor-pointer"
                    >
                      {t('form_close_player')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col relative bg-black">
              {videoError ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-slate-900 text-slate-300 text-center space-y-3">
                  <AlertTriangle className="w-10 h-10 text-amber-400" />
                  <p className="text-sm text-slate-200">{videoError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    {filePath && (
                      <button
                        type="button"
                        onClick={() => openMoviePlayer(filePath)}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs text-white font-medium flex items-center gap-1.5 shadow-md"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{t('form_open_os_player')}</span>
                      </button>
                    )}
                    {filePath && window.api?.generateThumbnail && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (window.api?.checkFileExists) {
                            const exists = await window.api.checkFileExists(filePath);
                            if (!exists) {
                              onErrorModal(t('error_title'), t('error_file_not_found'));
                              return;
                            }
                          }

                          setIsAutoGeneratingSummary(true);
                          const res = await window.api.generateThumbnail(filePath);
                          if (res) {
                            onSummaryImageChange(res.imagePath, res.targetTime);
                            if (res.duration && !duration) setDuration(res.duration);
                          } else {
                            onErrorModal(t('error_title'), t('error_file_not_found'));
                          }
                          setIsAutoGeneratingSummary(false);
                        }}
                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 font-medium flex items-center gap-1.5"
                      >
                        <Camera className="w-3.5 h-3.5 text-blue-400" />
                        <span>{t('form_ffmpeg_reextract')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsPlayingVideo(false)}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
                    >
                      {t('form_back_to_preview')}
                    </button>
                  </div>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  src={videoSrc}
                  crossOrigin="anonymous"
                  preload="auto"
                  playsInline
                  muted
                  className="w-full h-full object-contain"
                  onTimeUpdate={() => {
                    if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
                  }}
                  onLoadedMetadata={() => {
                    if (videoRef.current) {
                      const vid = videoRef.current;
                      const vidDuration = vid.duration;
                      setDuration(vidDuration);
                      if (onMetadataExtracted) {
                        const extracted: { duration?: number; width?: number; height?: number } = {
                          duration: vidDuration,
                        };
                        if (vid.videoWidth > 0 && vid.videoHeight > 0) {
                          extracted.width = vid.videoWidth;
                          extracted.height = vid.videoHeight;
                        }
                        onMetadataExtracted(extracted);
                      }

                      let target = 0;
                      if (capturedTime !== null && capturedTime !== undefined && !isNaN(capturedTime) && capturedTime >= 0) {
                        target = Math.min(vidDuration, Math.max(0, capturedTime));
                      } else if (vidDuration && !isNaN(vidDuration) && vidDuration > 0) {
                        target = vidDuration * 0.5;
                      }

                      if (vid.videoWidth === 0 || vid.videoHeight === 0) {
                        clearVideoNoFrameTimer();
                        videoNoFrameTimerRef.current = setTimeout(() => {
                          if (videoRef.current && (videoRef.current.videoWidth === 0 || videoRef.current.videoHeight === 0)) {
                            void enterRuntimeFFmpegMode(target || videoRef.current.currentTime);
                          }
                        }, 2500);
                      } else {
                        clearVideoNoFrameTimer();
                      }

                      if (target > 0) {
                        vid.currentTime = target;
                        setCurrentTime(target);
                      }
                    }
                  }}
                  onLoadedData={() => {
                    if (videoRef.current) {
                      if (videoRef.current.videoWidth > 0 && videoRef.current.videoHeight > 0) {
                        clearVideoNoFrameTimer();
                      } else {
                        void enterRuntimeFFmpegMode(videoRef.current.currentTime);
                      }
                    }
                  }}
                  onSeeked={() => {
                    if (videoRef.current) {
                      if (videoRef.current.videoWidth > 0 && videoRef.current.videoHeight > 0) {
                        clearVideoNoFrameTimer();
                      } else {
                        void enterRuntimeFFmpegMode(videoRef.current.currentTime);
                      }
                    }
                  }}
                  onError={async (e) => {
                    const target = e.currentTarget as HTMLVideoElement;
                    const errorDetails = target.error
                      ? `Code: ${target.error.code}, Message: ${target.error.message}`
                      : 'Unknown video error';

                    const switched = await enterRuntimeFFmpegMode(currentTime);
                    if (switched) {
                      return;
                    }

                    setVideoError(t('error_video_load_failed', { error: errorDetails, path: filePath || '' }));
                  }}
                  onEnded={() => setIsPlaying(false)}
                />
              )}
            </div>
          )}

          {/* Video Player Controls Bar (Only for supported video formats) */}
          {isPlayingVideo && !isUnsupportedPlayback && !videoError && (
            <div className="absolute bottom-0 inset-x-0 z-20 p-2.5 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent flex flex-col gap-1.5 backdrop-blur-xs">
              {/* Seek Bar Slider */}
              <div className="flex items-center gap-2.5 text-xs text-slate-200">
                <span className="font-mono text-[11px] text-slate-300 shrink-0">{formatTime(currentTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  step={0.1}
                  value={currentTime}
                  onChange={(e) => seekTo(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800/80 hover:bg-slate-700/80 rounded-lg appearance-none cursor-pointer accent-blue-500 transition-all"
                />
                <span className="text-[11px] font-mono text-slate-300 shrink-0 text-right">
                  {formatTime(duration)}
                </span>
              </div>

              {/* Buttons & Actions */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* Play/Pause */}
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  </button>

                  {/* Backward / Forward 5s */}
                  <button
                    type="button"
                    onClick={() => seekBy(-5)}
                    className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => seekBy(5)}
                    className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 transition-colors"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>

                  {/* Step -1 / +1 frame */}
                  <button
                    type="button"
                    onClick={() => stepFrame(-1)}
                    className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepFrame(1)}
                    className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Capture & Close Player Actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isCapturing}
                    onClick={async () => {
                      setIsCapturing(true);
                      await captureFrame();
                      setIsCapturing(false);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium shadow-md transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{isCapturing ? t('form_capturing') : t('form_capture_btn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlayingVideo(false);
                      setIsPlaying(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 text-xs transition-colors"
                  >
                    {t('form_close_player')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 8-point Timeline Composite Screenshot */}
        {(timelineImageSrc || isGeneratingTimeline) && (
          <div className="relative w-full max-w-[720px] mx-auto rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-md select-none">
            {timelineImageSrc ? (
              <>
                <img
                  src={timelineImageSrc}
                  alt="Timeline"
                  draggable={false}
                  decoding="async"
                  className="w-full h-auto block pointer-events-none"
                />
                {isTimelineInteractive && (
                  <div
                    className={clsx(
                      'absolute inset-0 grid',
                      isPortraitTimeline ? 'grid-cols-8 grid-rows-1' : 'grid-cols-4 grid-rows-2'
                    )}
                  >
                    {TIMELINE_RATIOS.map((ratio, idx) => {
                      const targetTime = effectiveDuration * ratio;
                      const formattedTime = formatTime(targetTime);
                      const tooltipText = t('form_timeline_seek_tooltip', { time: formattedTime });
                      const isDisabled = isUnsupportedPlayback && isProcessingFFmpeg;

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => handleTimelineCellClick(ratio)}
                          title={tooltipText}
                          aria-label={tooltipText}
                          className={clsx(
                            'group/cell relative w-full h-full flex items-end justify-end p-1 transition-colors focus:outline-none',
                            isDisabled
                              ? 'cursor-wait'
                              : 'cursor-pointer hover:bg-blue-500/15 hover:ring-2 hover:ring-inset hover:ring-blue-400 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500'
                          )}
                        >
                          <span className="opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 transition-opacity px-1.5 py-0.5 rounded bg-slate-950/85 text-white text-[10px] font-mono leading-none shadow-sm pointer-events-none">
                            {formattedTime}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="w-full py-6 flex items-center justify-center bg-slate-100 dark:bg-slate-900/80 text-slate-400">
                <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

VideoThumbnailPlayer.displayName = 'VideoThumbnailPlayer';
