'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useApp } from '@/components/AppProvider';
import { RatingStars } from '@/components/RatingStars';
import { formatMediaUrl, getKeyFieldLabel, getSplitValues, isRecentlyAddedMovie } from '@/lib/utils';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpDown, Film, Edit, Tag, X, Search, RotateCcw } from 'lucide-react';
import { clsx } from 'clsx';
import { KeyItemGroup } from '@/lib/types';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { TagFilterPopover } from '@/components/TagFilterPopover';
import { RatingRangeFilter } from '@/components/RatingRangeFilter';
import { RecentlyAddedFilterButton } from '@/components/RecentlyAddedFilterButton';

function KeyItemsContent() {
  const {
    settings,
    updateKeyItemRating,
    openEditKeyItemModal,
    loading: appLoading,
    t,
    databaseState,
    movies,
    setHeaderSelectedTags,
    setOnRemoveHeaderTag,
  } = useApp();
  const router = useRouter();
  const searchParams = useSearchParams();

  const keyFields = settings?.key_fields && settings.key_fields.length > 0 ? settings.key_fields : ['genre'];
  const currentFieldParam = searchParams.get('field');
  const activeKeyField = currentFieldParam && keyFields.includes(currentFieldParam) ? currentFieldParam : keyFields[0] || 'genre';
  const keyLabel = getKeyFieldLabel(activeKeyField, settings, t);

  const [keyGroups, setKeyGroups] = useState<KeyItemGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);

  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [ratingRange, setRatingRange] = useState<[number, number]>([1, 5]);
  const [recentlyAddedOnly, setRecentlyAddedOnly] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isTextListModalOpen, setIsTextListModalOpen] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  const textListModalRef = useFocusTrap<HTMLDivElement>(isTextListModalOpen);

  // Load key item groups for the active key field
  useEffect(() => {
    let isMounted = true;
    const fetchGroups = async () => {
      setGroupsLoading(true);
      try {
        if (typeof window !== 'undefined' && window.api?.getKeyItemGroups) {
          const data = await window.api.getKeyItemGroups(activeKeyField);
          if (isMounted) {
            setKeyGroups(data);
          }
        }
      } catch (err) {
        console.error('Failed to load key item groups:', err);
      } finally {
        if (isMounted) {
          setGroupsLoading(false);
        }
      }
    };
    fetchGroups();
    return () => {
      isMounted = false;
    };
  }, [activeKeyField, movies, databaseState.activeId]);

  // Restore filter/sort state from sessionStorage on mount
  useEffect(() => {
    try {
      const storageKey = `movie_manager_key_items_page_state_${activeKeyField}`;
      const savedStateStr = sessionStorage.getItem(storageKey);
      if (savedStateStr) {
        const savedState = JSON.parse(savedStateStr);
        if (!savedState.dbId || !databaseState.activeId || savedState.dbId === databaseState.activeId) {
          if (savedState.sortOrder) setSortOrder(savedState.sortOrder);
          if (
            Array.isArray(savedState.ratingRange) &&
            savedState.ratingRange.length === 2
          ) {
            setRatingRange([
              Number(savedState.ratingRange[0]) || 1,
              Number(savedState.ratingRange[1]) || 5,
            ]);
          } else if (savedState.ratingFilter !== undefined) {
            if (savedState.ratingFilter === 'gte4') {
              setRatingRange([4, 5]);
            } else if (savedState.ratingFilter === 'gte3') {
              setRatingRange([3, 5]);
            } else if (savedState.ratingFilter !== 'all') {
              const r = Number(savedState.ratingFilter);
              if (r >= 1 && r <= 5) setRatingRange([r, r]);
            } else {
              setRatingRange([1, 5]);
            }
          }
          if (Array.isArray(savedState.selectedTags)) {
            setSelectedTags(savedState.selectedTags);
          } else if (savedState.tagFilter && savedState.tagFilter !== 'all') {
            setSelectedTags([savedState.tagFilter]);
          } else {
            setSelectedTags([]);
          }
          if (savedState.searchQuery !== undefined) setSearchQuery(savedState.searchQuery);
          setRecentlyAddedOnly(Boolean(savedState.recentlyAddedOnly));
        }
      } else {
        setSelectedTags([]);
        setRatingRange([1, 5]);
        setRecentlyAddedOnly(false);
        setSearchQuery('');
        setSortOrder('asc');
      }
    } catch (e) {
      console.error('Failed to load filter state from sessionStorage:', e);
    }
    setIsInitialized(true);
  }, [databaseState.activeId, activeKeyField]);

  // Save filter/sort state to sessionStorage when changed
  useEffect(() => {
    if (!isInitialized) return;
    try {
      const storageKey = `movie_manager_key_items_page_state_${activeKeyField}`;
      const stateToSave = {
        dbId: databaseState.activeId,
        sortOrder,
        ratingRange,
        recentlyAddedOnly,
        selectedTags,
        searchQuery,
      };
      sessionStorage.setItem(storageKey, JSON.stringify(stateToSave));
    } catch (e) {
      console.error('Failed to save filter state to sessionStorage:', e);
    }
  }, [sortOrder, ratingRange, recentlyAddedOnly, selectedTags, searchQuery, isInitialized, databaseState.activeId, activeKeyField]);

  // Reset filters when active database changes
  const prevActiveDbRef = React.useRef(databaseState.activeId);
  useEffect(() => {
    if (prevActiveDbRef.current && databaseState.activeId && prevActiveDbRef.current !== databaseState.activeId) {
      setSelectedTags([]);
      setRatingRange([1, 5]);
      setRecentlyAddedOnly(false);
      setSearchQuery('');
    }
    prevActiveDbRef.current = databaseState.activeId;
  }, [databaseState.activeId]);

  const toggleTag = React.useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }, []);

  useEffect(() => {
    setHeaderSelectedTags(selectedTags);
    return () => {
      setHeaderSelectedTags([]);
    };
  }, [selectedTags, setHeaderSelectedTags]);

  useEffect(() => {
    setOnRemoveHeaderTag(toggleTag);
    return () => {
      setOnRemoveHeaderTag(null);
    };
  }, [toggleTag, setOnRemoveHeaderTag]);

  const recentCountBySignature = React.useMemo(() => {
    if (!recentlyAddedOnly) return null;
    const nowMs = Date.now();
    const counts = new Map<string, number>();
    for (const movie of movies) {
      if (!isRecentlyAddedMovie(movie, nowMs)) continue;
      const values = getSplitValues((movie as any)[activeKeyField]);
      for (const val of values) {
        const signature = JSON.stringify({ [activeKeyField]: val });
        counts.set(signature, (counts.get(signature) || 0) + 1);
      }
    }
    return counts;
  }, [recentlyAddedOnly, movies, activeKeyField]);

  const loading = appLoading || groupsLoading;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-full bg-slate-200/70 dark:bg-slate-900/50 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 min-[1600px]:grid-cols-4 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="glass-card rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="aspect-video w-full bg-slate-200 dark:bg-slate-900 rounded-lg animate-pulse" />
              <div className="space-y-2">
                <div className="h-6 w-3/4 bg-slate-200 dark:bg-slate-900 rounded animate-pulse" />
                <div className="h-4 w-1/2 bg-slate-200 dark:bg-slate-900 rounded animate-pulse" />
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-between">
                <div className="h-6 w-24 bg-slate-200 dark:bg-slate-900 rounded animate-pulse" />
                <div className="h-6 w-16 bg-slate-200 dark:bg-slate-900 rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Extract all unique tags
  const availableTags = Array.from(
    new Set(
      keyGroups.flatMap((g) =>
        g.tags ? g.tags.split(',').map((t) => t.trim()).filter(Boolean) : []
      )
    )
  ).sort((a, b) => a.localeCompare(b, 'ja'));

  const isRatingFiltered = ratingRange[0] > 1 || ratingRange[1] < 5;

  const hasActiveFilters =
    selectedTags.length > 0 || isRatingFiltered || recentlyAddedOnly || searchQuery.trim() !== '';

  const resetAllFilters = () => {
    setSelectedTags([]);
    setRatingRange([1, 5]);
    setRecentlyAddedOnly(false);
    setSearchQuery('');
  };

  const filteredGroups = keyGroups.filter((g) => {
    if (g.rating < ratingRange[0] || g.rating > ratingRange[1]) {
      return false;
    }
    if (recentCountBySignature !== null && !recentCountBySignature.has(g.key_signature)) {
      return false;
    }
    if (selectedTags.length > 0) {
      if (!g.tags) return false;
      const groupTags = g.tags.split(',').map((t) => t.trim());
      if (!selectedTags.every((tag) => groupTags.includes(tag))) return false;
    }
    if (searchQuery.trim()) {
      const terms = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matchTargets = [...Object.values(g.key_values)];
      if (g.sort_key) matchTargets.push(g.sort_key);
      const targetText = matchTargets.join(' ').toLowerCase();
      if (!terms.every((term) => targetText.includes(term))) {
        return false;
      }
    }
    return true;
  });

  const handleRatingChange = async (signature: string, newRating: number) => {
    setKeyGroups((prev) =>
      prev.map((g) => (g.key_signature === signature ? { ...g, rating: newRating } : g))
    );
    await updateKeyItemRating(signature, newRating);
  };

  const sortedGroups = [...filteredGroups].sort((a, b) => {
    const aVal = (activeKeyField === 'cast' && a.sort_key) ? a.sort_key : Object.values(a.key_values).join(' / ');
    const bVal = (activeKeyField === 'cast' && b.sort_key) ? b.sort_key : Object.values(b.key_values).join(' / ');
    return sortOrder === 'desc' ? bVal.localeCompare(aVal, 'ja') : aVal.localeCompare(bVal, 'ja');
  });

  const toggleSort = () => {
    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
  };

  const handleRowClick = (group: KeyItemGroup) => {
    const params = new URLSearchParams();
    params.set('filter', group.key_signature);
    if (recentlyAddedOnly) {
      params.set('recent', '1');
    }
    router.push(`/movies?${params.toString()}`);
  };

  return (
    <>
      <div className="space-y-6">
        {/* Controls Bar */}
        <div className="space-y-3 pb-6 border-b border-slate-200 dark:border-slate-800/80 select-none">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Left Group: Search + Tag Filter + Rating Filter + Reset */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              {/* Search Form */}
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('movies_list_search_placeholder')}
                  className="pl-8 pr-7 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all w-44 sm:w-56 hover:border-slate-300 dark:hover:border-slate-700"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5 rounded transition-colors cursor-pointer"
                    title={t('movies_list_search_clear')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Tag Filter Controls (Multi-select Popover) */}
              <TagFilterPopover
                availableTags={availableTags}
                selectedTags={selectedTags}
                onChange={setSelectedTags}
                onToggleTag={toggleTag}
              />

              {/* Rating Filter Controls (2-Thumb Range Slider) */}
              <RatingRangeFilter
                value={ratingRange}
                onChange={setRatingRange}
              />

              {/* Recently Added Filter Toggle Button (24h) */}
              <RecentlyAddedFilterButton
                active={recentlyAddedOnly}
                onToggle={() => setRecentlyAddedOnly((prev) => !prev)}
              />

              {/* Clear All Filters Button (inline when active) */}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-300 dark:bg-slate-800/90 dark:hover:bg-slate-700 dark:text-slate-200 dark:hover:text-white dark:border-slate-700 transition-all cursor-pointer"
                  title={t('filter_reset_all')}
                >
                  <RotateCcw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{t('filter_clear_short')}</span>
                </button>
              )}
            </div>

            {/* Right Group: Sort Bar & Text List Button */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Sort Bar */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <ArrowUpDown className="w-3.5 h-3.5" /> {t('key_list_sort_label')}
                </span>
                <button
                  onClick={toggleSort}
                  className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-all cursor-pointer"
                >
                  <span>{keyLabel}</span>
                  <ArrowUpDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                </button>
              </div>

              {/* Text List Button */}
              <button
                onClick={() => setIsTextListModalOpen(true)}
                className="flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-medium bg-blue-50 hover:bg-blue-100 text-blue-700 hover:text-blue-800 border border-blue-200 dark:bg-blue-600/20 dark:hover:bg-blue-600/30 dark:text-blue-300 dark:hover:text-blue-200 dark:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-all cursor-pointer"
              >
                <span>{t('key_list_text_display')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Empty State */}
        {sortedGroups.length === 0 && (
          <div className="glass-card rounded-xl p-8 sm:p-12 text-center border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
            <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mx-auto text-slate-400 border border-slate-200 dark:border-slate-700/50">
              <Film className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 tracking-tight">{t('key_list_empty')}</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {hasActiveFilters
                ? t('movies_list_empty_filter_desc')
                : t('key_list_empty_desc')}
            </p>
            {hasActiveFilters && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition-all cursor-pointer active:scale-95"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t('filter_reset_all')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Key Item Groups List */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 min-[1600px]:grid-cols-4 gap-6">
          {sortedGroups.map((group) => {
            const imageSrc = formatMediaUrl(group.summary_image_path);

            return (
              <div
                key={group.key_signature}
                className="glass-card glass-card-hover rounded-xl overflow-hidden flex flex-col justify-between border border-slate-200/90 dark:border-slate-800/80 transition-all shadow-sm"
              >
                {/* Summary Image (720x405 Aspect Ratio) */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleRowClick(group)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleRowClick(group);
                    }
                  }}
                  className="relative aspect-video w-full bg-slate-200 dark:bg-slate-950 overflow-hidden group/img cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset"
                >
                  {imageSrc ? (
                    <img
                      src={imageSrc}
                      alt="Group Summary"
                      draggable={false}
                      className="w-full h-full object-cover group-hover/img:scale-105 group-focus-visible/img:scale-105 transition-transform duration-300 pointer-events-none"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-900/80 gap-1.5 select-none">
                      <Film className="w-10 h-10 opacity-40" />
                      <span className="text-xs font-medium tracking-wider">NO IMAGE</span>
                    </div>
                  )}

                  {/* Badge count */}
                  <div className="absolute top-3 right-3 px-3 py-1 rounded-full bg-slate-950/60 backdrop-blur-md text-xs font-semibold text-blue-300 border border-blue-500/30 shadow-sm z-10 select-none">
                    {t('key_list_movies_count', {
                      count:
                        recentCountBySignature !== null
                          ? (recentCountBySignature.get(group.key_signature) ?? 0)
                          : group.movie_count,
                    })}
                  </div>
                </div>

                {/* Group Metadata & Rating */}
                <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="space-y-1">
                      {Object.values(group.key_values).map((val, idx) => (
                        <div key={idx} className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight line-clamp-1">
                          {val}
                        </div>
                      ))}
                    </div>

                    {/* Key Item Tags Display */}
                    {group.tags && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Tag className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                        {group.tags.split(',').map((t, idx) => {
                          const trimmedTag = t.trim();
                          if (!trimmedTag) return null;
                          const isSelected = selectedTags.includes(trimmedTag);
                          return (
                            <button
                              key={idx}
                              onClick={() => toggleTag(trimmedTag)}
                              className={clsx(
                                'px-2.5 py-1 rounded-lg border text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer',
                                isSelected
                                  ? 'bg-blue-600 text-white border-blue-500 font-semibold shadow-sm'
                                  : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100 dark:bg-blue-600/20 dark:border-blue-500/30 dark:text-blue-300 dark:hover:bg-blue-600/30'
                              )}
                            >
                              {trimmedTag}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-200/90 dark:border-slate-800/80 flex items-center justify-between gap-2">
                    <div className="flex items-center shrink-0">
                      <RatingStars
                        rating={group.rating}
                        size="sm"
                        onChange={(newRating) => handleRatingChange(group.key_signature, newRating)}
                      />
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 select-none">
                      <button
                        onClick={() => openEditKeyItemModal(group)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 dark:hover:text-slate-100 text-xs font-medium dark:border-slate-800 dark:hover:border-slate-700 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer whitespace-nowrap shrink-0 select-none"
                        title={t('edit')}
                      >
                        <Edit className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>{t('edit')}</span>
                      </button>

                      <button
                        onClick={() => handleRowClick(group)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 hover:text-blue-800 border border-blue-200 dark:bg-blue-600/20 dark:hover:bg-blue-600/30 dark:text-blue-300 dark:hover:text-blue-200 text-xs font-medium dark:border-blue-500/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer whitespace-nowrap shrink-0 select-none"
                      >
                        <span>{t('movies_list_title')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Text List Modal */}
      {isTextListModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div ref={textListModalRef} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh] shadow-2xl">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/90">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 select-none">{t('key_list_text_display')}</h3>
              <button
                onClick={() => setIsTextListModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body / Tag Cloud Items */}
            <div className="p-6 overflow-y-auto flex-1 max-h-[60vh]">
              {sortedGroups.length === 0 ? (
                <div className="text-center py-8 text-slate-500 dark:text-slate-400 text-sm">
                  {t('key_list_empty')}
                </div>
              ) : (
                <div className="flex flex-wrap gap-3">
                  {sortedGroups.map((group) => {
                    const keyText = Object.values(group.key_values).join(' / ');
                    return (
                      <button
                        key={group.key_signature}
                        onClick={() => {
                          setIsTextListModalOpen(false);
                          handleRowClick(group);
                        }}
                        className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-100 hover:bg-blue-600 text-slate-700 hover:text-white border border-slate-200 hover:border-blue-500 dark:bg-slate-800/80 dark:hover:bg-blue-600 dark:text-slate-200 dark:hover:text-white dark:border-slate-700/70 dark:hover:border-blue-500 transition-all cursor-pointer shadow-sm hover:shadow-blue-500/20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        {keyText}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function KeyItemsPage() {
  const { t } = useApp();
  return (
    <Suspense fallback={<div className="flex justify-center p-12 text-slate-400">{t('loading')}</div>}>
      <KeyItemsContent />
    </Suspense>
  );
}
