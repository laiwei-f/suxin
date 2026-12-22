import React, { useEffect, useState } from 'react';
import {
  ArrowUp,
  BookmarkPlus,
  BookOpenCheck,
  Check,
  Compass,
  Copy,
  Download,
  GitFork,
  History,
  Library,
  Loader2,
  MapPinned,
  Sparkles,
  Square,
  Users,
  X,
} from 'lucide-react';
import { isTauriRuntime } from '../lib/apiClient';
import { AiHistoryEntry, AiMode, BookData, ChapterData } from '../types/reader';
import { MarkdownContent } from './MarkdownContent';

interface AssistantPanelProps {
  book: BookData;
  chapter: ChapterData;
  onClose: () => void;
  aiMode: AiMode;
  onChangeAiMode: (mode: AiMode) => void;
  prompt: string;
  onChangePrompt: (val: string) => void;
  aiLoading: boolean;
  aiAnswer: string | null;
  aiError: string | null;
  onAskAi: (questionText?: string, overrideMode?: AiMode) => void;
  onCancelAi?: () => void;
  onSaveAnswerAsNote: (question: string, answer: string) => void;
  aiHistory: AiHistoryEntry[];
  onRunChapterAnalysis: (focus: 'deep' | 'dilemma' | 'glossary') => void;
  onOpenScholarModal: () => void;
  onOpenEntityModal: () => void;
  onGoToMindMap: () => void;
  onGoToEntities: () => void;
  onGoToBookshelf: () => void;
  onExportChapterMarkdown: () => void;
  onOpenAiConfig?: () => void;
}

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  book,
  chapter,
  onClose,
  aiMode,
  onChangeAiMode,
  prompt,
  onChangePrompt,
  aiLoading,
  aiAnswer,
  aiError,
  onAskAi,
  onCancelAi,
  onSaveAnswerAsNote,
  aiHistory,
  onRunChapterAnalysis,
  onOpenScholarModal,
  onOpenEntityModal,
  onGoToMindMap,
  onGoToEntities,
  onGoToBookshelf,
  onExportChapterMarkdown,
  onOpenAiConfig,
}) => {
  const inDesktop = isTauriRuntime();
  const [showHistory, setShowHistory] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!aiLoading) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [aiLoading]);

  const chapterHistory = aiHistory.filter(
    (item) => item.bookId === book.id || item.chapterId === chapter.id
  );

  const studyTools = [
    {
      id: 'mindmap',
      title: '导图回顾',
      subtitle: '层级查看批注与记忆测验',
      icon: <GitFork className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />,
      bg: 'bg-[#EEF4FF] dark:bg-blue-950/50',
      onClick: onGoToMindMap,
    },
    {
      id: 'bookshelf',
      title: '书架管理',
      subtitle: '导入 EPUB / TXT 图书',
      icon: <Library className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
      bg: 'bg-teal-50 dark:bg-teal-950/50',
      onClick: onGoToBookshelf,
    },
    {
      id: 'deep',
      title: '精读解析',
      subtitle: '主旨脉络与关键词疏通',
      icon: <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
      bg: 'bg-indigo-50 dark:bg-indigo-950/50',
      onClick: () => onRunChapterAnalysis('deep'),
    },
    {
      id: 'dilemma',
      title: '思辨推演',
      subtitle: '代入历史关键抉择情境',
      icon: <Compass className="w-4 h-4 text-violet-600 dark:text-violet-400" />,
      bg: 'bg-violet-50 dark:bg-violet-950/50',
      onClick: () => onRunChapterAnalysis('dilemma'),
    },
    {
      id: 'scholars',
      title: '名家辑注',
      subtitle: '汇集历代注疏与直解',
      icon: <BookOpenCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
      bg: 'bg-amber-50 dark:bg-amber-950/50',
      onClick: onOpenScholarModal,
    },
    {
      id: 'entities',
      title: '人物名物',
      subtitle: '人物、地点与专有名词卡',
      icon: <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      bg: 'bg-emerald-50 dark:bg-emerald-950/50',
      onClick: onOpenEntityModal,
    },
    {
      id: 'entities-hub',
      title: '词条总览',
      subtitle: '多维筛选人物、地点与名词',
      icon: <MapPinned className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
      bg: 'bg-rose-50 dark:bg-rose-950/50',
      onClick: onGoToEntities,
    },
    {
      id: 'export',
      title: '导出笔记',
      subtitle: '生成 Markdown 精读讲义',
      icon: <Download className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      bg: 'bg-slate-100 dark:bg-slate-800',
      onClick: onExportChapterMarkdown,
    },
  ];

  const handleCopy = () => {
    if (!aiAnswer) return;
    navigator.clipboard.writeText(aiAnswer);
    setCopiedAnswer(true);
    setTimeout(() => setCopiedAnswer(false), 1800);
  };

  const handleSaveNote = () => {
    if (!aiAnswer) return;
    onSaveAnswerAsNote(prompt || `${chapter.chapterTitle} AI 研读札记`, aiAnswer);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <aside className="w-76 xl:w-[324px] shrink-0 h-full flex flex-col bg-white/95 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg bg-[#EEF4FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-400 font-classical font-bold text-xs flex items-center justify-center">
            读
          </span>
          <span className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
            研读助手
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="收起助手栏"
          className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F6FA] dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  onChangeAiMode('assistant');
                  setShowHistory(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  aiMode === 'assistant' && !showHistory
                    ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                问AI助手
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeAiMode('council');
                  setShowHistory(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  aiMode === 'council' && !showHistory
                    ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                问智囊团
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                showHistory
                  ? 'bg-[#EEF4FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>历史 ({chapterHistory.length})</span>
            </button>
          </div>

          {showHistory ? (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
              {chapterHistory.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center text-xs text-slate-400">
                  暂无研读问答记录
                </div>
              ) : (
                chapterHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#F7F9FC] dark:bg-slate-800/40 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{item.mode === 'council' ? '智囊团合议' : 'AI 助手'}</span>
                      <span className="font-mono-num">
                        {new Date(item.createdAtMs).toLocaleDateString('zh-CN')}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {item.question}
                    </p>
                    <div className="max-h-28 overflow-hidden relative">
                      <MarkdownContent
                        content={item.answer}
                        className="text-slate-600 dark:text-slate-400"
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <>
              {/* Prompt Box */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/50 p-3 focus-within:bg-white dark:focus-within:bg-slate-900 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/15 transition-all">
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => onChangePrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (prompt.trim() && !aiLoading) onAskAi();
                    }
                  }}
                  placeholder={
                    aiMode === 'council'
                      ? '向司马光、王夫之、张居正智囊团提问…'
                      : `例如：${chapter.suggestedQuestions[0] || '请解析本篇核心主旨'}`
                  }
                  className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none leading-relaxed"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 truncate">
                    基于《{chapter.chapterTitle}》
                  </span>
                  {aiLoading && onCancelAi ? (
                    <button
                      type="button"
                      onClick={onCancelAi}
                      title="停止生成"
                      className="w-8 h-8 rounded-xl bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center transition-colors shrink-0"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={aiLoading || !prompt.trim()}
                      onClick={() => onAskAi()}
                      title="发送提问"
                      className="w-8 h-8 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-200 dark:disabled:bg-slate-700 text-white flex items-center justify-center transition-colors shrink-0"
                    >
                      {aiLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowUp className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Suggested Questions */}
              {chapter.suggestedQuestions.length > 0 && !aiAnswer && !aiLoading && (
                <div className="space-y-1.5">
                  <span className="block text-[11px] text-slate-400">猜你想问</span>
                  <div className="flex flex-col gap-1.5">
                    {chapter.suggestedQuestions.map((q, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          onChangePrompt(q);
                          onAskAi(q);
                        }}
                        className="text-left px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/40 hover:bg-[#EEF4FF] dark:hover:bg-blue-950/30 text-xs text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] transition-colors leading-snug"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {aiError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                  <p>{aiError}</p>
                  {inDesktop && onOpenAiConfig && (
                    <button
                      type="button"
                      onClick={onOpenAiConfig}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-[#1D4ED8] dark:text-blue-400 text-[11px] font-medium hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                    >
                      去配置 AI 接口
                    </button>
                  )}
                </div>
              )}

              {aiLoading && (
                <div className="rounded-2xl bg-[#F8FAFC] dark:bg-slate-800/40 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                      <span>正在生成…（{elapsedSec}s）</span>
                    </span>
                    {onCancelAi && (
                      <button
                        type="button"
                        onClick={onCancelAi}
                        className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors"
                      >
                        停止
                      </button>
                    )}
                  </div>
                  <div className="space-y-2 animate-pulse">
                    <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded-md w-1/3" />
                    <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded-md w-full" />
                    <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded-md w-5/6" />
                  </div>
                  {elapsedSec >= 10 && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-relaxed">
                      响应较慢，可能是当前模型耗时较长或网络/代理卡顿；超过 45 秒会自动超时提示，也可随时点击“停止”。
                    </p>
                  )}
                </div>
              )}

              {aiAnswer && !aiLoading && (
                <div className="rounded-2xl border border-blue-200/70 dark:border-blue-900/50 bg-[#F7FAFF] dark:bg-blue-950/20 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#1D4ED8] dark:text-blue-400">
                      {aiMode === 'council' ? '智囊团合议札记' : 'AI 精读解答'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleCopy}
                        title="复制内容"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
                      >
                        {copiedAnswer ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveNote}
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium text-[#1D4ED8] dark:text-blue-400 hover:bg-blue-50 transition-colors flex items-center gap-1"
                      >
                        {savedNotice ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>已存批注</span>
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="w-3 h-3" />
                            <span>存为批注</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="max-h-96 overflow-y-auto pr-1">
                    <MarkdownContent content={aiAnswer} />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Study Tools Grid */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              研读工具箱
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {studyTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={tool.onClick}
                className="group text-left p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/40 hover:bg-[#F1F6FF] dark:hover:bg-slate-800 transition-all flex items-start gap-2.5"
              >
                <span
                  className={`w-7 h-7 rounded-xl ${tool.bg} flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform`}
                >
                  {tool.icon}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {tool.title}
                  </div>
                  <div className="text-[10.5px] text-slate-400 line-clamp-1 mt-0.5">
                    {tool.subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
