'use client';

import React from 'react';
import { Clock } from 'lucide-react';
import { clsx } from 'clsx';
import { useApp } from './AppProvider';

interface RecentlyAddedFilterButtonProps {
  active: boolean;
  onToggle: () => void;
}

export const RecentlyAddedFilterButton: React.FC<RecentlyAddedFilterButtonProps> = ({
  active,
  onToggle,
}) => {
  const { t } = useApp();

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      title={t('filter_recently_added_tooltip')}
      className={clsx(
        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 whitespace-nowrap',
        active
          ? 'bg-blue-50 border-blue-400 text-blue-700 hover:bg-blue-100 dark:bg-blue-600/20 dark:border-blue-500/70 dark:text-blue-200 dark:hover:bg-blue-600/30 font-semibold'
          : 'bg-white border-slate-200 text-slate-700 hover:text-slate-900 hover:border-slate-300 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-200 dark:hover:border-slate-700'
      )}
    >
      <Clock
        className={clsx(
          'w-3.5 h-3.5 shrink-0',
          active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
        )}
      />
      <span>{t('filter_recently_added')}</span>
    </button>
  );
};
