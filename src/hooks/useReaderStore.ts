import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  loadLocalCustomBooks,
  removeLocalCustomBook,
  saveLocalCustomBook,
} from '../lib/localBookDb';
import { isTauriRuntime } from '../lib/apiClient';
import {
  clearDesktopCache,
  deleteDesktopBook,
  getDesktopCacheSizeBytes,
  getDesktopDataDir,
  loadDesktopBooks,
  readDesktopJsonOptional,
  saveDesktopBook,
  writeDesktopJson,
} from '../lib/tauriStorage';
import { BUILTIN_BOOKS, DEFAULT_STARTER_ANNOTATIONS } from '../data/books';
import {
  AiHistoryEntry,
  AiMode,
  AnnotationItem,
  BookData,
  BookFormat,
  BookmarkItem,
  ChapterData,
  EntityCalendar,
  EntityCategory,
  EntityDomainMode,
  EntityExperienceItem,
  EntityPlaceAffiliationItem,
  EntityPlaceChangeItem,
  EntityRelationItem,
  HighlightColor,
  ReaderPreferences,
  UserEntityMark,
  UserParagraphTranslation,
} from '../types/reader';
import {
  normalizeCalendar,
  normalizeDomainMode,
  normalizeEntityCategory,
  normalizeExperiences,
  normalizePlaceAffiliations,
  normalizePlaceChanges,
  normalizeRelations,
} from '../lib/entityUtils';
import {
  BookFingerprintEntry,
  buildRecordCountsByBookId,
  computeBookFingerprint,
  FingerprintBookInput,
  formatRecordCountsSummary,
  ReimportMatchResult,
  resolveReimportMatch,
  upsertFingerprintEntry,
} from '../lib/bookIdentity';
import {
  DESKTOP_READING_STATE_FILE,
  exportReadingStateSnapshot,
  hydrateReadingProgressFromDesktop,
} from '../lib/readingProgress';

const LS_KEYS = {
  annotations: 'suxin_annotations_v1',
  bookmarks: 'suxin_bookmarks_v1',
  entityMarks: 'suxin_entity_marks_v1',
  translations: 'suxin_translations_v1',
  aiHistory: 'suxin_ai_history_v1',
  prefs: 'suxin_prefs_v1',
  bookFingerprints: 'suxin_book_fingerprints_v1',
};

const DEFAULT_PREFS: ReaderPreferences = {
  fontSize: 'md',
  showTranslation: true,
  showInlineNotes: true,
  paperTheme: 'clean',
  autoCleanCache: true,
};

function toSlugId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
}

function sanitizeSlug(val: string): string {
  return val.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80) || 'item';
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useReaderStore() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [desktopReady, setDesktopReady] = useState(!isTauriRuntime());
  const [desktopDataDir, setDesktopDataDir] = useState<string | null>(null);
  const [cacheSizeBytes, setCacheSizeBytes] = useState<number>(0);
  const [booksLoaded, setBooksLoaded] = useState(false);
  const [readingHydrationVersion, setReadingHydrationVersion] = useState(0);
  const [hydratedReadingPosition, setHydratedReadingPosition] = useState<{
    lastBookId: string;
    lastChapterId: string;
    mindMapBookId: string;
  } | null>(null);

  const [annotations, setAnnotations] = useState<AnnotationItem[]>(() =>
    readLocal<AnnotationItem[]>(LS_KEYS.annotations, DEFAULT_STARTER_ANNOTATIONS)
  );
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    readLocal<BookmarkItem[]>(LS_KEYS.bookmarks, [])
  );
  const [entityMarks, setEntityMarks] = useState<UserEntityMark[]>(() =>
    readLocal<UserEntityMark[]>(LS_KEYS.entityMarks, [])
  );
  const [paragraphTranslations, setParagraphTranslations] = useState<UserParagraphTranslation[]>(() =>
    readLocal<UserParagraphTranslation[]>(LS_KEYS.translations, [])
  );
  const [customBooks, setCustomBooks] = useState<BookData[]>([]);
  const [bookFingerprints, setBookFingerprints] = useState<BookFingerprintEntry[]>(() =>
    readLocal<BookFingerprintEntry[]>(LS_KEYS.bookFingerprints, [])
  );
  const [aiHistory, setAiHistory] = useState<AiHistoryEntry[]>(() =>
    readLocal<AiHistoryEntry[]>(LS_KEYS.aiHistory, [])
  );
  const [prefs, setPrefs] = useState<ReaderPreferences>(() =>
    readLocal<ReaderPreferences>(LS_KEYS.prefs, DEFAULT_PREFS)
  );

  // Hydrate portable desktop reading state (last book, chapter, scroll anchors) immediately on launch
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    hydrateReadingProgressFromDesktop().then((res) => {
      if (cancelled) return;
      if (res.positionUpdated) {
        setHydratedReadingPosition({
          lastBookId: res.state.lastBookId,
          lastChapterId: res.state.lastChapterId,
          mindMapBookId: res.state.mindMapBookId,
        });
      }
      if (res.scrollUpdated || res.positionUpdated) {
        setReadingHydrationVersion((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync dark class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.paperTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(LS_KEYS.prefs, JSON.stringify(prefs));
    } catch {
      // ignore
    }
    if (isTauriRuntime() && desktopReady) {
      void writeDesktopJson('prefs.json', prefs);
    }
  }, [desktopReady, prefs]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LS_KEYS.annotations, JSON.stringify(annotations));
      } catch {
        // ignore
      }
      if (isTauriRuntime() && desktopReady) {
        void writeDesktopJson('annotations.json', annotations);
      }
    }
  }, [annotations, desktopReady, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LS_KEYS.bookmarks, JSON.stringify(bookmarks));
      } catch {
        // ignore
      }
      if (isTauriRuntime() && desktopReady) {
        void writeDesktopJson('bookmarks.json', bookmarks);
      }
    }
  }, [bookmarks, desktopReady, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LS_KEYS.entityMarks, JSON.stringify(entityMarks));
      } catch {
        // ignore
      }
      if (isTauriRuntime() && desktopReady) {
        void writeDesktopJson('entity_marks.json', entityMarks);
      }
    }
  }, [desktopReady, entityMarks, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LS_KEYS.translations, JSON.stringify(paragraphTranslations));
      } catch {
        // ignore
      }
      if (isTauriRuntime() && desktopReady) {
        void writeDesktopJson('paragraph_translations.json', paragraphTranslations);
      }
    }
  }, [desktopReady, paragraphTranslations, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LS_KEYS.aiHistory, JSON.stringify(aiHistory));
      } catch {
        // ignore
      }
      if (isTauriRuntime() && desktopReady) {
        void writeDesktopJson('ai_history.json', aiHistory);
      }
    }
  }, [aiHistory, desktopReady, user]);

  // Persist book fingerprint registry (used to re-link notes when deleting & re-importing books)
  useEffect(() => {
    try {
      localStorage.setItem(LS_KEYS.bookFingerprints, JSON.stringify(bookFingerprints));
    } catch {
      // ignore
    }
    if (isTauriRuntime() && desktopReady) {
      void writeDesktopJson('book_fingerprints.json', bookFingerprints);
    }
  }, [bookFingerprints, desktopReady]);

  // Backfill fingerprints for existing custom books (including legacy random-ID imports)
  useEffect(() => {
    if (customBooks.length === 0) return;
    setBookFingerprints((prev) => {
      let next = prev;
      let changed = false;
      for (const b of customBooks) {
        const { fingerprint, titleKey } = computeBookFingerprint(b);
        const existing = next.find((item) => item.bookId === b.id);
        if (
          !existing ||
          existing.fingerprint !== fingerprint ||
          existing.titleKey !== titleKey ||
          existing.chapterCount !== b.chapters.length
        ) {
          next = upsertFingerprintEntry(next, {
            bookId: b.id,
            fingerprint,
            titleKey,
            title: b.title,
            author: b.authorLine.split('·')[0]?.trim() || '',
            chapterCount: b.chapters.length,
            updatedAt: existing?.updatedAt || Date.now(),
          });
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [customBooks]);

  // Boot connection test + auth subscription
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load Firestore or Local IndexedDB data
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady) return;

    let cancelled = false;

    if (!uid) {
      if (isTauriRuntime()) {
        (async () => {
          try {
            const dir = await getDesktopDataDir();
            if (cancelled) return;
            setDesktopDataDir(dir);

            const [diskAnn, diskBm, diskEnt, diskTr, diskAi, diskPrefs, diskFp] = await Promise.all([
              readDesktopJsonOptional<AnnotationItem[]>('annotations.json'),
              readDesktopJsonOptional<BookmarkItem[]>('bookmarks.json'),
              readDesktopJsonOptional<UserEntityMark[]>('entity_marks.json'),
              readDesktopJsonOptional<UserParagraphTranslation[]>('paragraph_translations.json'),
              readDesktopJsonOptional<AiHistoryEntry[]>('ai_history.json'),
              readDesktopJsonOptional<ReaderPreferences>('prefs.json'),
              readDesktopJsonOptional<BookFingerprintEntry[]>('book_fingerprints.json'),
            ]);

            if (cancelled) return;
            if (Array.isArray(diskAnn)) {
              setAnnotations(diskAnn);
            } else {
              const initAnn = readLocal<AnnotationItem[]>(
                LS_KEYS.annotations,
                DEFAULT_STARTER_ANNOTATIONS
              );
              setAnnotations(initAnn);
              await writeDesktopJson('annotations.json', initAnn);
            }

            if (Array.isArray(diskBm)) {
              setBookmarks(diskBm);
            } else {
              const initBm = readLocal<BookmarkItem[]>(LS_KEYS.bookmarks, []);
              setBookmarks(initBm);
              await writeDesktopJson('bookmarks.json', initBm);
            }

            if (Array.isArray(diskEnt)) {
              setEntityMarks(diskEnt);
            } else {
              const initEnt = readLocal<UserEntityMark[]>(LS_KEYS.entityMarks, []);
              setEntityMarks(initEnt);
              await writeDesktopJson('entity_marks.json', initEnt);
            }

            if (Array.isArray(diskTr)) {
              setParagraphTranslations(diskTr);
            } else {
              const initTr = readLocal<UserParagraphTranslation[]>(LS_KEYS.translations, []);
              setParagraphTranslations(initTr);
              await writeDesktopJson('paragraph_translations.json', initTr);
            }

            if (Array.isArray(diskAi)) {
              setAiHistory(diskAi);
            } else {
              const initAi = readLocal<AiHistoryEntry[]>(LS_KEYS.aiHistory, []);
              setAiHistory(initAi);
              await writeDesktopJson('ai_history.json', initAi);
            }

            if (diskPrefs) {
              setPrefs({ ...DEFAULT_PREFS, ...diskPrefs });
            } else {
              const initPrefs = {
                ...DEFAULT_PREFS,
                ...readLocal<ReaderPreferences>(LS_KEYS.prefs, DEFAULT_PREFS),
              };
              setPrefs(initPrefs);
              await writeDesktopJson('prefs.json', initPrefs);
            }

            if (Array.isArray(diskFp)) {
              setBookFingerprints(diskFp);
            } else {
              const initFp = readLocal<BookFingerprintEntry[]>(LS_KEYS.bookFingerprints, []);
              setBookFingerprints(initFp);
              await writeDesktopJson('book_fingerprints.json', initFp);
            }

            let books = await loadDesktopBooks();
            if (books.length === 0) {
              const legacyBooks = await loadLocalCustomBooks();
              if (legacyBooks.length > 0) {
                for (const lb of legacyBooks) {
                  await saveDesktopBook(lb);
                  await removeLocalCustomBook(lb.id);
                }
                books = await loadDesktopBooks();
              }
            }
            if (cancelled) return;
            setCustomBooks(books);
            const cSize = await getDesktopCacheSizeBytes();
            if (!cancelled) setCacheSizeBytes(cSize);
          } finally {
            if (!cancelled) {
              setBooksLoaded(true);
              setDesktopReady(true);
            }
          }
        })();
        return () => {
          cancelled = true;
        };
      }

      setAnnotations(readLocal<AnnotationItem[]>(LS_KEYS.annotations, DEFAULT_STARTER_ANNOTATIONS));
      setBookmarks(readLocal<BookmarkItem[]>(LS_KEYS.bookmarks, []));
      setEntityMarks(readLocal<UserEntityMark[]>(LS_KEYS.entityMarks, []));
      setParagraphTranslations(readLocal<UserParagraphTranslation[]>(LS_KEYS.translations, []));
      setAiHistory(readLocal<AiHistoryEntry[]>(LS_KEYS.aiHistory, []));
      loadLocalCustomBooks()
        .then((loaded) => {
          if (!cancelled) setCustomBooks(loaded);
        })
        .finally(() => {
          if (!cancelled) setBooksLoaded(true);
        });
      return () => {
        cancelled = true;
      };
    }

    const annQ = query(collection(db, 'annotations'), where('ownerId', '==', uid), limit(150));
    const unsubAnn = onSnapshot(
      annQ,
      (snap) => {
        const items: AnnotationItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            bookId: String(data.bookId || ''),
            chapterId: String(data.chapterId || ''),
            paragraphId: String(data.paragraphId || ''),
            quote: String(data.quote || ''),
            note: String(data.note || ''),
            color: (data.color as HighlightColor) || 'amber',
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            createdAtMs: tsToMs(data.createdAt),
            updatedAtMs: tsToMs(data.updatedAt),
          };
        });
        items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setAnnotations(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'annotations');
      }
    );

    const bmQ = query(collection(db, 'bookmarks'), where('ownerId', '==', uid), limit(150));
    const unsubBm = onSnapshot(
      bmQ,
      (snap) => {
        const items: BookmarkItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            bookId: String(data.bookId || ''),
            chapterId: String(data.chapterId || ''),
            paragraphId: String(data.paragraphId || ''),
            isStarred: Boolean(data.isStarred),
            customTags: Array.isArray(data.customTags) ? data.customTags.map(String) : [],
            createdAtMs: tsToMs(data.createdAt),
            updatedAtMs: tsToMs(data.updatedAt),
          };
        });
        setBookmarks(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'bookmarks');
      }
    );

    const aiQ = query(collection(db, 'aiHistory'), where('ownerId', '==', uid), limit(50));
    const unsubAi = onSnapshot(
      aiQ,
      (snap) => {
        const items: AiHistoryEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            bookId: String(data.bookId || ''),
            chapterId: String(data.chapterId || ''),
            mode: (data.mode as AiMode) || 'assistant',
            question: String(data.question || ''),
            answer: String(data.answer || ''),
            createdAtMs: tsToMs(data.createdAt),
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setAiHistory(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'aiHistory');
      }
    );

    const entQ = query(collection(db, 'entityMarks'), where('ownerId', '==', uid), limit(150));
    const unsubEnt = onSnapshot(
      entQ,
      (snap) => {
        const items: UserEntityMark[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            bookId: String(data.bookId || ''),
            chapterId: String(data.chapterId || ''),
            paragraphId: String(data.paragraphId || ''),
            category: normalizeEntityCategory(data.category),
            domainMode: normalizeDomainMode(data.domainMode),
            name: String(data.name || ''),
            subLabel: String(data.subLabel || ''),
            role: String(data.role || ''),
            bio: String(data.bio || ''),
            calendar: normalizeCalendar(data.calendar),
            calendarDetail: String(data.calendarDetail || ''),
            birthEra: String(data.birthEra || ''),
            birthYear: String(data.birthYear || ''),
            birthMonth: String(data.birthMonth || ''),
            birthDay: String(data.birthDay || ''),
            deathEra: String(data.deathEra || ''),
            deathYear: String(data.deathYear || ''),
            deathMonth: String(data.deathMonth || ''),
            deathDay: String(data.deathDay || ''),
            courtesyName: String(data.courtesyName || ''),
            applyToBook:
              typeof data.applyToBook === 'boolean' ? data.applyToBook : undefined,
            experiences: normalizeExperiences(data.experiences),
            relations: normalizeRelations(data.relations),
            placeChanges: normalizePlaceChanges(data.placeChanges),
            placeAffiliations: normalizePlaceAffiliations(data.placeAffiliations),
            createdAtMs: tsToMs(data.createdAt),
            updatedAtMs: tsToMs(data.updatedAt),
          };
        });
        items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setEntityMarks(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'entityMarks');
      }
    );

    const trQ = query(collection(db, 'paragraphTranslations'), where('ownerId', '==', uid), limit(300));
    const unsubTr = onSnapshot(
      trQ,
      (snap) => {
        const items: UserParagraphTranslation[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            bookId: String(data.bookId || ''),
            chapterId: String(data.chapterId || ''),
            paragraphId: String(data.paragraphId || ''),
            content: String(data.content || ''),
            createdAtMs: tsToMs(data.createdAt),
            updatedAtMs: tsToMs(data.updatedAt),
          };
        });
        setParagraphTranslations(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'paragraphTranslations');
      }
    );

    // Load custom books + chapters once (merge Firestore + full IndexedDB copy so large books never truncate)
    (async () => {
      const parseChNum = (id: string) => {
        const m = id.match(/(\d+)$/);
        return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
      };
      const sortChapters = (chs: ChapterData[]) =>
        [...chs].sort((a, b) => {
          const na = parseChNum(a.id);
          const nb = parseChNum(b.id);
          if (na !== nb) return na - nb;
          return a.id.localeCompare(b.id);
        });

      try {
        const booksQ = query(collection(db, 'customBooks'), where('ownerId', '==', uid), limit(30));
        const booksSnap = await getDocs(booksQ);
        const loaded: BookData[] = [];
        for (const bDoc of booksSnap.docs) {
          const bData = bDoc.data();
          const chQ = query(
            collection(db, 'customBooks', bDoc.id, 'chapters'),
            where('ownerId', '==', uid),
            limit(500)
          );
          const chSnap = await getDocs(chQ);
          const chapters: ChapterData[] = sortChapters(
            chSnap.docs.map((cDoc) => {
              const cData = cDoc.data();
              return {
                id: cDoc.id,
                bookId: bDoc.id,
                volumeId: 'custom-vol-1',
                volumeTitle: String(cData.volumeTitle || '正文卷'),
                sectionTitle: String(bData.title || '自定书目'),
                chapterTitle: String(cData.chapterTitle || '正文'),
                eraLabel: String(cData.eraLabel || '自定义导入'),
                paragraphs: Array.isArray(cData.paragraphs) ? cData.paragraphs : [],
                suggestedQuestions: ['本篇的核心主旨与脉络是什么？', '这段文本有哪些值得深究的细节？'],
                isCustom: true,
              };
            })
          );

          loaded.push({
            id: bDoc.id,
            title: String(bData.title || '未命名'),
            authorLine: `${bData.author || '自选录'} · ${bData.era || '自定书目'}`,
            era: String(bData.era || '现代整理'),
            description: String(bData.description || ''),
            chapters,
            entities: {},
            inlineComments: {},
            isCustom: true,
            format: (String(bData.era || '').includes('EPUB')
              ? 'epub'
              : String(bData.era || '').includes('Markdown')
                ? 'md'
                : String(bData.era || '').includes('TXT')
                  ? 'txt'
                  : 'custom') as BookFormat,
            coverTone: 'teal',
          });
        }
        const localSaved = isTauriRuntime()
          ? await loadDesktopBooks()
          : await loadLocalCustomBooks();
        if (cancelled) return;
        const localById = new Map(localSaved.map((b) => [b.id, b]));
        const seenIds = new Set<string>();

        const merged = loaded.map((b) => {
          seenIds.add(b.id);
          const localMatch = localById.get(b.id);
          if (!localMatch) return b;

          // If local storage holds more chapters (e.g. >200 chapters novel) or richer paragraphs/images, preserve all of them
          const cloudById = new Map(b.chapters.map((c) => [c.id, c]));
          const baseChapters =
            localMatch.chapters.length >= b.chapters.length ? localMatch.chapters : b.chapters;
          const localChById = new Map(localMatch.chapters.map((c) => [c.id, c]));

          return {
            ...b,
            coverImage: localMatch.coverImage || b.coverImage,
            coverAssetId: localMatch.coverAssetId || b.coverAssetId,
            chapters: sortChapters(
              baseChapters.map((ch) => {
                const lCh = localChById.get(ch.id);
                const cCh = cloudById.get(ch.id);
                const sourceCh =
                  lCh && (!cCh || lCh.paragraphs.length >= cCh.paragraphs.length) ? lCh : cCh || ch;
                const localParaById =
                  lCh && lCh !== sourceCh
                    ? new Map(lCh.paragraphs.map((lp) => [lp.id, lp]))
                    : null;
                return {
                  ...sourceCh,
                  paragraphs: sourceCh.paragraphs.map((p) => ({
                    ...p,
                    images: localParaById?.get(p.id)?.images || p.images,
                  })),
                };
              })
            ),
          };
        });

        for (const lb of localSaved) {
          if (!seenIds.has(lb.id)) {
            merged.push(lb);
          }
        }

        if (!cancelled) {
          setCustomBooks(merged);
          setBooksLoaded(true);
        }
      } catch (err) {
        if (cancelled) return;
        const localSaved = isTauriRuntime()
          ? await loadDesktopBooks()
          : await loadLocalCustomBooks();
        if (!cancelled && localSaved.length > 0) setCustomBooks(localSaved);
        if (!cancelled) setBooksLoaded(true);
        if (!cancelled) handleFirestoreError(err, OperationType.LIST, 'customBooks');
      }
    })();

    return () => {
      cancelled = true;
      unsubAnn();
      unsubBm();
      unsubAi();
      unsubEnt();
      unsubTr();
    };
  }, [authReady, user?.uid]);

  const handleLogin = useCallback(async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
      setSyncNotice('已开启云端账号同步');
      setTimeout(() => setSyncNotice(null), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '登录已取消';
      if (isTauriRuntime() && (msg.includes('unauthorized-domain') || msg.includes('operation-not-supported'))) {
        setSyncNotice('桌面客户端当前以本地离线书库运行，数据将直接保存于本机');
      } else {
        setSyncNotice(msg.includes('popup-closed') ? '登录窗口已关闭' : `登录失败：${msg}`);
      }
      setTimeout(() => setSyncNotice(null), 4500);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    await signOutUser();
    setSyncNotice('已退出登录，切换为本地模式');
    setTimeout(() => setSyncNotice(null), 3000);
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<ReaderPreferences>) => {
      const next = { ...prefs, ...patch };
      setPrefs(next);
      if (user?.uid) {
        const path = `users/${user.uid}`;
        try {
          await setDoc(
            doc(db, 'users', user.uid),
            {
              uid: user.uid,
              displayName: (user.displayName || '读者').slice(0, 100),
              fontSize: next.fontSize,
              showTranslation: next.showTranslation,
              showInlineNotes: next.showInlineNotes,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      }
    },
    [prefs, user]
  );

  const addAnnotation = useCallback(
    async (input: {
      bookId: string;
      chapterId: string;
      paragraphId: string;
      quote: string;
      note: string;
      color: HighlightColor;
      tags: string[];
    }) => {
      const id = toSlugId('ann');
      const cleanTags = input.tags
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 8);
      const cleanQuote = input.quote.trim().slice(0, 1000);
      const cleanNote = input.note.trim().slice(0, 4000);

      if (!user?.uid) {
        const now = Date.now();
        const item: AnnotationItem = {
          id,
          ownerId: 'guest',
          bookId: sanitizeSlug(input.bookId),
          chapterId: sanitizeSlug(input.chapterId),
          paragraphId: sanitizeSlug(input.paragraphId),
          quote: cleanQuote,
          note: cleanNote,
          color: input.color,
          tags: cleanTags,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setAnnotations((prev) => [item, ...prev]);
        return id;
      }

      const path = `annotations/${id}`;
      try {
        await setDoc(doc(db, 'annotations', id), {
          ownerId: user.uid,
          bookId: sanitizeSlug(input.bookId),
          chapterId: sanitizeSlug(input.chapterId),
          paragraphId: sanitizeSlug(input.paragraphId),
          quote: cleanQuote,
          note: cleanNote,
          color: input.color,
          tags: cleanTags,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
        return undefined;
      }
    },
    [user]
  );

  const updateAnnotation = useCallback(
    async (
      id: string,
      patch: { quote: string; note: string; color: HighlightColor; tags: string[] }
    ) => {
      const cleanTags = patch.tags
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 8);
      const cleanQuote = patch.quote.trim().slice(0, 1000);
      const cleanNote = patch.note.trim().slice(0, 4000);

      if (!user?.uid) {
        setAnnotations((prev) =>
          prev.map((a) =>
            a.id === id
              ? { ...a, quote: cleanQuote, note: cleanNote, color: patch.color, tags: cleanTags, updatedAtMs: Date.now() }
              : a
          )
        );
        return;
      }

      const path = `annotations/${id}`;
      try {
        await updateDoc(doc(db, 'annotations', id), {
          quote: cleanQuote,
          note: cleanNote,
          color: patch.color,
          tags: cleanTags,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteAnnotation = useCallback(
    async (id: string) => {
      if (!user?.uid) {
        setAnnotations((prev) => prev.filter((a) => a.id !== id));
        return;
      }
      const path = `annotations/${id}`;
      try {
        await deleteDoc(doc(db, 'annotations', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const upsertBookmark = useCallback(
    async (
      bookId: string,
      chapterId: string,
      paragraphId: string,
      updater: (existing?: BookmarkItem) => { isStarred: boolean; customTags: string[] }
    ) => {
      const sBook = sanitizeSlug(bookId);
      const sChap = sanitizeSlug(chapterId);
      const sPara = sanitizeSlug(paragraphId);
      const existing = bookmarks.find(
        (b) => b.bookId === sBook && b.chapterId === sChap && b.paragraphId === sPara
      );
      const nextValues = updater(existing);
      const cleanTags = nextValues.customTags
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 8);

      const docId = existing?.id || `${sBook}__${sChap}__${sPara}`.slice(0, 120);

      if (!user?.uid) {
        const now = Date.now();
        setBookmarks((prev) => {
          const rest = prev.filter((b) => b.id !== docId);
          if (!nextValues.isStarred && cleanTags.length === 0) return rest;
          return [
            {
              id: docId,
              ownerId: 'guest',
              bookId: sBook,
              chapterId: sChap,
              paragraphId: sPara,
              isStarred: nextValues.isStarred,
              customTags: cleanTags,
              createdAtMs: existing?.createdAtMs || now,
              updatedAtMs: now,
            },
            ...rest,
          ];
        });
        return;
      }

      const path = `bookmarks/${docId}`;
      try {
        if (existing) {
          await updateDoc(doc(db, 'bookmarks', docId), {
            isStarred: nextValues.isStarred,
            customTags: cleanTags,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'bookmarks', docId), {
            ownerId: user.uid,
            bookId: sBook,
            chapterId: sChap,
            paragraphId: sPara,
            isStarred: nextValues.isStarred,
            customTags: cleanTags,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [bookmarks, user]
  );

  const addEntityMark = useCallback(
    async (input: {
      bookId: string;
      chapterId: string;
      paragraphId: string;
      category: EntityCategory;
      domainMode?: EntityDomainMode;
      name: string;
      subLabel: string;
      role: string;
      bio: string;
      calendar?: EntityCalendar;
      calendarDetail?: string;
      birthEra?: string;
      birthYear?: string;
      birthMonth?: string;
      birthDay?: string;
      deathEra?: string;
      deathYear?: string;
      deathMonth?: string;
      deathDay?: string;
      courtesyName?: string;
      applyToBook?: boolean;
      experiences?: EntityExperienceItem[];
      relations?: EntityRelationItem[];
      placeChanges?: EntityPlaceChangeItem[];
      placeAffiliations?: EntityPlaceAffiliationItem[];
    }) => {
      const cleanName = input.name.trim().slice(0, 80);
      if (!cleanName) return;
      const cleanDomainMode = normalizeDomainMode(input.domainMode);
      const cleanCalendar = input.category === 'person' ? normalizeCalendar(input.calendar) : '';
      const cleanCalendarDetail = input.category === 'person' ? (input.calendarDetail || '').trim().slice(0, 40) : '';
      const cleanBirthEra = input.category === 'person' ? (input.birthEra || '').trim().slice(0, 40) : '';
      const cleanBirthYear = input.category === 'person' ? (input.birthYear || '').trim().slice(0, 24) : '';
      const cleanBirthMonth = input.category === 'person' ? (input.birthMonth || '').trim().slice(0, 16) : '';
      const cleanBirthDay = input.category === 'person' ? (input.birthDay || '').trim().slice(0, 16) : '';
      const cleanDeathEra = input.category === 'person' ? (input.deathEra || '').trim().slice(0, 40) : '';
      const cleanDeathYear = input.category === 'person' ? (input.deathYear || '').trim().slice(0, 24) : '';
      const cleanDeathMonth = input.category === 'person' ? (input.deathMonth || '').trim().slice(0, 16) : '';
      const cleanDeathDay = input.category === 'person' ? (input.deathDay || '').trim().slice(0, 16) : '';
      const cleanCourtesyName = input.category === 'person' ? (input.courtesyName || '').trim().slice(0, 60) : '';
      const cleanExperiences = input.category === 'person' ? normalizeExperiences(input.experiences) : [];
      const cleanRelations = input.category === 'person' ? normalizeRelations(input.relations) : [];
      const cleanPlaceChanges = input.category === 'place' ? normalizePlaceChanges(input.placeChanges) : [];
      const cleanPlaceAffiliations =
        input.category === 'place' ? normalizePlaceAffiliations(input.placeAffiliations) : [];
      const cleanApplyToBook =
        typeof input.applyToBook === 'boolean' ? input.applyToBook : cleanName.length >= 2;
      const cleanSubLabel = input.subLabel.trim().slice(0, 60);
      const cleanRole = input.role.trim().slice(0, 120);
      const cleanBio = input.bio.trim().slice(0, 3000);
      const id = toSlugId('ent');

      if (!user?.uid) {
        const now = Date.now();
        const item: UserEntityMark = {
          id,
          ownerId: 'guest',
          bookId: sanitizeSlug(input.bookId),
          chapterId: sanitizeSlug(input.chapterId),
          paragraphId: sanitizeSlug(input.paragraphId),
          category: input.category,
          domainMode: cleanDomainMode,
          name: cleanName,
          subLabel: cleanSubLabel,
          role: cleanRole,
          bio: cleanBio,
          calendar: cleanCalendar,
          calendarDetail: cleanCalendarDetail,
          birthEra: cleanBirthEra,
          birthYear: cleanBirthYear,
          birthMonth: cleanBirthMonth,
          birthDay: cleanBirthDay,
          deathEra: cleanDeathEra,
          deathYear: cleanDeathYear,
          deathMonth: cleanDeathMonth,
          deathDay: cleanDeathDay,
          courtesyName: cleanCourtesyName,
          applyToBook: cleanApplyToBook,
          experiences: cleanExperiences,
          relations: cleanRelations,
          placeChanges: cleanPlaceChanges,
          placeAffiliations: cleanPlaceAffiliations,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setEntityMarks((prev) => [item, ...prev]);
        return;
      }

      const path = `entityMarks/${id}`;
      try {
        await setDoc(doc(db, 'entityMarks', id), {
          ownerId: user.uid,
          bookId: sanitizeSlug(input.bookId),
          chapterId: sanitizeSlug(input.chapterId),
          paragraphId: sanitizeSlug(input.paragraphId),
          category: input.category,
          domainMode: cleanDomainMode,
          name: cleanName,
          subLabel: cleanSubLabel,
          role: cleanRole,
          bio: cleanBio,
          calendar: cleanCalendar,
          calendarDetail: cleanCalendarDetail,
          birthEra: cleanBirthEra,
          birthYear: cleanBirthYear,
          birthMonth: cleanBirthMonth,
          birthDay: cleanBirthDay,
          deathEra: cleanDeathEra,
          deathYear: cleanDeathYear,
          deathMonth: cleanDeathMonth,
          deathDay: cleanDeathDay,
          courtesyName: cleanCourtesyName,
          applyToBook: cleanApplyToBook,
          ...(cleanExperiences.length > 0 ? { experiences: cleanExperiences } : {}),
          ...(cleanRelations.length > 0 ? { relations: cleanRelations } : {}),
          ...(cleanPlaceChanges.length > 0 ? { placeChanges: cleanPlaceChanges } : {}),
          ...(cleanPlaceAffiliations.length > 0 ? { placeAffiliations: cleanPlaceAffiliations } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const updateEntityMark = useCallback(
    async (
      id: string,
      patch: {
        category: EntityCategory;
        domainMode?: EntityDomainMode;
        name: string;
        subLabel: string;
        role: string;
        bio: string;
        calendar?: EntityCalendar;
        calendarDetail?: string;
        birthEra?: string;
        birthYear?: string;
        birthMonth?: string;
        birthDay?: string;
        deathEra?: string;
        deathYear?: string;
        deathMonth?: string;
        deathDay?: string;
        courtesyName?: string;
        applyToBook?: boolean;
        experiences?: EntityExperienceItem[];
        relations?: EntityRelationItem[];
        placeChanges?: EntityPlaceChangeItem[];
        placeAffiliations?: EntityPlaceAffiliationItem[];
      }
    ) => {
      const cleanName = patch.name.trim().slice(0, 80);
      if (!cleanName) return;
      const cleanDomainMode = normalizeDomainMode(patch.domainMode);
      const cleanCalendar = patch.category === 'person' ? normalizeCalendar(patch.calendar) : '';
      const cleanCalendarDetail = patch.category === 'person' ? (patch.calendarDetail || '').trim().slice(0, 40) : '';
      const cleanBirthEra = patch.category === 'person' ? (patch.birthEra || '').trim().slice(0, 40) : '';
      const cleanBirthYear = patch.category === 'person' ? (patch.birthYear || '').trim().slice(0, 24) : '';
      const cleanBirthMonth = patch.category === 'person' ? (patch.birthMonth || '').trim().slice(0, 16) : '';
      const cleanBirthDay = patch.category === 'person' ? (patch.birthDay || '').trim().slice(0, 16) : '';
      const cleanDeathEra = patch.category === 'person' ? (patch.deathEra || '').trim().slice(0, 40) : '';
      const cleanDeathYear = patch.category === 'person' ? (patch.deathYear || '').trim().slice(0, 24) : '';
      const cleanDeathMonth = patch.category === 'person' ? (patch.deathMonth || '').trim().slice(0, 16) : '';
      const cleanDeathDay = patch.category === 'person' ? (patch.deathDay || '').trim().slice(0, 16) : '';
      const cleanCourtesyName = patch.category === 'person' ? (patch.courtesyName || '').trim().slice(0, 60) : '';
      const hasExperiences = patch.experiences !== undefined;
      const hasRelations = patch.relations !== undefined;
      const hasPlaceChanges = patch.placeChanges !== undefined;
      const hasPlaceAffiliations = patch.placeAffiliations !== undefined;
      const cleanExperiences =
        patch.category === 'person' ? normalizeExperiences(patch.experiences) : [];
      const cleanRelations =
        patch.category === 'person' ? normalizeRelations(patch.relations) : [];
      const cleanPlaceChanges =
        patch.category === 'place' ? normalizePlaceChanges(patch.placeChanges) : [];
      const cleanPlaceAffiliations =
        patch.category === 'place' ? normalizePlaceAffiliations(patch.placeAffiliations) : [];
      const hasApplyToBook = typeof patch.applyToBook === 'boolean';
      const cleanSubLabel = patch.subLabel.trim().slice(0, 60);
      const cleanRole = patch.role.trim().slice(0, 120);
      const cleanBio = patch.bio.trim().slice(0, 3000);

      if (!user?.uid) {
        setEntityMarks((prev) =>
          prev.map((m) =>
            m.id === id
              ? {
                  ...m,
                  category: patch.category,
                  domainMode: cleanDomainMode,
                  name: cleanName,
                  subLabel: cleanSubLabel,
                  role: cleanRole,
                  bio: cleanBio,
                  calendar: cleanCalendar,
                  calendarDetail: cleanCalendarDetail,
                  birthEra: cleanBirthEra,
                  birthYear: cleanBirthYear,
                  birthMonth: cleanBirthMonth,
                  birthDay: cleanBirthDay,
                  deathEra: cleanDeathEra,
                  deathYear: cleanDeathYear,
                  deathMonth: cleanDeathMonth,
                  deathDay: cleanDeathDay,
                  courtesyName: cleanCourtesyName,
                  ...(hasApplyToBook ? { applyToBook: patch.applyToBook } : {}),
                  ...(hasExperiences || patch.category !== 'person'
                    ? { experiences: cleanExperiences }
                    : {}),
                  ...(hasRelations || patch.category !== 'person'
                    ? { relations: cleanRelations }
                    : {}),
                  ...(hasPlaceChanges || patch.category !== 'place'
                    ? { placeChanges: cleanPlaceChanges }
                    : {}),
                  ...(hasPlaceAffiliations || patch.category !== 'place'
                    ? { placeAffiliations: cleanPlaceAffiliations }
                    : {}),
                  updatedAtMs: Date.now(),
                }
              : m
          )
        );
        return;
      }

      const path = `entityMarks/${id}`;
      try {
        await updateDoc(doc(db, 'entityMarks', id), {
          category: patch.category,
          domainMode: cleanDomainMode,
          name: cleanName,
          subLabel: cleanSubLabel,
          role: cleanRole,
          bio: cleanBio,
          calendar: cleanCalendar,
          calendarDetail: cleanCalendarDetail,
          birthEra: cleanBirthEra,
          birthYear: cleanBirthYear,
          birthMonth: cleanBirthMonth,
          birthDay: cleanBirthDay,
          deathEra: cleanDeathEra,
          deathYear: cleanDeathYear,
          deathMonth: cleanDeathMonth,
          deathDay: cleanDeathDay,
          courtesyName: cleanCourtesyName,
          ...(hasApplyToBook ? { applyToBook: patch.applyToBook } : {}),
          ...(hasExperiences || patch.category !== 'person'
            ? { experiences: cleanExperiences }
            : {}),
          ...(hasRelations || patch.category !== 'person'
            ? { relations: cleanRelations }
            : {}),
          ...(hasPlaceChanges || patch.category !== 'place'
            ? { placeChanges: cleanPlaceChanges }
            : {}),
          ...(hasPlaceAffiliations || patch.category !== 'place'
            ? { placeAffiliations: cleanPlaceAffiliations }
            : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteEntityMark = useCallback(
    async (id: string) => {
      if (!user?.uid) {
        setEntityMarks((prev) => prev.filter((m) => m.id !== id));
        return;
      }
      const path = `entityMarks/${id}`;
      try {
        await deleteDoc(doc(db, 'entityMarks', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const upsertParagraphTranslation = useCallback(
    async (bookId: string, chapterId: string, paragraphId: string, content: string) => {
      const sBook = sanitizeSlug(bookId);
      const sChap = sanitizeSlug(chapterId);
      const sPara = sanitizeSlug(paragraphId);
      const cleanContent = content.trim().slice(0, 4000);
      const existing = paragraphTranslations.find(
        (t) => t.bookId === sBook && t.chapterId === sChap && t.paragraphId === sPara
      );
      const docId = existing?.id || `${sBook}__${sChap}__${sPara}`.slice(0, 120);

      if (!cleanContent) {
        if (!existing) return;
        if (!user?.uid) {
          setParagraphTranslations((prev) => prev.filter((t) => t.id !== docId));
          return;
        }
        try {
          await deleteDoc(doc(db, 'paragraphTranslations', docId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `paragraphTranslations/${docId}`);
        }
        return;
      }

      if (!user?.uid) {
        const now = Date.now();
        setParagraphTranslations((prev) => {
          const rest = prev.filter((t) => t.id !== docId);
          return [
            {
              id: docId,
              ownerId: 'guest',
              bookId: sBook,
              chapterId: sChap,
              paragraphId: sPara,
              content: cleanContent,
              createdAtMs: existing?.createdAtMs || now,
              updatedAtMs: now,
            },
            ...rest,
          ];
        });
        return;
      }

      const path = `paragraphTranslations/${docId}`;
      try {
        if (existing) {
          await updateDoc(doc(db, 'paragraphTranslations', docId), {
            content: cleanContent,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'paragraphTranslations', docId), {
            ownerId: user.uid,
            bookId: sBook,
            chapterId: sChap,
            paragraphId: sPara,
            content: cleanContent,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [paragraphTranslations, user]
  );

  const deleteParagraphTranslation = useCallback(
    async (bookId: string, chapterId: string, paragraphId: string) => {
      const sBook = sanitizeSlug(bookId);
      const sChap = sanitizeSlug(chapterId);
      const sPara = sanitizeSlug(paragraphId);
      const existing = paragraphTranslations.find(
        (t) => t.bookId === sBook && t.chapterId === sChap && t.paragraphId === sPara
      );
      const docId = existing?.id || `${sBook}__${sChap}__${sPara}`.slice(0, 120);
      if (!user?.uid) {
        setParagraphTranslations((prev) => prev.filter((t) => t.id !== docId));
        return;
      }
      try {
        await deleteDoc(doc(db, 'paragraphTranslations', docId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `paragraphTranslations/${docId}`);
      }
    },
    [paragraphTranslations, user]
  );

  const addCustomBook = useCallback(
    async (input: {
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
        isContentsPage?: boolean;
        paragraphs: {
          original: string;
          translation: string;
          tags: string[];
          isHeading?: boolean;
          tocLevel?: 1 | 2 | 3;
          linkTargetIdx?: {
            chapterIndex: number;
            paragraphIndex?: number;
          };
          scholarNote?: string;
          images?: { src: string; alt?: string; assetId?: string }[];
        }[];
      }[];
    }): Promise<{ bookId: string; chapterId: string }> => {
      const countsByBookId = buildRecordCountsByBookId({
        annotations,
        bookmarks,
        entityMarks,
        paragraphTranslations,
        aiHistory,
      });
      const activeBookIds = new Set<string>([
        ...BUILTIN_BOOKS.map((b) => b.id),
        ...customBooks.map((b) => b.id),
      ]);
      const match = resolveReimportMatch(
        { title: input.title, author: input.author, chapters: input.chapters },
        bookFingerprints,
        activeBookIds,
        countsByBookId
      );
      const bookId = match.resolvedBookId;
      const tones: BookData['coverTone'][] = ['teal', 'plum', 'cobalt', 'sage', 'amber'];
      const coverTone = tones[customBooks.length % tones.length];

      const slicedChapters = input.chapters.slice(0, 3000);
      const chapterIds = slicedChapters.map(
        (_, cIdx) => `ch_${String(cIdx + 1).padStart(5, '0')}`
      );

      const formattedChapters: ChapterData[] = slicedChapters.map((ch, cIdx) => {
        const chId = chapterIds[cIdx];
        const formattedParagraphs = ch.paragraphs.slice(0, 1000).map((p, pIdx) => {
          let linkTarget: { chapterId: string; paragraphId?: string } | undefined;
          if (p.linkTargetIdx) {
            const targetChId = chapterIds[p.linkTargetIdx.chapterIndex];
            if (targetChId) {
              const targetParaIdx = p.linkTargetIdx.paragraphIndex;
              linkTarget = {
                chapterId: targetChId,
                paragraphId:
                  targetParaIdx !== undefined && targetParaIdx > 0
                    ? `cp_${p.linkTargetIdx.chapterIndex + 1}_${targetParaIdx + 1}`
                    : undefined,
              };
            }
          }

          return {
            id: `cp_${cIdx + 1}_${pIdx + 1}`,
            indexLabel: `${cIdx + 1}.${pIdx + 1}`,
            originalText: p.original.slice(0, 3000),
            translation: p.translation.slice(0, 3000),
            editionLabel: input.format === 'epub' ? 'EPUB' : input.format === 'txt' ? 'TXT' : '自导本',
            topicTags: p.tags.map((t) => t.slice(0, 24)).slice(0, 4),
            isHeading: p.isHeading || undefined,
            tocLevel: p.tocLevel || undefined,
            linkTarget,
            images: p.images,
            scholarNotes: p.scholarNote
              ? [
                  {
                    id: `csn_${cIdx + 1}_${pIdx + 1}`,
                    source: '导读提示',
                    author: '精读助手',
                    title: 'AI 伴读提要',
                    content: p.scholarNote.slice(0, 1200),
                  },
                ]
              : undefined,
          };
        });

        return {
          id: chId,
          bookId,
          volumeId: `${bookId}-v1`,
          volumeTitle: (ch.volumeTitle || '正文卷').slice(0, 100),
          sectionTitle: input.title.slice(0, 100),
          chapterTitle: (ch.chapterTitle || `第 ${cIdx + 1} 节`).slice(0, 120),
          eraLabel: (ch.eraLabel || input.era || '自导文献').slice(0, 80),
          paragraphs: formattedParagraphs,
          suggestedQuestions: [
            `《${input.title} · ${ch.chapterTitle}》的核心主旨是什么？`,
            '请结合上下文梳理本节的重点脉络与金句。',
          ],
          isCustom: true,
          isContentsPage: ch.isContentsPage || undefined,
        };
      });

      const newBook: BookData = {
        id: bookId,
        title: input.title.slice(0, 120),
        authorLine: `${input.author.slice(0, 80) || '自选辑录'} · ${input.era.slice(0, 40) || '个人书架'}`,
        era: input.era.slice(0, 60) || '自定书目',
        description: input.description.slice(0, 500) || '个人书架导入精读文献。',
        entities: {},
        inlineComments: {},
        isCustom: true,
        format: input.format || 'custom',
        coverTone,
        coverImage: input.coverImage,
        coverAssetId: input.coverAssetId,
        chapters: formattedChapters,
      };

      const firstChapterId = formattedChapters[0]?.id || 'ch_00001';

      // In Tauri desktop, store directly into portable <exe_dir>/data/books/<id>/; otherwise IndexedDB
      if (isTauriRuntime()) {
        await saveDesktopBook(newBook, input.assetBlobs);
      } else {
        await saveLocalCustomBook(newBook, input.assetBlobs);
      }

      // Save fingerprint mapping so future delete/re-import always remembers this bookId
      setBookFingerprints((prev) =>
        upsertFingerprintEntry(prev, {
          bookId,
          fingerprint: match.fingerprint,
          titleKey: match.titleKey,
          title: newBook.title,
          author: input.author.slice(0, 100) || '',
          chapterCount: formattedChapters.length,
          updatedAt: Date.now(),
        })
      );

      const notifyRecoveredIfAny = (extraNotice?: string) => {
        if (match.matchedBy !== 'new' && match.counts.total > 0) {
          const summary = formatRecordCountsSummary(match.counts);
          setSyncNotice(
            extraNotice
              ? `已自动关联《${newBook.title}》历史记录（${summary}）· ${extraNotice}`
              : `已自动关联《${newBook.title}》历史记录：${summary}`
          );
          window.setTimeout(() => setSyncNotice(null), 6000);
        } else if (extraNotice) {
          setSyncNotice(extraNotice);
          window.setTimeout(() => setSyncNotice(null), 5000);
        }
      };

      if (!user?.uid) {
        setCustomBooks((prev) => [newBook, ...prev.filter((b) => b.id !== bookId)]);
        notifyRecoveredIfAny();
        return { bookId, chapterId: firstChapterId };
      }

      const bookPath = `customBooks/${bookId}`;
      try {
        await setDoc(doc(db, 'customBooks', bookId), {
          ownerId: user.uid,
          title: newBook.title,
          author: input.author.slice(0, 100) || '自选录',
          era: newBook.era,
          description: newBook.description,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Sync up to 200 chapters to Firestore in compact batches (staying under 1MB doc limit & write quota)
        const cloudChapters = formattedChapters.slice(0, 200);
        const BATCH_SIZE = 20;
        for (let i = 0; i < cloudChapters.length; i += BATCH_SIZE) {
          const batch = writeBatch(db);
          const slice = cloudChapters.slice(i, i + BATCH_SIZE);
          for (const ch of slice) {
            const rawCloudParas = ch.paragraphs.slice(0, 500).map((p) => {
              const clean: Record<string, unknown> = {
                id: p.id,
                indexLabel: p.indexLabel,
                originalText: p.originalText,
                translation: p.translation,
                editionLabel: p.editionLabel,
                topicTags: p.topicTags,
              };
              if (p.scholarNotes && p.scholarNotes.length > 0) {
                clean.scholarNotes = p.scholarNotes;
              }
              return clean;
            });

            // Guard against 1MB Firestore document limit on unusually dense chapters
            let boundedParas = rawCloudParas;
            while (boundedParas.length > 1 && JSON.stringify(boundedParas).length > 650_000) {
              boundedParas = boundedParas.slice(0, Math.floor(boundedParas.length * 0.75));
            }

            batch.set(doc(db, 'customBooks', bookId, 'chapters', ch.id), {
              ownerId: user.uid,
              bookId,
              volumeTitle: ch.volumeTitle,
              chapterTitle: ch.chapterTitle,
              eraLabel: ch.eraLabel,
              paragraphs: boundedParas,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }

        notifyRecoveredIfAny(
          formattedChapters.length > 200
            ? `已完整导入全书 ${formattedChapters.length} 节至本地书库（云端同步前 200 节）`
            : undefined
        );
        setCustomBooks((prev) => [newBook, ...prev.filter((b) => b.id !== bookId)]);
        return { bookId, chapterId: firstChapterId };
      } catch (err) {
        // Local IndexedDB copy is already safely stored; keep book usable locally even if cloud write fails
        console.warn('Cloud sync partial/failed for custom book:', bookPath, err);
        notifyRecoveredIfAny('全书已完整保存至本地书库，云端同步未全部完成');
        setCustomBooks((prev) => [newBook, ...prev.filter((b) => b.id !== bookId)]);
        return { bookId, chapterId: firstChapterId };
      }
    },
    [
      aiHistory,
      annotations,
      bookFingerprints,
      bookmarks,
      customBooks,
      entityMarks,
      paragraphTranslations,
      user,
    ]
  );

  const findRecoverableBookData = useCallback(
    (input: FingerprintBookInput): ReimportMatchResult | null => {
      const countsByBookId = buildRecordCountsByBookId({
        annotations,
        bookmarks,
        entityMarks,
        paragraphTranslations,
        aiHistory,
      });
      const activeBookIds = new Set<string>([
        ...BUILTIN_BOOKS.map((b) => b.id),
        ...customBooks.map((b) => b.id),
      ]);
      const match = resolveReimportMatch(
        input,
        bookFingerprints,
        activeBookIds,
        countsByBookId
      );
      return match.matchedBy !== 'new' && match.counts.total > 0 ? match : null;
    },
    [aiHistory, annotations, bookFingerprints, bookmarks, customBooks, entityMarks, paragraphTranslations]
  );

  const deleteCustomBook = useCallback(
    async (bookId: string) => {
      const target = customBooks.find((b) => b.id === bookId);
      if (target) {
        const { fingerprint, titleKey } = computeBookFingerprint(target);
        const entry: BookFingerprintEntry = {
          bookId: target.id,
          fingerprint,
          titleKey,
          title: target.title,
          author: target.authorLine.split('·')[0]?.trim() || '',
          chapterCount: target.chapters.length,
          updatedAt: Date.now(),
        };
        setBookFingerprints((prev) => upsertFingerprintEntry(prev, entry));

        const counts = buildRecordCountsByBookId({
          annotations,
          bookmarks,
          entityMarks,
          paragraphTranslations,
          aiHistory,
        })[bookId];
        if (counts && counts.total > 0) {
          setSyncNotice(
            `已移出《${target.title}》（已保留 ${formatRecordCountsSummary(counts)}，重新导入本书即可自动关联）`
          );
          window.setTimeout(() => setSyncNotice(null), 6000);
        }
      }
      setCustomBooks((prev) => prev.filter((b) => b.id !== bookId));
      if (isTauriRuntime()) {
        await deleteDesktopBook(bookId);
      }
      await removeLocalCustomBook(bookId).catch(() => undefined);
      if (!user?.uid || !target) return;
      try {
        const cloudChs = target.chapters.slice(0, 500);
        for (let i = 0; i < cloudChs.length; i += 250) {
          const batch = writeBatch(db);
          for (const ch of cloudChs.slice(i, i + 250)) {
            batch.delete(doc(db, 'customBooks', bookId, 'chapters', ch.id));
          }
          await batch.commit();
        }
        await deleteDoc(doc(db, 'customBooks', bookId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `customBooks/${bookId}`);
      }
    },
    [aiHistory, annotations, bookmarks, customBooks, entityMarks, paragraphTranslations, user]
  );

  const saveAiHistory = useCallback(
    async (entry: {
      bookId: string;
      chapterId: string;
      mode: AiMode;
      question: string;
      answer: string;
    }) => {
      const id = toSlugId('ai');
      const cleanQ = entry.question.trim().slice(0, 1000);
      const cleanA = entry.answer.trim().slice(0, 12000);

      if (!user?.uid) {
        setAiHistory((prev) => [
          {
            id,
            ownerId: 'guest',
            bookId: sanitizeSlug(entry.bookId),
            chapterId: sanitizeSlug(entry.chapterId),
            mode: entry.mode,
            question: cleanQ,
            answer: cleanA,
            createdAtMs: Date.now(),
          },
          ...prev.slice(0, 29),
        ]);
        return;
      }

      const path = `aiHistory/${id}`;
      try {
        await setDoc(doc(db, 'aiHistory', id), {
          ownerId: user.uid,
          bookId: sanitizeSlug(entry.bookId),
          chapterId: sanitizeSlug(entry.chapterId),
          mode: entry.mode,
          question: cleanQ,
          answer: cleanA,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const refreshCacheSize = useCallback(async () => {
    if (isTauriRuntime()) {
      const bytes = await getDesktopCacheSizeBytes();
      setCacheSizeBytes(bytes);
    }
  }, []);

  const clearReaderCache = useCallback(async () => {
    const formatSize = (bytes: number) => {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    };

    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const names = await window.caches.keys();
        await Promise.all(names.map((n) => window.caches.delete(n)));
      }

      if (isTauriRuntime()) {
        // Ensure all portable JSON files in data/ are up to date before clearing WebView2 caches
        await Promise.all([
          writeDesktopJson('prefs.json', prefs),
          writeDesktopJson('book_fingerprints.json', bookFingerprints),
          writeDesktopJson(DESKTOP_READING_STATE_FILE, exportReadingStateSnapshot()),
          !user ? writeDesktopJson('annotations.json', annotations) : Promise.resolve(),
          !user ? writeDesktopJson('bookmarks.json', bookmarks) : Promise.resolve(),
          !user ? writeDesktopJson('entity_marks.json', entityMarks) : Promise.resolve(),
          !user ? writeDesktopJson('paragraph_translations.json', paragraphTranslations) : Promise.resolve(),
          !user ? writeDesktopJson('ai_history.json', aiHistory) : Promise.resolve(),
        ]);

        // Clear redundant WebView2 local copies since canonical data lives in data/
        if (!user) {
          try {
            Object.values(LS_KEYS).forEach((k) => localStorage.removeItem(k));
          } catch {
            // ignore
          }
        }
        try {
          await new Promise<void>((resolve) => {
            const req = indexedDB.deleteDatabase('suxin_reader_bookshelf_db');
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
            req.onblocked = () => resolve();
          });
        } catch {
          // ignore
        }

        const res = await clearDesktopCache();
        if (res) {
          setCacheSizeBytes(res.remainingBytes);
          const msg =
            res.freedBytes > 0
              ? `已清理 ${formatSize(res.freedBytes)} 缓存（书籍与批注完整保留）`
              : res.remainingBytes > 0
                ? '运行中占用的系统缓存将在关闭程序后自动清理（书籍与批注完整保留）'
                : '缓存已是最新清空状态';
          setSyncNotice(msg);
        } else {
          setSyncNotice('已清理临时缓存（书籍与批注完整保留）');
        }
      } else {
        setSyncNotice('已清理网页临时缓存（本地书库与批注完整保留）');
      }
      window.setTimeout(() => setSyncNotice(null), 4000);
    } catch {
      setSyncNotice('缓存清理已完成');
      window.setTimeout(() => setSyncNotice(null), 3000);
    }
  }, [aiHistory, annotations, bookFingerprints, bookmarks, entityMarks, paragraphTranslations, prefs, user]);

  const allBooks: BookData[] = [...BUILTIN_BOOKS, ...customBooks];

  return {
    user,
    authReady,
    authLoading,
    syncNotice,
    desktopDataDir,
    cacheSizeBytes,
    booksLoaded,
    readingHydrationVersion,
    hydratedReadingPosition,
    refreshCacheSize,
    clearReaderCache,
    handleLogin,
    handleLogout,
    allBooks,
    customBooks,
    annotations,
    bookmarks,
    entityMarks,
    paragraphTranslations,
    aiHistory,
    prefs,
    updatePreferences,
    addAnnotation,
    updateAnnotation,
    deleteAnnotation,
    upsertBookmark,
    addEntityMark,
    updateEntityMark,
    deleteEntityMark,
    upsertParagraphTranslation,
    deleteParagraphTranslation,
    addCustomBook,
    deleteCustomBook,
    findRecoverableBookData,
    saveAiHistory,
  };
}
