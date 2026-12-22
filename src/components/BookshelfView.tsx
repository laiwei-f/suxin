import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  FileUp,
  GitFork,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  ParsedBookResult,
  ParseProgressInfo,
  parseEpubFile,
  parseTextOrMarkdownFile,
} from '../lib/bookParser';
import { postAiJson } from '../lib/apiClient';
import {
  FingerprintBookInput,
  formatRecordCountsSummary,
  ReimportMatchResult,
} from '../lib/bookIdentity';
import {
  AnnotationItem,
  BookData,
  BookFormat,
  BookmarkItem,
} from '../types/reader';

interface BookshelfViewProps {
  books: BookData[];
  annotations: AnnotationItem[];
  bookmarks: BookmarkItem[];
  currentBookId: string;
  onSelectChapter: (bookId: string, chapterId: string) => void;
  onOpenMindMapForBook: (bookId: string) => void;
  onAddCustomBook: (input: {
    title: string;
    author: string;
    era: string;
    description: string;
    format?: BookFormat;
    coverImage?: string;
    coverAssetId?: string;
    assetBlobs?: Record<string, Blob>;
    chapters: {
      volumeTitle?: string;
      chapterTitle: string;
      eraLabel?: string;
      paragraphs: {
        original: string;
        translation: string;
        tags: string[];
        scholarNote?: string;
        images?: { src: string; alt?: string; assetId?: string }[];
      }[];
    }[];
  }) => Promise<{ bookId: string; chapterId: string }>;
  onDeleteCustomBook: (bookId: string) => Promise<void>;
  onFindRecoverableBookData?: (input: FingerprintBookInput) => ReimportMatchResult | null;
  desktopDataDir?: string | null;
  onClearCache?: () => Promise<void>;
}

const COVER_PALETTES: Record<
  NonNullable<BookData['coverTone']>,
  { bg: string; spine: string; text: string; accent: string }
> = {
  cobalt: {
    bg: 'from-[#EFF4FF] via-[#F7F9FF] to-[#E8F0FE] dark:from-[#172554]/70 dark:to-[#1E293B]',
    spine: 'bg-[#2563EB]/15 dark:bg-[#3B82F6]/25',
    text: 'text-[#1E3A8A] dark:text-blue-200',
    accent: 'text-[#2563EB] dark:text-blue-400',
  },
  sage: {
    bg: 'from-[#EFF7F2] via-[#F6FAF7] to-[#E3F1E8] dark:from-[#064E3B]/50 dark:to-[#1E293B]',
    spine: 'bg-[#059669]/15 dark:bg-[#10B981]/25',
    text: 'text-[#14532D] dark:text-emerald-200',
    accent: 'text-[#059669] dark:text-emerald-400',
  },
  amber: {
    bg: 'from-[#FCF6EA] via-[#FDFBF5] to-[#F7ECD7] dark:from-[#78350F]/45 dark:to-[#1E293B]',
    spine: 'bg-[#B45309]/15 dark:bg-[#D97706]/25',
    text: 'text-[#78350F] dark:text-amber-200',
    accent: 'text-[#B45309] dark:text-amber-400',
  },
  plum: {
    bg: 'from-[#F5F3FF] via-[#FAF9FF] to-[#EDE9FE] dark:from-[#4C1D95]/45 dark:to-[#1E293B]',
    spine: 'bg-[#7C3AED]/15 dark:bg-[#8B5CF6]/25',
    text: 'text-[#4C1D95] dark:text-violet-200',
    accent: 'text-[#7C3AED] dark:text-violet-400',
  },
  teal: {
    bg: 'from-[#EFF8FA] via-[#F6FBFC] to-[#E2F2F5] dark:from-[#134E4A]/50 dark:to-[#1E293B]',
    spine: 'bg-[#0D9488]/15 dark:bg-[#14B8A6]/25',
    text: 'text-[#134E4A] dark:text-teal-200',
    accent: 'text-[#0D9488] dark:text-teal-400',
  },
};

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  books,
  annotations,
  bookmarks,
  currentBookId,
  onSelectChapter,
  onOpenMindMapForBook,
  onAddCustomBook,
  onDeleteCustomBook,
  onFindRecoverableBookData,
  desktopDataDir,
  onClearCache,
}) => {
  const [filter, setFilter] = useState<'all' | 'classic' | 'custom'>('all');
  const [search, setSearch] = useState('');
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'file' | 'paste'>('file');

  // File upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState<ParseProgressInfo | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedPreview, setParsedPreview] = useState<ParsedBookResult | null>(null);

  // Paste text state
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteAuthor, setPasteAuthor] = useState('');
  const [pasteChapterTitle, setPasteChapterTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [useAiSplit, setUseAiSplit] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cleaningCache, setCleaningCache] = useState(false);

  // Prevent browser/WebView2 from navigating to dropped files outside the dropzone
  useEffect(() => {
    const preventDropNav = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventDropNav);
    window.addEventListener('drop', preventDropNav);
    return () => {
      window.removeEventListener('dragover', preventDropNav);
      window.removeEventListener('drop', preventDropNav);
    };
  }, []);

  const statsByBook = useMemo(() => {
    const map: Record<string, { annotations: number; stars: number }> = {};
    for (const a of annotations) {
      if (!map[a.bookId]) map[a.bookId] = { annotations: 0, stars: 0 };
      map[a.bookId].annotations++;
    }
    for (const b of bookmarks) {
      if (!b.isStarred) continue;
      if (!map[b.bookId]) map[b.bookId] = { annotations: 0, stars: 0 };
      map[b.bookId].stars++;
    }
    return map;
  }, [annotations, bookmarks]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      if (filter === 'classic' && b.isCustom) return false;
      if (filter === 'custom' && !b.isCustom) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.authorLine.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
      );
    });
  }, [books, filter, search]);

  const recoverableMatch = useMemo(() => {
    if (!parsedPreview || !onFindRecoverableBookData) return null;
    return onFindRecoverableBookData({
      title: parsedPreview.title,
      author: parsedPreview.author,
      chapters: parsedPreview.chapters,
    });
  }, [onFindRecoverableBookData, parsedPreview]);

  const revokePreviewAssets = (preview: ParsedBookResult | null) => {
    if (!preview) return;
    if (preview.coverImage?.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(preview.coverImage);
      } catch {
        // ignore
      }
    }
    const seen = new Set<string>();
    for (const ch of preview.chapters) {
      for (const p of ch.paragraphs) {
        for (const img of p.images || []) {
          if (img.src.startsWith('blob:') && !seen.has(img.src)) {
            seen.add(img.src);
            try {
              URL.revokeObjectURL(img.src);
            } catch {
              // ignore
            }
          }
        }
      }
    }
  };

  const handleFileSelected = async (file: File) => {
    setParseError(null);
    setParsing(true);
    setParseProgress(null);
    revokePreviewAssets(parsedPreview);
    setParsedPreview(null);
    try {
      const nameLower = file.name.toLowerCase();
      if (nameLower.endsWith('.epub')) {
        const res = await parseEpubFile(file, (prog) => setParseProgress(prog));
        setParsedPreview(res);
      } else if (
        nameLower.endsWith('.txt') ||
        nameLower.endsWith('.md') ||
        nameLower.endsWith('.markdown') ||
        nameLower.endsWith('.html') ||
        nameLower.endsWith('.htm')
      ) {
        const res = await parseTextOrMarkdownFile(file);
        setParsedPreview(res);
      } else {
        throw new Error('暂支持 EPUB、TXT、Markdown (.md) 与 HTML 格式图书文件');
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '图书解析失败，请检查文件完整性');
    } finally {
      setParsing(false);
      setParseProgress(null);
    }
  };

  const handleConfirmFileImport = async () => {
    if (!parsedPreview) return;
    setSaving(true);
    try {
      const created = await onAddCustomBook({
        title: parsedPreview.title,
        author: parsedPreview.author,
        era: parsedPreview.era,
        description: parsedPreview.description,
        format: parsedPreview.format,
        coverImage: parsedPreview.coverImage,
        coverAssetId: parsedPreview.coverAssetId,
        assetBlobs: parsedPreview.assetBlobs,
        chapters: parsedPreview.chapters,
      });
      setImportModalOpen(false);
      setParsedPreview(null);
      onSelectChapter(created.bookId, created.chapterId);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '保存图书失败');
    } finally {
      setSaving(false);
    }
  };

  const handlePasteImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteTitle.trim() || !pasteText.trim()) return;
    setSaving(true);
    setParseError(null);
    try {
      let paragraphs: {
        original: string;
        translation: string;
        tags: string[];
        scholarNote?: string;
      }[] = [];

      if (useAiSplit) {
        const data = await postAiJson<{
          paragraphs?: {
            original: string;
            translation: string;
            tags: string[];
            scholarNote?: string;
          }[];
        }>('/api/ai/import-parse', {
          rawText: pasteText.trim(),
          title: pasteTitle.trim(),
        });
        paragraphs = data.paragraphs || [];
      } else {
        paragraphs = pasteText
          .split(/\n+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 28)
          .map((line) => ({
            original: line,
            translation: '（手动分段导入，可在阅读界面随时调用 AI 精读译注）',
            tags: ['自导精读'],
          }));
      }

      const created = await onAddCustomBook({
        title: pasteTitle.trim(),
        author: pasteAuthor.trim() || '个人辑录',
        era: '文本摘录',
        description: `共 ${paragraphs.length} 段精读内容`,
        format: 'custom',
        chapters: [
          {
            volumeTitle: '正文卷',
            chapterTitle: pasteChapterTitle.trim() || '第一篇',
            eraLabel: '文本导入',
            paragraphs,
          },
        ],
      });

      setImportModalOpen(false);
      setPasteTitle('');
      setPasteAuthor('');
      setPasteChapterTitle('');
      setPasteText('');
      onSelectChapter(created.bookId, created.chapterId);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto w-full py-7 px-5 lg:px-8 space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="text-xs text-slate-400 font-medium">
            个人数字藏书阁 · 精读与批注归档
          </div>
          <h1 className="text-2xl font-bold font-classical text-slate-900 dark:text-slate-100 tracking-tight">
            我的书架
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            在藏 {books.length} 部典籍 · 累计 {annotations.length} 条批注 · 支持导入 EPUB、TXT、Markdown 电子书
          </p>
          {desktopDataDir && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono-num break-all">
              独立数据目录：{desktopDataDir}（升级版本时直接复制此 data 文件夹即可迁移全部书籍与批注）
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onClearCache && (
            <button
              type="button"
              disabled={cleaningCache}
              onClick={async () => {
                setCleaningCache(true);
                try {
                  await onClearCache();
                } finally {
                  setCleaningCache(false);
                }
              }}
              title="清理运行时临时文件与网页缓存，不会删除书籍和批注"
              className="h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {cleaningCache ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>{cleaningCache ? '清理中…' : '清理缓存'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setImportMode('paste');
              setParseError(null);
              setImportModalOpen(true);
            }}
            className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-2 transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>粘贴文本</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setImportMode('file');
              setParseError(null);
              setImportModalOpen(true);
            }}
            className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium flex items-center gap-2 shadow-xs transition-colors"
          >
            <FileUp className="w-4 h-4" />
            <span>导入 EPUB / TXT</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
          {[
            { id: 'all' as const, label: `全部藏书 (${books.length})` },
            { id: 'classic' as const, label: '馆藏典籍' },
            { id: 'custom' as const, label: `我的导入 (${books.filter((b) => b.isCustom).length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-[#EEF4FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索书名、作者或简介…"
            className="w-full h-9 pl-9 pr-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>
      </div>

      {/* Bookshelf Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {filteredBooks.map((book) => {
          const tone = COVER_PALETTES[book.coverTone || (book.isCustom ? 'teal' : 'cobalt')];
          const stat = statsByBook[book.id] || { annotations: 0, stars: 0 };
          const isCurrent = book.id === currentBookId;
          const formatLabel =
            book.format === 'epub'
              ? 'EPUB'
              : book.format === 'txt'
                ? 'TXT'
                : book.format === 'md'
                  ? 'Markdown'
                  : book.isCustom
                    ? '自导文本'
                    : '精校典籍';

          return (
            <div
              key={book.id}
              className={`group rounded-2xl bg-white dark:bg-slate-900 border transition-all flex flex-col overflow-hidden ${
                isCurrent
                  ? 'border-blue-300 dark:border-blue-700 ring-2 ring-blue-500/10'
                  : 'border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md'
              }`}
            >
              {/* Stylized Book Cover Top */}
              <div
                onClick={() => {
                  const firstCh = book.chapters[0];
                  if (firstCh) onSelectChapter(book.id, firstCh.id);
                }}
                className={`relative h-44 p-5 cursor-pointer bg-gradient-to-br ${tone.bg} flex flex-col justify-between overflow-hidden`}
              >
                {book.coverImage && (
                  <img
                    src={book.coverImage}
                    alt={book.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                  />
                )}
                {book.coverImage && (
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-slate-950/15" />
                )}

                {/* Subtle left book spine fold */}
                <div className={`absolute inset-y-0 left-0 w-3 ${tone.spine}`} />

                <div className="relative z-10 flex items-center justify-between pl-2">
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-lg ${
                      book.coverImage
                        ? 'bg-black/35 text-white backdrop-blur-xs'
                        : tone.accent
                    }`}
                  >
                    {formatLabel}
                  </span>
                  {isCurrent && (
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-lg ${
                        book.coverImage
                          ? 'bg-blue-600/85 text-white'
                          : 'text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      正在研读
                    </span>
                  )}
                </div>

                <div className="relative z-10 pl-2 space-y-1">
                  <h3
                    className={`text-xl font-bold font-classical leading-snug line-clamp-2 ${
                      book.coverImage ? 'text-white drop-shadow-xs' : tone.text
                    }`}
                  >
                    {book.title}
                  </h3>
                  <p
                    className={`text-[11px] truncate ${
                      book.coverImage
                        ? 'text-slate-200'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {book.authorLine}
                  </p>
                </div>
              </div>

              {/* Book Details & Actions */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {book.description}
                  </p>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono-num">
                    <span>{book.chapters.length} 章节</span>
                    <span aria-hidden="true">·</span>
                    <span>{stat.annotations} 条批注</span>
                    {stat.stars > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{stat.stars} 星标</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      const firstCh = book.chapters[0];
                      if (firstCh) onSelectChapter(book.id, firstCh.id);
                    }}
                    className="flex-1 h-8 rounded-xl bg-[#EEF4FF] dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-[#1D4ED8] dark:text-blue-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>开始精读</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenMindMapForBook(book.id)}
                    title="在思维导图画板中查看本书书签注解"
                    className="h-8 px-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:border-blue-300 text-slate-600 dark:text-slate-300 hover:text-blue-600 text-xs font-medium flex items-center gap-1 transition-colors"
                  >
                    <GitFork className="w-3.5 h-3.5" />
                    <span>导图</span>
                  </button>

                  {book.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomBook(book.id)}
                      title="移出书架（批注记录会保留，重新导入本书可自动关联）"
                      className="h-8 w-8 rounded-xl border border-slate-200/80 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Quick Add Card */}
        <button
          type="button"
          onClick={() => {
            setImportMode('file');
            setParseError(null);
            setImportModalOpen(true);
          }}
          className="min-h-[280px] rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 bg-white/50 dark:bg-slate-900/40 hover:bg-blue-50/30 dark:hover:bg-blue-950/20 p-6 flex flex-col items-center justify-center gap-3 text-center transition-all group"
        >
          <span className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 group-hover:bg-blue-100 dark:group-hover:bg-blue-950/60 text-slate-500 group-hover:text-blue-600 flex items-center justify-center transition-colors">
            <Plus className="w-6 h-6" />
          </span>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              导入新书上架
            </div>
            <div className="text-xs text-slate-400">
              支持 .epub / .txt / .md / .html
            </div>
          </div>
        </button>
      </div>

      {/* Import Book Modal */}
      {importModalOpen && (
        <div
          onClick={() => setImportModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setImportMode('file');
                      setParseError(null);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      importMode === 'file'
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    本地文件 (EPUB / TXT)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportMode('paste');
                      setParseError(null);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      importMode === 'paste'
                        ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    粘贴文本摘录
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {importMode === 'file' ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".epub,.txt,.md,.markdown,.html,.htm"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileSelected(f);
                      e.target.value = '';
                    }}
                  />

                  <div
                    onDragEnter={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragActive(true);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                      setDragActive(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragActive(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setDragActive(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleFileSelected(f);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer transition-all space-y-2.5 ${
                      dragActive
                        ? 'border-blue-500 bg-blue-50/60 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-700 hover:border-blue-400 bg-slate-50/60 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                      {parsing ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <UploadCloud className="w-6 h-6" />
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {parsing
                        ? parseProgress?.stage || '正在解析图书章节目录…'
                        : '点击或拖拽图书文件到此处'}
                    </div>
                    <p className="text-xs text-slate-400">
                      支持标准 EPUB 电子书、TXT 纯文本（自动识别 UTF-8 / GBK 编码）、Markdown 及 HTML
                    </p>
                  </div>

                  {parseError && (
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300">
                      {parseError}
                    </div>
                  )}

                  {parsedPreview && (
                    <div className="rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold font-classical text-slate-900 dark:text-slate-100">
                            {parsedPreview.title}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {parsedPreview.author} · {parsedPreview.era} · 共识别{' '}
                            {parsedPreview.chapters.length} 节
                            {(() => {
                              const uniqueCount = parsedPreview.assetBlobs
                                ? Object.keys(parsedPreview.assetBlobs).length
                                : 0;
                              const refCount =
                                parsedPreview.totalImageRefs ??
                                parsedPreview.chapters.reduce(
                                  (sum, c) =>
                                    sum +
                                    c.paragraphs.reduce(
                                      (s, p) => s + (p.images ? p.images.length : 0),
                                      0
                                    ),
                                  0
                                );
                              if (uniqueCount > 0) {
                                return refCount > uniqueCount
                                  ? ` · 含 ${uniqueCount} 张独立插图（共引用 ${refCount} 次）`
                                  : ` · 含 ${uniqueCount} 张插图`;
                              }
                              return refCount > 0 ? ` · 含 ${refCount} 张插图` : '';
                            })()}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            revokePreviewAssets(parsedPreview);
                            setParsedPreview(null);
                          }}
                          className="text-xs text-slate-400 hover:text-slate-600"
                        >
                          重选
                        </button>
                      </div>

                      <div className="max-h-28 overflow-y-auto space-y-1 text-xs text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/70 rounded-xl p-2.5">
                        {parsedPreview.chapters.slice(0, 6).map((ch, idx) => (
                          <div key={idx} className="truncate">
                            {idx + 1}. {ch.chapterTitle}（{ch.paragraphs.length} 段）
                          </div>
                        ))}
                        {parsedPreview.chapters.length > 6 && (
                          <div className="text-slate-400">
                            … 其余 {parsedPreview.chapters.length - 6} 节
                          </div>
                        )}
                      </div>

                      {recoverableMatch && (
                        <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/70 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                          {recoverableMatch.matchedBy === 'title'
                            ? `检测到同名书籍的历史记录：${formatRecordCountsSummary(recoverableMatch.counts)}，上架后将自动关联恢复。`
                            : `检测到本书历史记录：${formatRecordCountsSummary(recoverableMatch.counts)}，上架后将自动关联恢复。`}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmFileImport}
                        className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        {saving ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>正在上架到书架…</span>
                          </>
                        ) : (
                          <span>确认上架并开始阅读</span>
                        )}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <form onSubmit={handlePasteImport} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      value={pasteTitle}
                      onChange={(e) => setPasteTitle(e.target.value)}
                      placeholder="书名 *"
                      className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:border-blue-500"
                    />
                    <input
                      type="text"
                      value={pasteChapterTitle}
                      onChange={(e) => setPasteChapterTitle(e.target.value)}
                      placeholder="篇名（选填）"
                      className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:border-blue-500"
                    />
                    <input
                      type="text"
                      value={pasteAuthor}
                      onChange={(e) => setPasteAuthor(e.target.value)}
                      placeholder="作者（选填）"
                      className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <textarea
                    rows={6}
                    required
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="在此粘贴文章或经典原文…"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm font-classical leading-relaxed focus:outline-none focus:border-blue-500"
                  />

                  <label className="flex items-center justify-between p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        启用 AI 智能分段并生成白话译注
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={useAiSplit}
                      onChange={(e) => setUseAiSplit(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600"
                    />
                  </label>

                  {parseError && (
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 p-3 text-xs text-rose-700">
                      {parseError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{useAiSplit ? 'AI 智能分段译注中…' : '正在保存…'}</span>
                      </>
                    ) : (
                      <span>上架并进入精读</span>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
