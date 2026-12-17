import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Library,
  Search,
} from 'lucide-react';
import { BookData } from '../types/reader';

interface TocSidebarProps {
  books: BookData[];
  currentBookId: string;
  currentChapterId: string;
  onSelectChapter: (bookId: string, chapterId: string) => void;
  onOpenBookshelf: () => void;
  annotationCountsByChapter: Record<string, number>;
}

export const TocSidebar: React.FC<TocSidebarProps> = ({
  books,
  currentBookId,
  currentChapterId,
  onSelectChapter,
  onOpenBookshelf,
  annotationCountsByChapter,
}) => {
  const [tocFilter, setTocFilter] = useState('');
  const [collapsedVols, setCollapsedVols] = useState<Record<string, boolean>>({});
  const [collapsedSecs, setCollapsedSecs] = useState<Record<string, boolean>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const activeBook = useMemo(
    () => books.find((b) => b.id === currentBookId) || books[0],
    [books, currentBookId]
  );

  const tree = useMemo(() => {
    if (!activeBook) return [];
    const q = tocFilter.trim().toLowerCase();
    const volMap = new Map<
      string,
      {
        volumeId: string;
        volumeTitle: string;
        sections: Map<
          string,
          {
            sectionTitle: string;
            chapters: typeof activeBook.chapters;
          }
        >;
      }
    >();

    for (const ch of activeBook.chapters) {
      const matches =
        !q ||
        ch.chapterTitle.toLowerCase().includes(q) ||
        ch.sectionTitle.toLowerCase().includes(q) ||
        ch.volumeTitle.toLowerCase().includes(q);
      if (!matches) continue;

      if (!volMap.has(ch.volumeId)) {
        volMap.set(ch.volumeId, {
          volumeId: ch.volumeId,
          volumeTitle: ch.volumeTitle,
          sections: new Map(),
        });
      }
      const vol = volMap.get(ch.volumeId)!;
      if (!vol.sections.has(ch.sectionTitle)) {
        vol.sections.set(ch.sectionTitle, {
          sectionTitle: ch.sectionTitle,
          chapters: [],
        });
      }
      vol.sections.get(ch.sectionTitle)!.chapters.push(ch);
    }

    return Array.from(volMap.values()).map((v) => ({
      ...v,
      sections: Array.from(v.sections.values()),
    }));
  }, [activeBook, tocFilter]);

  return (
    <aside className="w-60 xl:w-64 shrink-0 h-full flex flex-col bg-white/95 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-2xl overflow-hidden">
      {/* Compact Book Switcher & TOC Search */}
      <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <select
            value={activeBook?.id || ''}
            onChange={(e) => {
              const target = books.find((b) => b.id === e.target.value);
              if (target?.chapters[0]) {
                onSelectChapter(target.id, target.chapters[0].id);
              }
            }}
            className="flex-1 min-w-0 h-8 px-2.5 rounded-xl bg-[#F4F6FA] dark:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 truncate"
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                《{b.title}》
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenBookshelf}
            title="打开我的书架"
            className="h-8 w-8 rounded-xl bg-[#F4F6FA] dark:bg-slate-800 hover:bg-[#EEF4FF] hover:text-[#1D4ED8] text-slate-500 flex items-center justify-center shrink-0 transition-colors"
          >
            <Library className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={tocFilter}
            onChange={(e) => setTocFilter(e.target.value)}
            placeholder="定位章节…"
            className="w-full h-8 pl-8 pr-3 rounded-xl bg-[#F7F8FA] dark:bg-slate-800/80 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
      </div>

      {/* Hierarchical Chapter Tree */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {tree.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            未找到匹配篇目
          </div>
        ) : (
          tree.map((vol) => {
            const isVolCollapsed = collapsedVols[vol.volumeId];
            return (
              <div key={vol.volumeId} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedVols((prev) => ({
                      ...prev,
                      [vol.volumeId]: !prev[vol.volumeId],
                    }))
                  }
                  className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left"
                >
                  {isVolCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{vol.volumeTitle}</span>
                </button>

                {!isVolCollapsed && (
                  <div className="pl-2.5 space-y-0.5">
                    {vol.sections.map((sec) => {
                      const secKey = `${vol.volumeId}__${sec.sectionTitle}`;
                      const isSecCollapsed = collapsedSecs[secKey];
                      return (
                        <div key={secKey} className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedSecs((prev) => ({
                                ...prev,
                                [secKey]: !prev[secKey],
                              }))
                            }
                            className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors text-left"
                          >
                            {isSecCollapsed ? (
                              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                            <span className="truncate">{sec.sectionTitle}</span>
                            <span className="ml-auto text-[10px] font-mono-num tabular-nums text-slate-400 shrink-0">
                              {sec.chapters.length}
                            </span>
                          </button>

                          {!isSecCollapsed && (
                            <div className="pl-3.5 space-y-0.5">
                              {(() => {
                                const renderChapterBtn = (ch: (typeof sec.chapters)[number]) => {
                                  const isActive = ch.id === currentChapterId;
                                  const noteCount = annotationCountsByChapter[ch.id] || 0;
                                  return (
                                    <button
                                      key={ch.id}
                                      type="button"
                                      onClick={() => onSelectChapter(activeBook.id, ch.id)}
                                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors text-left ${
                                        isActive
                                          ? 'bg-[#EEF4FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300 font-semibold'
                                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
                                      }`}
                                    >
                                      <span className="truncate">{ch.chapterTitle}</span>
                                      {noteCount > 0 && (
                                        <span className="text-[11px] font-mono-num text-[#3B82F6] dark:text-blue-400 shrink-0">
                                          {noteCount}
                                        </span>
                                      )}
                                    </button>
                                  );
                                };

                                if (tocFilter.trim()) {
                                  const limited = sec.chapters.slice(0, 150);
                                  return (
                                    <>
                                      {limited.map(renderChapterBtn)}
                                      {sec.chapters.length > 150 && (
                                        <div className="px-2.5 py-1.5 text-[11px] text-slate-400">
                                          仅展示前 150 条匹配结果，请缩小关键词范围
                                        </div>
                                      )}
                                    </>
                                  );
                                }

                                if (sec.chapters.length <= 120) {
                                  return sec.chapters.map(renderChapterBtn);
                                }

                                const GROUP_SIZE = 100;
                                const groups: {
                                  key: string;
                                  label: string;
                                  items: typeof sec.chapters;
                                  hasActive: boolean;
                                }[] = [];

                                for (let g = 0; g < sec.chapters.length; g += GROUP_SIZE) {
                                  const slice = sec.chapters.slice(g, g + GROUP_SIZE);
                                  const startNum = g + 1;
                                  const endNum = g + slice.length;
                                  groups.push({
                                    key: `${secKey}__${startNum}_${endNum}`,
                                    label: `第 ${startNum}–${endNum} 节`,
                                    items: slice,
                                    hasActive: slice.some((c) => c.id === currentChapterId),
                                  });
                                }

                                return groups.map((grp) => {
                                  const explicit = expandedGroups[grp.key];
                                  const isOpen = explicit !== undefined ? explicit : grp.hasActive;
                                  return (
                                    <div key={grp.key} className="space-y-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedGroups((prev) => ({
                                            ...prev,
                                            [grp.key]: !isOpen,
                                          }))
                                        }
                                        className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-medium transition-colors text-left ${
                                          grp.hasActive
                                            ? 'text-[#1D4ED8] dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/30'
                                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                        }`}
                                      >
                                        {isOpen ? (
                                          <ChevronDown className="w-3 h-3 shrink-0" />
                                        ) : (
                                          <ChevronRight className="w-3 h-3 shrink-0" />
                                        )}
                                        <span className="truncate font-mono-num">{grp.label}</span>
                                        <span className="ml-auto text-[10px] font-mono-num text-slate-400 shrink-0">
                                          {grp.items.length}
                                        </span>
                                      </button>
                                      {isOpen && (
                                        <div className="pl-2 space-y-0.5">
                                          {grp.items.map(renderChapterBtn)}
                                        </div>
                                      )}
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
