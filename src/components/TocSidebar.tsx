import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Library,
  Search,
} from 'lucide-react';
import { BookData, ChapterData } from '../types/reader';

interface TocSidebarProps {
  books: BookData[];
  currentBookId: string;
  currentChapterId: string;
  onSelectChapter: (bookId: string, chapterId: string) => void;
  onOpenBookshelf: () => void;
  annotationCountsByChapter: Record<string, number>;
}

const CHUNK_THRESHOLD = 120;
const CHUNK_SIZE = 100;
const SEARCH_RESULT_LIMIT = 150;

const VOLUME_HEADING_RE =
  /^(?:第\s*[一二三四五六七八九十百千零〇\d]+\s*[卷部册辑]|卷\s*[一二三四五六七八九十百千零〇\d上中下前后]|序卷|终卷|正文卷|外传卷?|番外卷?|前传)(?:[\s·:：—\-（(「『【]|$)/;

const CHAPTER_NUM_RE = /^第\s*(\d+)\s*章/;

function isVolumeHeadingTitle(title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed || trimmed.length > 32) return false;
  return VOLUME_HEADING_RE.test(trimmed);
}

interface ChapterChunk {
  key: string;
  label: string;
  items: ChapterData[];
}

function buildChapterChunks(parentKey: string, chapters: ChapterData[]): ChapterChunk[] {
  const chunks: ChapterChunk[] = [];
  for (let i = 0; i < chapters.length; i += CHUNK_SIZE) {
    const slice = chapters.slice(i, i + CHUNK_SIZE);
    const startIdx = i + 1;
    const endIdx = i + slice.length;

    let firstNum: string | null = null;
    let lastNum: string | null = null;
    for (const ch of slice) {
      const m = ch.chapterTitle.trim().match(CHAPTER_NUM_RE);
      if (m) {
        if (firstNum === null) firstNum = m[1];
        lastNum = m[1];
      }
    }

    const label =
      firstNum !== null && lastNum !== null && Number(lastNum) >= Number(firstNum)
        ? firstNum === lastNum
          ? `第 ${firstNum} 章`
          : `第 ${firstNum}–${lastNum} 章`
        : `第 ${startIdx}–${endIdx} 节`;

    chunks.push({
      key: `${parentKey}__${startIdx}_${endIdx}`,
      label,
      items: slice,
    });
  }
  return chunks;
}

interface DerivedVolumeGroup {
  key: string;
  title: string;
  isFrontMatter?: boolean;
  chapters: ChapterData[];
}

function splitIntoVolumeGroups(
  parentKey: string,
  chapters: ChapterData[]
): DerivedVolumeGroup[] | null {
  if (chapters.length === 0) return null;
  let volHeadingCount = 0;
  for (const ch of chapters) {
    if (isVolumeHeadingTitle(ch.chapterTitle)) volHeadingCount++;
  }
  if (volHeadingCount === 0) return null;

  const groups: DerivedVolumeGroup[] = [];
  let frontMatter: ChapterData[] = [];
  let current: DerivedVolumeGroup | null = null;

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const trimmed = ch.chapterTitle.trim();
    if (isVolumeHeadingTitle(trimmed)) {
      if (frontMatter.length > 0) {
        groups.push({
          key: `${parentKey}__front`,
          title: '书前信息',
          isFrontMatter: true,
          chapters: frontMatter,
        });
        frontMatter = [];
      }
      current = {
        key: `${parentKey}__vol_${i}_${ch.id}`,
        title: trimmed,
        chapters: [ch],
      };
      groups.push(current);
    } else if (current) {
      current.chapters.push(ch);
    } else {
      frontMatter.push(ch);
    }
  }

  if (frontMatter.length > 0) {
    groups.push({
      key: `${parentKey}__front`,
      title: '书前信息',
      isFrontMatter: true,
      chapters: frontMatter,
    });
  }

  return groups;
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

  // Build structural tree once per book/search change (independent of active chapter for O(1) switches)
  const tocModel = useMemo(() => {
    if (!activeBook) {
      return {
        mode: 'empty' as const,
        searchMatches: [] as ChapterData[],
        derivedVolumes: [] as DerivedVolumeGroup[],
        flatChapters: [] as ChapterData[],
        flatKey: '',
        tree: [] as {
          volumeId: string;
          volumeTitle: string;
          sections: { sectionTitle: string; chapters: ChapterData[] }[];
        }[],
      };
    }

    const q = tocFilter.trim().toLowerCase();
    if (q) {
      const searchMatches = activeBook.chapters.filter(
        (ch) =>
          ch.chapterTitle.toLowerCase().includes(q) ||
          ch.sectionTitle.toLowerCase().includes(q) ||
          ch.volumeTitle.toLowerCase().includes(q)
      );
      return {
        mode: 'search' as const,
        searchMatches,
        derivedVolumes: [] as DerivedVolumeGroup[],
        flatChapters: [] as ChapterData[],
        flatKey: '',
        tree: [],
      };
    }

    const volMap = new Map<
      string,
      {
        volumeId: string;
        volumeTitle: string;
        sections: Map<string, { sectionTitle: string; chapters: ChapterData[] }>;
      }
    >();

    for (const ch of activeBook.chapters) {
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

    const tree = Array.from(volMap.values()).map((v) => ({
      ...v,
      sections: Array.from(v.sections.values()),
    }));

    // Detect single redundant wrapper (e.g. 正文卷 -> 书名) typical of flat EPUB/TXT imports
    const isSingleFlatWrapper =
      tree.length === 1 &&
      tree[0].sections.length === 1 &&
      (tree[0].volumeTitle === '正文卷' ||
        tree[0].sections[0].sectionTitle === activeBook.title ||
        tree[0].sections[0].sectionTitle === activeBook.title.slice(0, 100));

    if (isSingleFlatWrapper) {
      const sec = tree[0].sections[0];
      const flatKey = `${tree[0].volumeId}__${sec.sectionTitle}`;
      const derivedVolumes = splitIntoVolumeGroups(flatKey, sec.chapters);
      if (derivedVolumes) {
        return {
          mode: 'derivedVolumes' as const,
          searchMatches: [] as ChapterData[],
          derivedVolumes,
          flatChapters: [] as ChapterData[],
          flatKey,
          tree,
        };
      }
      return {
        mode: 'flat' as const,
        searchMatches: [] as ChapterData[],
        derivedVolumes: [] as DerivedVolumeGroup[],
        flatChapters: sec.chapters,
        flatKey,
        tree,
      };
    }

    return {
      mode: 'tree' as const,
      searchMatches: [] as ChapterData[],
      derivedVolumes: [] as DerivedVolumeGroup[],
      flatChapters: [] as ChapterData[],
      flatKey: '',
      tree,
    };
  }, [activeBook, tocFilter]);

  const renderChapterBtn = (ch: ChapterData, labelOverride?: string) => {
    if (!activeBook) return null;
    const isActive = ch.id === currentChapterId;
    const noteCount = annotationCountsByChapter[ch.id] || 0;
    return (
      <button
        key={ch.id}
        type="button"
        title={labelOverride ?? ch.chapterTitle}
        onClick={() => onSelectChapter(activeBook.id, ch.id)}
        className={`w-full flex items-start justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors text-left ${
          isActive
            ? 'bg-[#EEF4FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300 font-semibold'
            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-200'
        }`}
      >
        <span className="min-w-0 leading-snug break-words">{labelOverride ?? ch.chapterTitle}</span>
        {noteCount > 0 && (
          <span className="text-[11px] font-mono-num text-[#3B82F6] dark:text-blue-400 shrink-0 leading-snug">
            {noteCount}
          </span>
        )}
      </button>
    );
  };

  const renderChapterListWithChunking = (parentKey: string, chapters: ChapterData[]) => {
    if (chapters.length <= CHUNK_THRESHOLD) {
      return chapters.map((ch) => renderChapterBtn(ch));
    }

    const chunks = buildChapterChunks(parentKey, chapters);
    return chunks.map((grp) => {
      const hasActive = grp.items.some((c) => c.id === currentChapterId);
      const explicit = expandedGroups[grp.key];
      const isOpen = explicit !== undefined ? explicit : hasActive;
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
              hasActive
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
            <span className="ml-auto text-[10px] font-mono-num tabular-nums text-slate-400 shrink-0">
              {grp.items.length}
            </span>
          </button>
          {isOpen && (
            <div className="pl-2 space-y-0.5">
              {grp.items.map((ch) => renderChapterBtn(ch))}
            </div>
          )}
        </div>
      );
    });
  };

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
        {tocModel.mode === 'empty' && (
          <div className="py-10 text-center text-xs text-slate-400">
            未找到匹配篇目
          </div>
        )}

        {tocModel.mode === 'search' && (
          tocModel.searchMatches.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              未找到匹配篇目
            </div>
          ) : (
            <div className="space-y-0.5">
              {tocModel.searchMatches
                .slice(0, SEARCH_RESULT_LIMIT)
                .map((ch) => renderChapterBtn(ch))}
              {tocModel.searchMatches.length > SEARCH_RESULT_LIMIT && (
                <div className="px-2.5 py-1.5 text-[11px] text-slate-400">
                  仅展示前 {SEARCH_RESULT_LIMIT} 条匹配结果，请缩小关键词范围
                </div>
              )}
            </div>
          )
        )}

        {tocModel.mode === 'derivedVolumes' && (
          tocModel.derivedVolumes.map((volGrp) => {
            const hasActive = volGrp.chapters.some((c) => c.id === currentChapterId);
            const explicit = expandedGroups[volGrp.key];
            const isOpen = explicit !== undefined ? explicit : hasActive;
            const noteTotal = volGrp.chapters.reduce(
              (acc, ch) => acc + (annotationCountsByChapter[ch.id] || 0),
              0
            );
            return (
              <div key={volGrp.key} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedGroups((prev) => ({
                      ...prev,
                      [volGrp.key]: !isOpen,
                    }))
                  }
                  className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-xs transition-colors text-left ${
                    hasActive
                      ? 'font-semibold text-[#1D4ED8] dark:text-blue-300 bg-blue-50/55 dark:bg-blue-950/35'
                      : volGrp.isFrontMatter
                        ? 'font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        : 'font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  )}
                  <span className="truncate">{volGrp.title}</span>
                  <span className="ml-auto flex items-center gap-1.5 shrink-0 font-mono-num tabular-nums">
                    {noteTotal > 0 && (
                      <span className="text-[10px] text-[#3B82F6] dark:text-blue-400">
                        {noteTotal}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400">
                      {volGrp.chapters.length}
                    </span>
                  </span>
                </button>

                {isOpen && (
                  <div className="pl-2.5 space-y-0.5">
                    {renderChapterListWithChunking(volGrp.key, volGrp.chapters)}
                  </div>
                )}
              </div>
            );
          })
        )}

        {tocModel.mode === 'flat' && (
          <div className="space-y-0.5">
            {renderChapterListWithChunking(tocModel.flatKey, tocModel.flatChapters)}
          </div>
        )}

        {tocModel.mode === 'tree' && (
          tocModel.tree.map((vol) => {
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
                              {renderChapterListWithChunking(secKey, sec.chapters)}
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
