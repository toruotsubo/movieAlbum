'use client';

import React, { useState, useEffect } from 'react';
import { DatabasePlus } from 'lucide-react';
import { useApp } from './AppProvider';
import { isVideoFile } from '@/lib/utils';
import { DroppedVideoFile } from '@/lib/types';
import { ConfirmModal } from './ConfirmModal';

interface DragDropWrapperProps {
  children: React.ReactNode;
  onFileDrop: (filePath: string, fileName: string) => void;
  onFilesDrop?: (files: DroppedVideoFile[]) => void;
}

export const DragDropWrapper: React.FC<DragDropWrapperProps> = ({ children, onFileDrop, onFilesDrop }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [showInvalidModal, setShowInvalidModal] = useState(false);
  const { t } = useApp();

  // Prevent default window drag and drop navigation
  useEffect(() => {
    const preventDefaults = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    window.addEventListener('dragover', preventDefaults);
    window.addEventListener('drop', preventDefaults);

    return () => {
      window.removeEventListener('dragover', preventDefaults);
      window.removeEventListener('drop', preventDefaults);
    };
  }, []);

  const isFileDrag = (e: React.DragEvent) => {
    if (e.dataTransfer && e.dataTransfer.types) {
      return Array.from(e.dataTransfer.types).includes('Files');
    }
    return false;
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isFileDrag(e)) {
      if (!isDragging) setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Only reset if exiting outer container
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      // Reject immediately if any dropped item is a directory
      const items = e.dataTransfer.items ? Array.from(e.dataTransfer.items) : [];
      const hasDirectory = items.some((item) => {
        const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
        return Boolean(entry?.isDirectory);
      });
      if (hasDirectory) {
        setShowInvalidModal(true);
        return;
      }

      const fileList = Array.from(files);

      // Reject immediately if any dropped file is not a video file
      if (fileList.some((file) => !isVideoFile(file.name, file.type))) {
        setShowInvalidModal(true);
        return;
      }

      const resolvedFiles: DroppedVideoFile[] = [];
      const seenPaths = new Set<string>();

      for (const file of fileList) {
        // Get OS File Path using Electron webUtils API (Electron 30+ compliant)
        let filePath = '';
        if (typeof window !== 'undefined' && window.api?.getPathForFile) {
          filePath = window.api.getPathForFile(file);
        } else {
          filePath = (file as any).path || '';
        }

        console.log('Dropped file:', file.name, 'Path:', filePath);

        if (!isVideoFile(filePath || file.name, file.type)) {
          setShowInvalidModal(true);
          return;
        }

        if (!filePath) {
          alert(t('error_cannot_get_file_path'));
          return;
        }

        const normalizedKey = filePath.replace(/\\/g, '/').toLowerCase();
        if (!seenPaths.has(normalizedKey)) {
          seenPaths.add(normalizedKey);
          resolvedFiles.push({ filePath, fileName: file.name });
        }
      }

      if (resolvedFiles.length === 1) {
        onFileDrop(resolvedFiles[0].filePath, resolvedFiles[0].fileName);
      } else if (resolvedFiles.length > 1) {
        if (onFilesDrop) {
          onFilesDrop(resolvedFiles);
        } else {
          onFileDrop(resolvedFiles[0].filePath, resolvedFiles[0].fileName);
        }
      }
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative min-h-screen"
    >
      {children}

      {/* Dragging Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white/90 dark:bg-slate-950/85 backdrop-blur-md border-4 border-dashed border-blue-500/80 animate-fadeIn pointer-events-none">
          <div className="p-6 rounded-full bg-blue-100 dark:bg-blue-600/20 border border-blue-300 dark:border-blue-500/40 text-blue-600 dark:text-blue-400 mb-4 animate-bounce">
            <DatabasePlus className="w-16 h-16" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">{t('drag_drop_overlay_title')}</h2>
          <p className="text-slate-600 dark:text-slate-300 text-sm">{t('drag_drop_overlay_desc')}</p>
        </div>
      )}

      {/* Invalid File Alert Modal */}
      <ConfirmModal
        isOpen={showInvalidModal}
        title={t('drag_drop_invalid_title')}
        description={t('drag_drop_invalid_file')}
        confirmText="OK"
        showCancel={false}
        variant="warning"
        onConfirm={() => setShowInvalidModal(false)}
        onClose={() => setShowInvalidModal(false)}
      />
    </div>
  );
};
