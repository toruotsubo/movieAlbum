'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Film, Play } from 'lucide-react';
import { clsx } from 'clsx';
import { formatMediaUrl, isUnsupportedInlinePlayback } from '@/lib/utils';

interface HoverPreviewThumbnailProps {
  filePath: string;
  summaryImagePath: string | null;
  title?: string | null;
  capturedTime?: number | null;
  duration?: number | null;
  enabled: boolean;
  isCurrent?: boolean;
  onClick: () => void;
  tooltip: string;
  noImageText: string;
  noImageIconClassName?: string;
  noImageTextClassName?: string;
  className?: string;
}

const HOVER_DELAY_MS = 200;
const HALF_WINDOW_SEC = 2;
const TOTAL_WINDOW_SEC = HALF_WINDOW_SEC * 2;
const LOOP_END_EPSILON_SEC = 0.05;

export const HoverPreviewThumbnail: React.FC<HoverPreviewThumbnailProps> = ({
  filePath,
  summaryImagePath,
  title,
  capturedTime,
  duration,
  enabled,
  isCurrent = true,
  onClick,
  tooltip,
  noImageText,
  noImageIconClassName = 'w-10 h-10 mb-1 opacity-40',
  noImageTextClassName = 'text-xs',
  className,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noFrameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boundsRef = useRef<{ start: number; end: number }>({ start: 0, end: TOTAL_WINDOW_SEC });
  const isLoopSeekingRef = useRef(false);
  const hasInitialSeekedRef = useRef(false);

  const [isHovered, setIsHovered] = useState(false);
  const [shouldMountVideo, setShouldMountVideo] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [hasPlaybackError, setHasPlaybackError] = useState(false);

  const imageSrc = useMemo(() => formatMediaUrl(summaryImagePath), [summaryImagePath]);
  const videoSrc = useMemo(() => formatMediaUrl(filePath, false), [filePath]);

  const hasValidCapturedTime =
    typeof capturedTime === 'number' && Number.isFinite(capturedTime) && capturedTime > 0;
  const isInlineSupported = Boolean(filePath) && !isUnsupportedInlinePlayback(filePath);
  const canPreview = enabled && isCurrent && hasValidCapturedTime && isInlineSupported && !hasPlaybackError;

  const clearHoverTimer = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const clearNoFrameTimer = () => {
    if (noFrameTimerRef.current) {
      clearTimeout(noFrameTimerRef.current);
      noFrameTimerRef.current = null;
    }
  };

  const releaseVideoElement = () => {
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore cleanup errors
      }
    }
  };

  // Reset error state when video source or captured timestamp changes
  useEffect(() => {
    setHasPlaybackError(false);
  }, [filePath, capturedTime]);

  // Stop preview immediately if slide becomes inactive or setting is disabled
  useEffect(() => {
    if (!isCurrent || !enabled) {
      clearHoverTimer();
      clearNoFrameTimer();
      setIsHovered(false);
      setShouldMountVideo(false);
      setIsVideoReady(false);
    }
  }, [isCurrent, enabled]);

  // Manage delayed video mount on hover and immediate teardown on leave
  useEffect(() => {
    clearHoverTimer();

    if (isHovered && canPreview) {
      hoverTimerRef.current = setTimeout(() => {
        hasInitialSeekedRef.current = false;
        isLoopSeekingRef.current = false;
        setIsVideoReady(false);
        setShouldMountVideo(true);
      }, HOVER_DELAY_MS);
    } else {
      clearNoFrameTimer();
      releaseVideoElement();
      setShouldMountVideo(false);
      setIsVideoReady(false);
    }

    return () => {
      clearHoverTimer();
    };
  }, [isHovered, canPreview]);

  // Ensure media stream resources are released on unmount
  useEffect(() => {
    return () => {
      clearHoverTimer();
      clearNoFrameTimer();
      releaseVideoElement();
    };
  }, []);

  const computeLoopBounds = (videoDuration: number): { start: number; end: number } => {
    const center =
      typeof capturedTime === 'number' && Number.isFinite(capturedTime)
        ? Math.max(0, capturedTime)
        : 0;
    const effectiveDuration =
      Number.isFinite(videoDuration) && videoDuration > 0
        ? videoDuration
        : typeof duration === 'number' && Number.isFinite(duration) && duration > 0
        ? duration
        : 0;

    if (effectiveDuration > 0) {
      if (effectiveDuration <= TOTAL_WINDOW_SEC) {
        return { start: 0, end: effectiveDuration };
      }
      let start = center - HALF_WINDOW_SEC;
      let end = center + HALF_WINDOW_SEC;
      if (start < 0) {
        start = 0;
        end = Math.min(effectiveDuration, TOTAL_WINDOW_SEC);
      } else if (end > effectiveDuration) {
        end = effectiveDuration;
        start = Math.max(0, effectiveDuration - TOTAL_WINDOW_SEC);
      }
      return { start, end };
    }

    const start = Math.max(0, center - HALF_WINDOW_SEC);
    return { start, end: start + TOTAL_WINDOW_SEC };
  };

  const handleVideoLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;

    const bounds = computeLoopBounds(video.duration);
    boundsRef.current = bounds;
    isLoopSeekingRef.current = false;

    clearNoFrameTimer();
    noFrameTimerRef.current = setTimeout(() => {
      const v = videoRef.current;
      if (v && v.readyState >= 2 && (v.videoWidth === 0 || v.videoHeight === 0)) {
        setHasPlaybackError(true);
      }
    }, 2500);

    video.muted = true;

    if (Math.abs(video.currentTime - bounds.start) < 0.05) {
      hasInitialSeekedRef.current = true;
      video.play().catch(() => {
        setHasPlaybackError(true);
      });
    } else {
      hasInitialSeekedRef.current = false;
      try {
        video.currentTime = bounds.start;
      } catch {
        setHasPlaybackError(true);
      }
    }
  };

  const handleVideoLoadedData = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.videoWidth === 0 || video.videoHeight === 0) {
      clearNoFrameTimer();
      setHasPlaybackError(true);
    }
  };

  const handleVideoSeeked = () => {
    const video = videoRef.current;
    if (!video) return;

    isLoopSeekingRef.current = false;

    if (!hasInitialSeekedRef.current) {
      hasInitialSeekedRef.current = true;
      if (video.readyState >= 2 && (video.videoWidth === 0 || video.videoHeight === 0)) {
        clearNoFrameTimer();
        setHasPlaybackError(true);
        return;
      }
    }

    if (video.paused) {
      video.muted = true;
      video.play().catch(() => {
        setHasPlaybackError(true);
      });
    } else if (video.videoWidth > 0 && video.videoHeight > 0) {
      clearNoFrameTimer();
      setIsVideoReady(true);
    }
  };

  const handleVideoPlaying = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.videoWidth === 0 || video.videoHeight === 0) {
      clearNoFrameTimer();
      setHasPlaybackError(true);
      return;
    }

    if (hasInitialSeekedRef.current) {
      clearNoFrameTimer();
      setIsVideoReady(true);
    }
  };

  const handleVideoTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !hasInitialSeekedRef.current || isLoopSeekingRef.current) return;

    const { start, end } = boundsRef.current;
    if (end > start && video.currentTime >= end - LOOP_END_EPSILON_SEC) {
      isLoopSeekingRef.current = true;
      try {
        video.currentTime = start;
      } catch {
        isLoopSeekingRef.current = false;
      }
    }
  };

  const handleVideoEnded = () => {
    const video = videoRef.current;
    if (!video) return;

    const { start } = boundsRef.current;
    isLoopSeekingRef.current = true;
    try {
      video.muted = true;
      video.currentTime = start;
      video.play().catch(() => {});
    } catch {
      isLoopSeekingRef.current = false;
    }
  };

  const handleVideoError = () => {
    clearNoFrameTimer();
    setHasPlaybackError(true);
  };

  const handleClick = () => {
    // Stop preview immediately when launching the external player
    clearHoverTimer();
    clearNoFrameTimer();
    releaseVideoElement();
    setIsHovered(false);
    setShouldMountVideo(false);
    setIsVideoReady(false);
    onClick();
  };

  return (
    <div
      role="button"
      tabIndex={isCurrent ? 0 : -1}
      onClick={handleClick}
      onMouseEnter={() => {
        if (isCurrent) setIsHovered(true);
      }}
      onMouseLeave={() => setIsHovered(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleClick();
        }
      }}
      className={clsx(
        'relative aspect-video w-full overflow-hidden bg-slate-200 dark:bg-slate-950 cursor-pointer group/thumb select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset',
        className
      )}
      title={tooltip}
      aria-label={tooltip}
    >
      {imageSrc ? (
        <img
          src={imageSrc}
          alt={title || 'Summary'}
          draggable={false}
          loading="lazy"
          decoding="async"
          className={clsx(
            'w-full h-full object-cover transition-transform duration-300 pointer-events-none',
            !canPreview && 'group-hover/thumb:scale-105 group-focus-visible/thumb:scale-105',
            isVideoReady && 'opacity-0'
          )}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 bg-slate-100 dark:bg-slate-900 select-none">
          <Film className={noImageIconClassName} />
          <span className={noImageTextClassName}>{noImageText}</span>
        </div>
      )}

      {shouldMountVideo && canPreview && videoSrc && (
        <video
          ref={videoRef}
          src={videoSrc}
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
          onLoadedMetadata={handleVideoLoadedMetadata}
          onLoadedData={handleVideoLoadedData}
          onSeeked={handleVideoSeeked}
          onPlaying={handleVideoPlaying}
          onTimeUpdate={handleVideoTimeUpdate}
          onEnded={handleVideoEnded}
          onError={handleVideoError}
          className={clsx(
            'absolute inset-0 w-full h-full object-contain bg-black pointer-events-none transition-opacity duration-150',
            isVideoReady ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}

      {/* Play Button Overlay (hidden on mouse hover when hover video preview is active) */}
      <div
        className={clsx(
          'absolute inset-0 bg-slate-950/40 opacity-0 transition-opacity flex items-center justify-center select-none pointer-events-none',
          canPreview
            ? 'group-focus-visible/thumb:opacity-100'
            : 'group-hover/thumb:opacity-100 group-focus-visible/thumb:opacity-100'
        )}
      >
        <div
          className={clsx(
            'p-3 rounded-full bg-blue-600/90 text-white shadow-lg backdrop-blur-sm transform transition-transform',
            canPreview
              ? 'group-focus-visible/thumb:scale-110'
              : 'group-hover/thumb:scale-110 group-focus-visible/thumb:scale-110'
          )}
        >
          <Play className="w-6 h-6 fill-current" />
        </div>
      </div>
    </div>
  );
};
