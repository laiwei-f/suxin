import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiConfigModal } from './components/AiConfigModal';
import { AssistantPanel } from './components/AssistantPanel';
import { BookshelfView } from './components/BookshelfView';
import { EntitiesHubView } from './components/EntitiesHubView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MindMapBoard } from './components/MindMapBoard';
import {
  EntitiesModal,
  GlobalSearchModal,
  ScholarsModal,
} from './components/ReaderModals';
import { ReadingCanvas } from './components/ReadingCanvas';
import { ChronicleView } from './components/SecondaryViews';
import { TocSidebar } from './components/TocSidebar';
import { TopNav } from './components/TopNav';
import { useReaderStore } from './hooks/useReaderStore';
import { isDesktopAiConfigured, loadDesktopAiConfig } from './lib/aiConfig';
import {
  resolveAiAnnotationAnchor,
  stripAiQuotePrefix,
} from './lib/annotationAnchor';
import { isTauriRuntime, postAiJson } from './lib/apiClient';
import {
  readLocalReadingState,
  updateSavedReadingPosition,
} from './lib/readingProgress';
import { ActiveTab, AiMode, EntityCategory } from './types/reader';

function ReaderWorkspace() {
  const store = useReaderStore();
  const initialReadingStateRef = useRef(readLocalReadingState());
  const userChangedPositionRef = useRef(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('reader');
  const [currentBookId, setCurrentBookId] = useState<string>(
    initialReadingStateRef.current.lastBookId
  );
  const [currentChapterId, setCurrentChapterId] = useState<string>(
    initialReadingStateRef.current.lastChapterId
  );
  const [focusedParagraphId, setFocusedParagraphId] = useState<string | null>(null);
  const [focusedAnnotationId, setFocusedAnnotationId] = useState<string | null>(null);
  const [focusedEntityTarget, setFocusedEntityTarget] = useState<{
    id: string;
    name: string;
    category: EntityCategory;
  } | null>(null);
  const [mindMapBookId, setMindMapBookId] = useState<string>(
    initialReadingStateRef.current.mindMapBookId
  );

  const [tocOpen, setTocOpen] = useState(true);
  const [tocRevealToken, setTocRevealToken] = useState(0);
  const [assistantOpen, setAssistantOpen] = useState(true);

  const [searchOpen, setSearchOpen] = useState(false);
  const [scholarsModalOpen, setScholarsModalOpen] = useState(false);
  const [entitiesModalOpen, setEntitiesModalOpen] = useState(false);
  const [aiConfigOpen, setAiConfigOpen] = useState(false);
  const [desktopAiConfigured, setDesktopAiConfigured] = useState(false);
  const inDesktop = isTauriRuntime();

  // AI Assistant state
  const [aiMode, setAiMode] = useState<AiMode>('assistant');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnchor, setAiAnchor] = useState<{
    bookId: string;
    chapterId: string;
    paragraphId: string;
    quote: string;
    tag: string;
  } | null>(null);

  useEffect(() => {
    if (!inDesktop) return;
    let active = true;
    loadDesktopAiConfig().then((cfg) => {
      if (active) setDesktopAiConfigured(isDesktopAiConfigured(cfg));
    });
    return () => {
      active = false;
    };
  }, [inDesktop]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Apply desktop portable reading position once hydrated (unless user already navigated)
  useEffect(() => {
    const pos = store.hydratedReadingPosition;
    if (!pos || userChangedPositionRef.current) return;
    setCurrentBookId(pos.lastBookId);
    setCurrentChapterId(pos.lastChapterId);
    setMindMapBookId(pos.mindMapBookId);
  }, [store.hydratedReadingPosition]);

  const savedBookPresent = useMemo(
    () => store.allBooks.some((b) => b.id === currentBookId),
    [store.allBooks, currentBookId]
  );
  const waitingForSavedBook = !store.booksLoaded && !savedBookPresent;

  const currentBook = useMemo(
    () => store.allBooks.find((b) => b.id === currentBookId) || store.allBooks[0],
    [store.allBooks, currentBookId]
  );

  const currentChapter = useMemo(
    () =>
      currentBook?.chapters.find((c) => c.id === currentChapterId) ||
      currentBook?.chapters[0],
    [currentBook, currentChapterId]
  );

  const annotationCountsByChapter = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ann of store.annotations) {
      counts[ann.chapterId] = (counts[ann.chapterId] || 0) + 1;
    }
    return counts;
  }, [store.annotations]);

  const totalEntityCount = useMemo(() => {
    const builtIn = store.allBooks.reduce(
      (sum, b) => sum + Object.keys(b.entities).length,
      0
    );
    return store.entityMarks.length + builtIn;
  }, [store.allBooks, store.entityMarks.length]);

  const handleSelectChapter = useCallback((bookId: string, chapterId: string) => {
    userChangedPositionRef.current = true;
    setCurrentBookId(bookId);
    setCurrentChapterId(chapterId);
    setMindMapBookId(bookId);
    updateSavedReadingPosition({ bookId, chapterId, mindMapBookId: bookId });
    setFocusedParagraphId(null);
    setFocusedAnnotationId(null);
    setFocusedEntityTarget(null);
    setActiveTab('reader');
    setAiAnswer(null);
    setAiError(null);
  }, []);

  const handleJumpToParagraph = useCallback(
    (
      bookId: string,
      chapterId: string,
      paragraphId: string,
      annotationId?: string,
      entityTarget?: { id: string; name: string; category: EntityCategory }
    ) => {
      userChangedPositionRef.current = true;
      setCurrentBookId(bookId);
      setCurrentChapterId(chapterId);
      setMindMapBookId(bookId);
      updateSavedReadingPosition({ bookId, chapterId, mindMapBookId: bookId });
      setFocusedParagraphId(paragraphId);
      setFocusedAnnotationId(annotationId || null);
      setFocusedEntityTarget(entityTarget || null);
      setTocRevealToken((v) => v + 1);
      setActiveTab('reader');
    },
    []
  );

  const handleChangeMindMapBookId = useCallback((bookId: string) => {
    setMindMapBookId(bookId);
    updateSavedReadingPosition({ mindMapBookId: bookId });
  }, []);

  const handleOpenMindMapForBook = useCallback((bookId: string) => {
    setMindMapBookId(bookId);
    updateSavedReadingPosition({ mindMapBookId: bookId });
    setActiveTab('mindmap');
  }, []);

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    if (tab === 'reader') {
      setFocusedParagraphId(null);
      setFocusedAnnotationId(null);
      setFocusedEntityTarget(null);
    }
    setActiveTab(tab);
  }, []);

  const aiAbortRef = useRef<AbortController | null>(null);

  const handleCancelAi = useCallback(() => {
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    setAiLoading(false);
  }, []);

  const handleAskAi = useCallback(
    async (questionOverride?: string, modeOverride?: AiMode) => {
      if (!currentBook || !currentChapter) return;
      const q = (questionOverride ?? aiPrompt).trim();
      if (!q) return;

      if (aiAbortRef.current) {
        aiAbortRef.current.abort();
      }
      const controller = new AbortController();
      aiAbortRef.current = controller;

      const mode = modeOverride ?? aiMode;
      const strippedQ = stripAiQuotePrefix(q);
      setAiAnchor((prev) => {
        if (
          prev &&
          prev.bookId === currentBook.id &&
          prev.chapterId === currentChapter.id &&
          strippedQ.text &&
          (strippedQ.text === prev.quote || q.includes(prev.quote))
        ) {
          return prev;
        }
        const resolved = resolveAiAnnotationAnchor(q, '', currentChapter.paragraphs);
        if (resolved) {
          return {
            bookId: currentBook.id,
            chapterId: currentChapter.id,
            paragraphId: resolved.paragraphId,
            quote: resolved.quote,
            tag: resolved.tag,
          };
        }
        return null;
      });
      setAssistantOpen(true);
      setAiLoading(true);
      setAiError(null);

      try {
        const contextText = currentChapter.paragraphs
          .map((p) => {
            const customTr = store.paragraphTranslations.find(
              (t) =>
                t.bookId === currentBook.id &&
                t.chapterId === currentChapter.id &&
                t.paragraphId === p.id
            )?.content;
            return `[${p.indexLabel}] ${p.originalText}\n译：${customTr || p.translation}`;
          })
          .join('\n\n');

        const data = await postAiJson<{ answer: string }>(
          '/api/ai/ask',
          {
            question: q,
            mode,
            bookTitle: currentBook.title,
            chapterTitle: currentChapter.chapterTitle,
            contextText,
          },
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        setAiAnswer(data.answer);
        await store.saveAiHistory({
          bookId: currentBook.id,
          chapterId: currentChapter.id,
          mode,
          question: q,
          answer: data.answer,
        });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setAiError(err instanceof Error ? err.message : '请求异常，请重试');
      } finally {
        if (aiAbortRef.current === controller) {
          aiAbortRef.current = null;
          setAiLoading(false);
        }
      }
    },
    [aiMode, aiPrompt, currentBook, currentChapter, store]
  );

  const handleAnalyzePassage = useCallback(
    async (
      passageText: string,
      focus: 'deep' | 'dilemma' | 'glossary' | 'define' = 'deep',
      contextParagraph?: string,
      anchor?: { paragraphId: string; quote: string }
    ) => {
      if (!currentBook || !currentChapter) return;
      if (aiAbortRef.current) {
        aiAbortRef.current.abort();
      }
      const controller = new AbortController();
      aiAbortRef.current = controller;

      if (anchor?.paragraphId) {
        setAiAnchor({
          bookId: currentBook.id,
          chapterId: currentChapter.id,
          paragraphId: anchor.paragraphId,
          quote: (anchor.quote || passageText).trim(),
          tag: focus === 'define' ? 'AI释义' : 'AI札记',
        });
      } else {
        setAiAnchor(null);
      }

      setAssistantOpen(true);
      setAiLoading(true);
      setAiError(null);
      const preview = passageText.length > 36 ? `${passageText.slice(0, 36)}…` : passageText;
      setAiPrompt(
        focus === 'dilemma'
          ? `推演《${currentChapter.chapterTitle}》关键历史抉择`
          : focus === 'glossary'
            ? `训诂词义与名物考据：${preview}`
            : focus === 'define'
              ? `词句释义：${preview}`
              : `精读解析：${preview}`
      );

      try {
        const data = await postAiJson<{ result: string }>(
          '/api/ai/analyze',
          {
            passage: passageText,
            contextParagraph: contextParagraph || '',
            bookTitle: currentBook.title,
            chapterTitle: currentChapter.chapterTitle,
            focus,
          },
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        setAiAnswer(data.result);
        const modeLabel =
          focus === 'dilemma'
            ? '思辨推演'
            : focus === 'glossary'
              ? '训诂词典'
              : focus === 'define'
                ? '词句释义'
                : '精读解析';
        await store.saveAiHistory({
          bookId: currentBook.id,
          chapterId: currentChapter.id,
          mode: 'assistant',
          question: `[${modeLabel}] ${passageText.slice(0, 60)}`,
          answer: data.result,
        });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setAiError(err instanceof Error ? err.message : '解析服务异常');
      } finally {
        if (aiAbortRef.current === controller) {
          aiAbortRef.current = null;
          setAiLoading(false);
        }
      }
    },
    [currentBook, currentChapter, store]
  );

  const handleRunChapterAnalysis = useCallback(
    (focus: 'deep' | 'dilemma' | 'glossary') => {
      if (!currentChapter) return;
      const fullPassage = currentChapter.paragraphs
        .map((p) => `${p.indexLabel} ${p.originalText}`)
        .join('\n');
      handleAnalyzePassage(fullPassage, focus);
    },
    [currentChapter, handleAnalyzePassage]
  );

  const handleSaveAnswerAsNote = useCallback(
    async (question: string, answer: string) => {
      if (!currentBook || !currentChapter) return;
      const matchedAnchor =
        aiAnchor &&
        aiAnchor.bookId === currentBook.id &&
        aiAnchor.chapterId === currentChapter.id &&
        currentChapter.paragraphs.some((p) => p.id === aiAnchor.paragraphId)
          ? aiAnchor
          : null;
      const inferredAnchor = matchedAnchor
        ? null
        : resolveAiAnnotationAnchor(question, answer, currentChapter.paragraphs);
      const effectiveAnchor = matchedAnchor || inferredAnchor;

      const fallbackPara = currentChapter.paragraphs[0];
      const targetParaId = effectiveAnchor?.paragraphId || fallbackPara?.id;
      if (!targetParaId) return;

      const createdId = await store.addAnnotation({
        bookId: currentBook.id,
        chapterId: currentChapter.id,
        paragraphId: targetParaId,
        quote: (effectiveAnchor?.quote || question).slice(0, 1000),
        note: answer.slice(0, 3900),
        color: 'blue',
        tags: [effectiveAnchor?.tag || 'AI札记'],
      });

      if (createdId) {
        setFocusedParagraphId(targetParaId);
        setFocusedAnnotationId(createdId);
      }
    },
    [aiAnchor, currentBook, currentChapter, store]
  );

  const handleExportChapterMarkdown = useCallback(() => {
    if (!currentBook || !currentChapter) return;
    const chAnns = store.annotations.filter(
      (a) => a.bookId === currentBook.id && a.chapterId === currentChapter.id
    );
    const lines = [
      `# ${currentBook.title} · ${currentChapter.chapterTitle}`,
      `> ${currentBook.authorLine} · 〔${currentChapter.eraLabel}〕`,
      '',
    ];

    for (const p of currentChapter.paragraphs) {
      const customTr = store.paragraphTranslations.find(
        (t) =>
          t.bookId === currentBook.id &&
          t.chapterId === currentChapter.id &&
          t.paragraphId === p.id
      )?.content;
      lines.push(`### ${p.indexLabel}`);
      lines.push(`**原文**：${p.originalText}`);
      if (customTr || p.translation) {
        lines.push(`**译文**${customTr ? '（自译）' : ''}：${customTr || p.translation}`);
      }
      const pAnns = chAnns.filter((a) => a.paragraphId === p.id);
      if (pAnns.length > 0) {
        lines.push('\n**个人批注**：');
        for (const a of pAnns) {
          lines.push(`- 「${a.quote}」：${a.note || '（重点划线）'}`);
        }
      }
      lines.push('');
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${currentBook.title}_${currentChapter.chapterTitle}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }, [currentBook, currentChapter, store.annotations, store.paragraphTranslations]);

  const handleToggleBookmarkStar = useCallback(
    (bookId: string, chapterId: string, paragraphId: string) => {
      store.upsertBookmark(bookId, chapterId, paragraphId, (prev) => ({
        isStarred: !prev?.isStarred,
        customTags: prev?.customTags || [],
      }));
    },
    [store]
  );

  const handleAddCustomTag = useCallback(
    (bookId: string, chapterId: string, paragraphId: string, tag: string) => {
      store.upsertBookmark(bookId, chapterId, paragraphId, (prev) => {
        const existingTags = prev?.customTags || [];
        if (existingTags.includes(tag) || existingTags.length >= 8) {
          return { isStarred: Boolean(prev?.isStarred), customTags: existingTags };
        }
        return {
          isStarred: Boolean(prev?.isStarred),
          customTags: [...existingTags, tag],
        };
      });
    },
    [store]
  );

  const handleRemoveCustomTag = useCallback(
    (bookId: string, chapterId: string, paragraphId: string, tag: string) => {
      store.upsertBookmark(bookId, chapterId, paragraphId, (prev) => ({
        isStarred: Boolean(prev?.isStarred),
        customTags: (prev?.customTags || []).filter((t) => t !== tag),
      }));
    },
    [store]
  );

  const workspaceBg =
    store.prefs.paperTheme === 'paper'
      ? 'theme-paper'
      : 'bg-[#F7F8FA] dark:bg-slate-950';

  return (
    <div className={`h-screen flex flex-col overflow-hidden ${workspaceBg}`}>
      <TopNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenSearch={() => setSearchOpen(true)}
        prefs={store.prefs}
        onUpdatePrefs={store.updatePreferences}
        user={store.user}
        authLoading={store.authLoading}
        onLogin={store.handleLogin}
        onLogout={store.handleLogout}
        entityCount={totalEntityCount}
        cacheSizeBytes={store.cacheSizeBytes}
        onRefreshCacheSize={store.refreshCacheSize}
        onClearCache={store.clearReaderCache}
        onOpenAiConfig={inDesktop ? () => setAiConfigOpen(true) : undefined}
        aiConfigured={desktopAiConfigured}
      />

      {store.syncNotice && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium shadow-lg">
          {store.syncNotice}
        </div>
      )}

      {/* Main Content Area */}
      {activeTab === 'reader' && waitingForSavedBook ? (
        <main className="flex-1 min-h-0 flex items-center justify-center text-sm text-slate-400">
          正在恢复上次阅读的书目与进度…
        </main>
      ) : activeTab === 'reader' && currentBook && currentChapter ? (
        <main className="flex-1 min-h-0 p-2.5 lg:p-3.5 pb-16 md:pb-3.5 flex gap-3 overflow-hidden">
          {tocOpen && (
            <div className="hidden lg:block h-full">
              <TocSidebar
                books={store.allBooks}
                currentBookId={currentBook.id}
                currentChapterId={currentChapter.id}
                onSelectChapter={handleSelectChapter}
                onOpenBookshelf={() => setActiveTab('bookshelf')}
                annotationCountsByChapter={annotationCountsByChapter}
                revealToken={tocRevealToken}
              />
            </div>
          )}

          <ReadingCanvas
            book={currentBook}
            chapter={currentChapter}
            prefs={store.prefs}
            onUpdatePrefs={store.updatePreferences}
            scrollHydrationVersion={store.readingHydrationVersion}
            annotations={store.annotations}
            bookmarks={store.bookmarks}
            onAddAnnotation={store.addAnnotation}
            onUpdateAnnotation={store.updateAnnotation}
            onDeleteAnnotation={store.deleteAnnotation}
            onToggleBookmarkStar={handleToggleBookmarkStar}
            onAddCustomTag={handleAddCustomTag}
            onRemoveCustomTag={handleRemoveCustomTag}
            entityMarks={store.entityMarks}
            onAddEntityMark={store.addEntityMark}
            onUpdateEntityMark={store.updateEntityMark}
            onDeleteEntityMark={store.deleteEntityMark}
            paragraphTranslations={store.paragraphTranslations}
            onSaveParagraphTranslation={store.upsertParagraphTranslation}
            onDeleteParagraphTranslation={store.deleteParagraphTranslation}
            tocOpen={tocOpen}
            onToggleToc={() => setTocOpen((v) => !v)}
            assistantOpen={assistantOpen}
            onToggleAssistant={() => setAssistantOpen((v) => !v)}
            onAskAiForPassage={handleAnalyzePassage}
            onExportChapterMarkdown={handleExportChapterMarkdown}
            onOpenMindMap={() => handleOpenMindMapForBook(currentBook.id)}
            onSelectChapter={handleSelectChapter}
            onJumpToParagraph={handleJumpToParagraph}
            focusedParagraphId={focusedParagraphId}
            focusedAnnotationId={focusedAnnotationId}
            focusedEntityTarget={focusedEntityTarget}
            onClearFocusedEntity={() => setFocusedEntityTarget(null)}
          />

          {assistantOpen && (
            <div className="hidden md:block h-full">
              <AssistantPanel
                book={currentBook}
                chapter={currentChapter}
                onClose={() => setAssistantOpen(false)}
                aiMode={aiMode}
                onChangeAiMode={setAiMode}
                prompt={aiPrompt}
                onChangePrompt={setAiPrompt}
                aiLoading={aiLoading}
                aiAnswer={aiAnswer}
                aiError={aiError}
                onAskAi={handleAskAi}
                onCancelAi={handleCancelAi}
                onSaveAnswerAsNote={handleSaveAnswerAsNote}
                aiHistory={store.aiHistory}
                onRunChapterAnalysis={handleRunChapterAnalysis}
                onOpenScholarModal={() => setScholarsModalOpen(true)}
                onOpenEntityModal={() => setEntitiesModalOpen(true)}
                onGoToMindMap={() => handleOpenMindMapForBook(currentBook.id)}
                onGoToEntities={() => setActiveTab('entities')}
                onGoToBookshelf={() => setActiveTab('bookshelf')}
                onExportChapterMarkdown={handleExportChapterMarkdown}
                onOpenAiConfig={inDesktop ? () => setAiConfigOpen(true) : undefined}
              />
            </div>
          )}
        </main>
      ) : activeTab === 'mindmap' ? (
        <main className="flex-1 min-h-0 overflow-hidden pb-16 md:pb-0">
          <MindMapBoard
            books={store.allBooks}
            annotations={store.annotations}
            bookmarks={store.bookmarks}
            selectedBookId={mindMapBookId}
            onChangeBookId={handleChangeMindMapBookId}
            onJumpToParagraph={handleJumpToParagraph}
          />
        </main>
      ) : (
        <main className="flex-1 overflow-y-auto pb-20 md:pb-8">
          {activeTab === 'bookshelf' && (
            <BookshelfView
              books={store.allBooks}
              annotations={store.annotations}
              bookmarks={store.bookmarks}
              currentBookId={currentBookId}
              onSelectChapter={handleSelectChapter}
              onOpenMindMapForBook={handleOpenMindMapForBook}
              onAddCustomBook={store.addCustomBook}
              onDeleteCustomBook={store.deleteCustomBook}
              onFindRecoverableBookData={store.findRecoverableBookData}
              desktopDataDir={store.desktopDataDir}
              onClearCache={store.clearReaderCache}
            />
          )}
          {activeTab === 'chronicle' && (
            <ChronicleView
              books={store.allBooks}
              onJumpToParagraph={handleJumpToParagraph}
            />
          )}
          {activeTab === 'entities' && (
            <EntitiesHubView
              books={store.allBooks}
              entityMarks={store.entityMarks}
              onUpdateEntityMark={store.updateEntityMark}
              onDeleteEntityMark={store.deleteEntityMark}
              onJumpToParagraph={(bId, cId, pId, entityTarget) =>
                handleJumpToParagraph(bId, cId, pId, undefined, entityTarget)
              }
              onOpenMindMap={() => setActiveTab('mindmap')}
            />
          )}
        </main>
      )}

      {/* Modals */}
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        books={store.allBooks}
        annotations={store.annotations}
        onJumpToParagraph={handleJumpToParagraph}
      />

      {currentBook && currentChapter && (
        <>
          <ScholarsModal
            open={scholarsModalOpen}
            onClose={() => setScholarsModalOpen(false)}
            book={currentBook}
            chapter={currentChapter}
          />
          <EntitiesModal
            open={entitiesModalOpen}
            onClose={() => setEntitiesModalOpen(false)}
            book={currentBook}
            userEntityMarks={store.entityMarks}
            onJumpToParagraph={(bId, cId, pId, entityTarget) =>
              handleJumpToParagraph(bId, cId, pId, undefined, entityTarget)
            }
            onAskAiAboutEntity={(name, category) =>
              handleAnalyzePassage(
                category === 'place'
                  ? `请结合《${currentBook.title}》考证地点「${name}」的古今地望与历史沿革。`
                  : category === 'term'
                    ? `请结合《${currentBook.title}》考证专有名词「${name}」的释义、渊源与相关设定。`
                    : category === 'period'
                      ? `请结合《${currentBook.title}》考证时段/纪年「${name}」的时间跨度、时代背景与重要事件。`
                      : `请结合《${currentBook.title}》介绍历史人物「${name}」的生平事迹与历史影响。`,
                'glossary'
              )
            }
          />
        </>
      )}

      {inDesktop && (
        <AiConfigModal
          open={aiConfigOpen}
          onClose={() => setAiConfigOpen(false)}
          onSaved={(configured) => {
            setDesktopAiConfigured(configured);
            if (configured) setAiError(null);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ReaderWorkspace />
    </ErrorBoundary>
  );
}
