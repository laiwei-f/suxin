import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  FilePlus2,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { postAiJson } from '../lib/apiClient';
import { BookData } from '../types/reader';

/* ---------------- 1. Chronicle Thematic View (纪事本末) ---------------- */
export const ChronicleView: React.FC<{
  books: BookData[];
  onJumpToParagraph: (bookId: string, chapterId: string, paragraphId: string) => void;
}> = ({ books, onJumpToParagraph }) => {
  const [selectedBookId, setSelectedBookId] = useState<string>('all');

  const themes = useMemo(() => {
    const items: {
      bookId: string;
      bookTitle: string;
      chapterId: string;
      chapterTitle: string;
      eraLabel: string;
      paragraphId: string;
      themeTitle: string;
      tags: string[];
      originalText: string;
      translation: string;
    }[] = [];

    for (const book of books) {
      if (selectedBookId !== 'all' && book.id !== selectedBookId) continue;
      for (const ch of book.chapters) {
        for (const p of ch.paragraphs) {
          if (p.themeTitle || p.scholarNotes?.length || p.indexLabel.endsWith('.1')) {
            items.push({
              bookId: book.id,
              bookTitle: book.title,
              chapterId: ch.id,
              chapterTitle: ch.chapterTitle,
              eraLabel: ch.eraLabel,
              paragraphId: p.id,
              themeTitle: p.themeTitle || ch.chapterTitle,
              tags: p.topicTags,
              originalText: p.originalText,
              translation: p.translation,
            });
          }
        }
      }
    }
    return items;
  }, [books, selectedBookId]);

  return (
    <div className="max-w-5xl mx-auto w-full py-6 px-4 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-classical text-slate-900 dark:text-slate-100">
            纪事本末 · 专题脉络
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            打破编年体卷帙界限，按核心事件与思想主题串联关键篇章，一键跳转原文批注。
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSelectedBookId('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              selectedBookId === 'all'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            全部典籍
          </button>
          {books.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedBookId(b.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                selectedBookId === b.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {b.title}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {themes.map((item, idx) => (
          <div
            key={`${item.chapterId}-${item.paragraphId}`}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between gap-4 hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-sm transition-all"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  {item.bookTitle} · {item.eraLabel}
                </span>
                <span className="font-mono-num">#{String(idx + 1).padStart(2, '0')}</span>
              </div>
              <h2 className="text-lg font-bold font-classical text-slate-900 dark:text-slate-100">
                {item.themeTitle}
              </h2>
              <p className="text-sm font-classical text-slate-700 dark:text-slate-200 leading-relaxed line-clamp-3">
                {item.originalText}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                {item.translation}
              </p>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-400">
                {item.tags.length > 0 ? item.tags.join(' · ') : item.chapterTitle}
              </span>
              <button
                type="button"
                onClick={() =>
                  onJumpToParagraph(item.bookId, item.chapterId, item.paragraphId)
                }
                className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 hover:bg-blue-100 text-xs font-medium flex items-center gap-1 transition-colors"
              >
                <span>精读原文</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------- 2. Library & AI Book Import View (书库导入) ---------------- */
export const LibraryImportView: React.FC<{
  books: BookData[];
  onAddCustomBook: (input: {
    title: string;
    author: string;
    era: string;
    description: string;
    chapterTitle: string;
    paragraphs: {
      original: string;
      translation: string;
      tags: string[];
      scholarNote?: string;
    }[];
  }) => Promise<{ bookId: string; chapterId: string }>;
  onDeleteCustomBook: (bookId: string) => Promise<void>;
  onSelectChapter: (bookId: string, chapterId: string) => void;
}> = ({ books, onAddCustomBook, onDeleteCustomBook, onSelectChapter }) => {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [era, setEra] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [useAiParse, setUseAiParse] = useState(true);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !rawText.trim()) return;

    setImporting(true);
    setErrorMsg(null);

    try {
      let paragraphs: {
        original: string;
        translation: string;
        tags: string[];
        scholarNote?: string;
      }[] = [];

      if (useAiParse) {
        const data = await postAiJson<{
          paragraphs?: {
            original: string;
            translation: string;
            tags: string[];
            scholarNote?: string;
          }[];
        }>('/api/ai/import-parse', {
          rawText: rawText.trim(),
          title: title.trim(),
        });
        paragraphs = data.paragraphs || [];
      } else {
        paragraphs = rawText
          .split(/\n{2,}|\n/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30)
          .map((line) => ({
            original: line,
            translation: '（手动分段导入，可在右侧研读助手随时解析译文）',
            tags: ['自导精读'],
          }));
      }

      if (paragraphs.length === 0) {
        throw new Error('未识别出有效段落，请检查输入文本。');
      }

      const created = await onAddCustomBook({
        title: title.trim(),
        author: author.trim() || '自选辑录',
        era: era.trim() || '自定书目',
        description: `共导入 ${paragraphs.length} 段精读内容`,
        chapterTitle: chapterTitle.trim() || '第一篇',
        paragraphs,
      });

      setTitle('');
      setAuthor('');
      setEra('');
      setChapterTitle('');
      setRawText('');
      onSelectChapter(created.bookId, created.chapterId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导入失败');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto w-full py-6 px-4 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Import Form */}
      <form
        onSubmit={handleImport}
        className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <FilePlus2 className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              导入新典籍或精读文章
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              粘贴古文、外文或长篇文章，自动生成双栏对照格式并开启批注
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              书名 / 文献名 *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：出师表 / 东坡志林"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              篇名 / 章节名
            </label>
            <input
              type="text"
              value={chapterTitle}
              onChange={(e) => setChapterTitle(e.target.value)}
              placeholder="例如：前出师表"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              作者 / 编者
            </label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="例如：诸葛亮"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              年代 / 分类
            </label>
            <input
              type="text"
              value={era}
              onChange={(e) => setEra(e.target.value)}
              placeholder="例如：三国蜀汉 · 建兴五年"
              className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            正文内容 *
          </label>
          <textarea
            rows={7}
            required
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="在此粘贴需要精读与批注的原文内容…"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm font-classical text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
        </div>

        <label className="flex items-center justify-between p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 cursor-pointer">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                启用 AI 智能分段与白话译注
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                自动切分逻辑段落、补全现代译文并生成导读提要与标签
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={useAiParse}
            onChange={(e) => setUseAiParse(e.target.checked)}
            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
          />
        </label>

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={importing}
          className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          {importing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{useAiParse ? 'AI 正在分段并生成译注…' : '正在保存…'}</span>
            </>
          ) : (
            <span>导入并立即进入精读</span>
          )}
        </button>
      </form>

      {/* Right: Bookshelf List */}
      <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            当前藏书书目
          </h3>
          <span className="text-xs font-mono-num text-slate-400">{books.length} 部</span>
        </div>

        <div className="space-y-2.5">
          {books.map((book) => (
            <div
              key={book.id}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 hover:border-blue-300 dark:hover:border-blue-700 transition-colors space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span className="text-sm font-bold font-classical text-slate-900 dark:text-slate-100">
                      {book.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{book.authorLine}</p>
                </div>

                <div className="flex items-center gap-1">
                  {book.isCustom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomBook(book.id)}
                      title="删除自导书目"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const ch = book.chapters[0];
                      if (ch) onSelectChapter(book.id, ch.id);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 text-xs font-medium hover:bg-blue-100"
                  >
                    阅读
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                {book.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
