import { isTauriRuntime } from './apiClient';
import { readDesktopJsonOptional, writeDesktopJson } from './tauriStorage';

export interface ScrollAnchor {
  top: number;
  paragraphId?: string;
  offsetPx?: number;
}

export interface ReadingStateSnapshot {
  lastBookId: string;
  lastChapterId: string;
  mindMapBookId: string;
  lastChapterByBook: Record<string, string>;
  scrollAnchors: Record<string, ScrollAnchor>;
  updatedAt: number;
}

export const DEFAULT_BOOK_ID = 'zizhi-tongjian';
export const DEFAULT_CHAPTER_ID = 'zhou-weili-23';

const READING_STATE_KEY = 'suxin_reading_state_v1';
const SCROLL_STORAGE_KEY = 'suxin_scroll_v1';
export const DESKTOP_READING_STATE_FILE = 'reading_state.json';
const MAX_SCROLL_ENTRIES = 120;

const scrollMemory = new Map<string, ScrollAnchor>();
const sessionTouchedScrollKeys = new Set<string>();
let scrollMemoryHydrated = false;
let scrollPersistTimer: number | null = null;
let desktopPersistTimer: number | null = null;
let desktopReadingReady = false;
let desktopHydrationInFlight = false;
let positionTouchedInSession = false;

let currentState: {
  lastBookId: string;
  lastChapterId: string;
  mindMapBookId: string;
  lastChapterByBook: Record<string, string>;
  updatedAt: number;
} | null = null;

function sanitizeAnchor(v: unknown): ScrollAnchor | null {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
    return { top: Math.round(v) };
  }
  if (v && typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    const top =
      typeof obj.top === 'number' && Number.isFinite(obj.top)
        ? Math.max(0, Math.round(obj.top))
        : 0;
    const paragraphId =
      typeof obj.paragraphId === 'string' && obj.paragraphId ? obj.paragraphId : undefined;
    const offsetPx =
      typeof obj.offsetPx === 'number' && Number.isFinite(obj.offsetPx)
        ? Math.round(obj.offsetPx)
        : undefined;
    return { top, paragraphId, offsetPx };
  }
  return null;
}

function sanitizeChapterMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && k && typeof v === 'string' && v) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeScrollAnchors(raw: unknown): Record<string, ScrollAnchor> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, ScrollAnchor> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = sanitizeAnchor(v);
    if (parsed) out[k] = parsed;
  }
  return out;
}

function getOrInitState() {
  if (currentState) return currentState;
  const fallback = {
    lastBookId: DEFAULT_BOOK_ID,
    lastChapterId: DEFAULT_CHAPTER_ID,
    mindMapBookId: DEFAULT_BOOK_ID,
    lastChapterByBook: {} as Record<string, string>,
    updatedAt: 0,
  };
  try {
    const raw = window.localStorage.getItem(READING_STATE_KEY);
    if (!raw) {
      currentState = fallback;
      return currentState;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const lastBookId =
      typeof parsed.lastBookId === 'string' && parsed.lastBookId.trim()
        ? parsed.lastBookId.trim()
        : DEFAULT_BOOK_ID;
    const lastChapterId =
      typeof parsed.lastChapterId === 'string' && parsed.lastChapterId.trim()
        ? parsed.lastChapterId.trim()
        : DEFAULT_CHAPTER_ID;
    const mindMapBookId =
      typeof parsed.mindMapBookId === 'string' && parsed.mindMapBookId.trim()
        ? parsed.mindMapBookId.trim()
        : lastBookId;
    const updatedAt =
      typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
        ? parsed.updatedAt
        : 0;
    currentState = {
      lastBookId,
      lastChapterId,
      mindMapBookId,
      lastChapterByBook: sanitizeChapterMap(parsed.lastChapterByBook),
      updatedAt,
    };
  } catch {
    currentState = fallback;
  }
  return currentState;
}

export function hydrateScrollMemory(): void {
  if (scrollMemoryHydrated) return;
  scrollMemoryHydrated = true;
  try {
    const raw = window.localStorage.getItem(SCROLL_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      const anchor = sanitizeAnchor(v);
      if (anchor) scrollMemory.set(k, anchor);
    }
  } catch {
    // Ignore storage read errors in restricted iframe environments
  }
}

function buildScrollAnchorsObject(): Record<string, ScrollAnchor> {
  const entries = Array.from(scrollMemory.entries());
  const trimmed =
    entries.length > MAX_SCROLL_ENTRIES
      ? entries.slice(entries.length - MAX_SCROLL_ENTRIES)
      : entries;
  const obj: Record<string, ScrollAnchor> = {};
  for (const [k, v] of trimmed) {
    obj[k] = v;
  }
  return obj;
}

function writeLocalStorageSnapshot(anchorsObj: Record<string, ScrollAnchor>): void {
  const state = getOrInitState();
  try {
    window.localStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(anchorsObj));
    window.localStorage.setItem(READING_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota / storage errors
  }
}

export function readLocalReadingState() {
  const state = getOrInitState();
  return {
    lastBookId: state.lastBookId,
    lastChapterId: state.lastChapterId,
    mindMapBookId: state.mindMapBookId,
    lastChapterByBook: { ...state.lastChapterByBook },
    updatedAt: state.updatedAt,
  };
}

export function exportReadingStateSnapshot(): ReadingStateSnapshot {
  hydrateScrollMemory();
  const state = getOrInitState();
  return {
    lastBookId: state.lastBookId,
    lastChapterId: state.lastChapterId,
    mindMapBookId: state.mindMapBookId,
    lastChapterByBook: { ...state.lastChapterByBook },
    scrollAnchors: buildScrollAnchorsObject(),
    updatedAt: state.updatedAt,
  };
}

function scheduleDesktopWrite(): void {
  if (!isTauriRuntime() || !desktopReadingReady) return;
  if (desktopPersistTimer !== null) {
    window.clearTimeout(desktopPersistTimer);
  }
  desktopPersistTimer = window.setTimeout(() => {
    desktopPersistTimer = null;
    void writeDesktopJson(DESKTOP_READING_STATE_FILE, exportReadingStateSnapshot());
  }, 180);
}

export function flushReadingProgressNow(): void {
  if (scrollPersistTimer !== null) {
    window.clearTimeout(scrollPersistTimer);
    scrollPersistTimer = null;
  }
  if (desktopPersistTimer !== null) {
    window.clearTimeout(desktopPersistTimer);
    desktopPersistTimer = null;
  }
  hydrateScrollMemory();
  const anchorsObj = buildScrollAnchorsObject();
  writeLocalStorageSnapshot(anchorsObj);
  if (isTauriRuntime() && desktopReadingReady) {
    const state = getOrInitState();
    void writeDesktopJson(DESKTOP_READING_STATE_FILE, {
      lastBookId: state.lastBookId,
      lastChapterId: state.lastChapterId,
      mindMapBookId: state.mindMapBookId,
      lastChapterByBook: { ...state.lastChapterByBook },
      scrollAnchors: anchorsObj,
      updatedAt: state.updatedAt,
    } satisfies ReadingStateSnapshot);
  }
}

export function updateSavedReadingPosition(patch: {
  bookId?: string;
  chapterId?: string;
  mindMapBookId?: string;
}): void {
  const state = getOrInitState();
  let changed = false;
  if (patch.bookId && patch.bookId !== state.lastBookId) {
    state.lastBookId = patch.bookId;
    changed = true;
  }
  if (patch.chapterId && patch.chapterId !== state.lastChapterId) {
    state.lastChapterId = patch.chapterId;
    changed = true;
  }
  if (patch.bookId && patch.chapterId && state.lastChapterByBook[patch.bookId] !== patch.chapterId) {
    state.lastChapterByBook = {
      ...state.lastChapterByBook,
      [patch.bookId]: patch.chapterId,
    };
    changed = true;
  }
  if (patch.mindMapBookId && patch.mindMapBookId !== state.mindMapBookId) {
    state.mindMapBookId = patch.mindMapBookId;
    changed = true;
  }
  if (!changed) return;

  positionTouchedInSession = true;
  state.updatedAt = Date.now();
  try {
    window.localStorage.setItem(READING_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
  scheduleDesktopWrite();
}

export function getSavedScrollAnchor(key: string): ScrollAnchor | null {
  hydrateScrollMemory();
  return scrollMemory.get(key) ?? null;
}

export function setSavedScrollAnchor(key: string, anchor: ScrollAnchor): void {
  hydrateScrollMemory();
  sessionTouchedScrollKeys.add(key);
  // Refresh insertion order for simple LRU trimming
  scrollMemory.delete(key);
  scrollMemory.set(key, anchor);
  if (scrollPersistTimer !== null) {
    window.clearTimeout(scrollPersistTimer);
  }
  scrollPersistTimer = window.setTimeout(() => {
    scrollPersistTimer = null;
    hydrateScrollMemory();
    writeLocalStorageSnapshot(buildScrollAnchorsObject());
  }, 160);
  scheduleDesktopWrite();
}

export function hasSessionTouchedScroll(key: string): boolean {
  return sessionTouchedScrollKeys.has(key);
}

export async function hydrateReadingProgressFromDesktop(): Promise<{
  positionUpdated: boolean;
  scrollUpdated: boolean;
  state: ReturnType<typeof readLocalReadingState>;
}> {
  hydrateScrollMemory();
  const localState = getOrInitState();

  if (!isTauriRuntime() || desktopHydrationInFlight) {
    return {
      positionUpdated: false,
      scrollUpdated: false,
      state: readLocalReadingState(),
    };
  }

  desktopHydrationInFlight = true;
  try {
    const disk = await readDesktopJsonOptional<Partial<ReadingStateSnapshot>>(
      DESKTOP_READING_STATE_FILE
    );
    let positionUpdated = false;
    let scrollUpdated = false;

    if (disk && typeof disk === 'object') {
      const diskAnchors = sanitizeScrollAnchors(disk.scrollAnchors);
      const diskAnchorKeys = Object.keys(diskAnchors);
      if (diskAnchorKeys.length > 0) {
        // Merge disk anchors underneath any scroll positions the user already moved in this session
        const merged = new Map<string, ScrollAnchor>();
        for (const [k, v] of Object.entries(diskAnchors)) {
          merged.set(k, v);
        }
        for (const [k, v] of scrollMemory.entries()) {
          if (sessionTouchedScrollKeys.has(k) || !merged.has(k)) {
            merged.set(k, v);
          } else if ((disk.updatedAt || 0) < localState.updatedAt) {
            merged.set(k, v);
          }
        }
        scrollMemory.clear();
        for (const [k, v] of merged.entries()) {
          scrollMemory.set(k, v);
        }
        scrollUpdated = true;
      }

      const diskBookId =
        typeof disk.lastBookId === 'string' && disk.lastBookId.trim()
          ? disk.lastBookId.trim()
          : '';
      const diskChapterId =
        typeof disk.lastChapterId === 'string' && disk.lastChapterId.trim()
          ? disk.lastChapterId.trim()
          : '';
      const diskMindMapBookId =
        typeof disk.mindMapBookId === 'string' && disk.mindMapBookId.trim()
          ? disk.mindMapBookId.trim()
          : '';
      const diskUpdatedAt =
        typeof disk.updatedAt === 'number' && Number.isFinite(disk.updatedAt)
          ? disk.updatedAt
          : 0;
      const diskChapterMap = sanitizeChapterMap(disk.lastChapterByBook);

      const mergedChapterMap = { ...diskChapterMap, ...localState.lastChapterByBook };
      localState.lastChapterByBook = mergedChapterMap;

      if (
        !positionTouchedInSession &&
        diskBookId &&
        diskChapterId &&
        (localState.updatedAt === 0 || diskUpdatedAt >= localState.updatedAt)
      ) {
        if (
          localState.lastBookId !== diskBookId ||
          localState.lastChapterId !== diskChapterId ||
          (diskMindMapBookId && localState.mindMapBookId !== diskMindMapBookId)
        ) {
          localState.lastBookId = diskBookId;
          localState.lastChapterId = diskChapterId;
          localState.mindMapBookId = diskMindMapBookId || diskBookId;
          localState.updatedAt = Math.max(localState.updatedAt, diskUpdatedAt);
          positionUpdated = true;
        }
      }

      writeLocalStorageSnapshot(buildScrollAnchorsObject());
    } else {
      // Seed desktop portable file from local state/scroll memory on first run
      const anchorsObj = buildScrollAnchorsObject();
      await writeDesktopJson(DESKTOP_READING_STATE_FILE, {
        lastBookId: localState.lastBookId,
        lastChapterId: localState.lastChapterId,
        mindMapBookId: localState.mindMapBookId,
        lastChapterByBook: { ...localState.lastChapterByBook },
        scrollAnchors: anchorsObj,
        updatedAt: localState.updatedAt,
      } satisfies ReadingStateSnapshot);
    }

    desktopReadingReady = true;
    return {
      positionUpdated,
      scrollUpdated,
      state: readLocalReadingState(),
    };
  } finally {
    desktopHydrationInFlight = false;
  }
}
