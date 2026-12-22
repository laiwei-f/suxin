import {
  AiHistoryEntry,
  AnnotationItem,
  BookmarkItem,
  UserEntityMark,
  UserParagraphTranslation,
} from '../types/reader';

export interface BookFingerprintEntry {
  bookId: string;
  fingerprint: string;
  titleKey: string;
  title: string;
  author: string;
  chapterCount: number;
  updatedAt: number;
}

export interface BookRecordCounts {
  annotations: number;
  bookmarks: number;
  entityMarks: number;
  translations: number;
  aiHistory: number;
  total: number;
}

export interface FingerprintChapterInput {
  chapterTitle?: string;
  paragraphs: {
    original?: string;
    originalText?: string;
  }[];
}

export interface FingerprintBookInput {
  title: string;
  author?: string;
  chapters: FingerprintChapterInput[];
}

export interface ReimportMatchResult {
  resolvedBookId: string;
  fingerprint: string;
  titleKey: string;
  matchedBy: 'fingerprint' | 'title' | 'stable-id' | 'new';
  matchedTitle?: string;
  counts: BookRecordCounts;
}

const MAX_FINGERPRINT_ENTRIES = 500;
const EMPTY_COUNTS: BookRecordCounts = {
  annotations: 0,
  bookmarks: 0,
  entityMarks: 0,
  translations: 0,
  aiHistory: 0,
  total: 0,
};

function fnv1a32(str: string, seed = 0x811c9dc5): string {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function normalizeCompactText(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000\u00A0]+/g, '')
    .trim();
}

export function computeTitleKey(title: string): string {
  return normalizeCompactText(title)
    .replace(/^[《「『"']+|[》」』"']+$/g, '')
    .slice(0, 120);
}

/**
 * Computes a stable, cross-device fingerprint and deterministic Firestore-safe bookId.
 * Deliberately excludes `author` and `era` so books loaded from IndexedDB, Tauri disk,
 * Firestore, or freshly parsed files always produce the exact same fingerprint.
 */
export function computeBookFingerprint(input: FingerprintBookInput): {
  fingerprint: string;
  stableBookId: string;
  titleKey: string;
} {
  const titleKey = computeTitleKey(input.title || '');
  const chapterCount = input.chapters.length;
  const samples: string[] = [];

  for (let cIdx = 0; cIdx < Math.min(chapterCount, 5) && samples.length < 6; cIdx++) {
    const ch = input.chapters[cIdx];
    for (const p of ch.paragraphs) {
      const raw = p.originalText ?? p.original ?? '';
      const compact = normalizeCompactText(raw).slice(0, 120);
      if (compact.length >= 4) {
        samples.push(compact);
        if (samples.length >= 6) break;
      }
    }
  }

  // Fallback for ultra-short books where every paragraph is < 4 chars
  if (samples.length === 0) {
    for (const ch of input.chapters.slice(0, 3)) {
      const chTitle = normalizeCompactText(ch.chapterTitle || '').slice(0, 60);
      if (chTitle) samples.push(chTitle);
      for (const p of ch.paragraphs.slice(0, 3)) {
        const raw = normalizeCompactText(p.originalText ?? p.original ?? '').slice(0, 80);
        if (raw) samples.push(raw);
      }
    }
  }

  const payload = `${titleKey}|${chapterCount}|${samples.join('|')}`;
  const h1 = fnv1a32(payload, 0x811c9dc5);
  const h2 = fnv1a32(`suxin::${payload}`, 0x9e3779b9);
  const fingerprint = `${h1}_${h2}`;
  const stableBookId = `book_${fingerprint}`;

  return { fingerprint, stableBookId, titleKey };
}

export function buildRecordCountsByBookId(data: {
  annotations: AnnotationItem[];
  bookmarks: BookmarkItem[];
  entityMarks: UserEntityMark[];
  paragraphTranslations: UserParagraphTranslation[];
  aiHistory: AiHistoryEntry[];
}): Record<string, BookRecordCounts> {
  const map: Record<string, BookRecordCounts> = {};
  const ensure = (bookId: string): BookRecordCounts => {
    if (!map[bookId]) {
      map[bookId] = {
        annotations: 0,
        bookmarks: 0,
        entityMarks: 0,
        translations: 0,
        aiHistory: 0,
        total: 0,
      };
    }
    return map[bookId];
  };

  for (const a of data.annotations) {
    const c = ensure(a.bookId);
    c.annotations++;
    c.total++;
  }
  for (const b of data.bookmarks) {
    if (!b.isStarred && b.customTags.length === 0) continue;
    const c = ensure(b.bookId);
    c.bookmarks++;
    c.total++;
  }
  for (const e of data.entityMarks) {
    const c = ensure(e.bookId);
    c.entityMarks++;
    c.total++;
  }
  for (const t of data.paragraphTranslations) {
    const c = ensure(t.bookId);
    c.translations++;
    c.total++;
  }
  for (const h of data.aiHistory) {
    const c = ensure(h.bookId);
    c.aiHistory++;
    c.total++;
  }

  return map;
}

export function formatRecordCountsSummary(counts: BookRecordCounts): string {
  const parts: string[] = [];
  if (counts.annotations > 0) parts.push(`${counts.annotations} 条批注`);
  if (counts.bookmarks > 0) parts.push(`${counts.bookmarks} 个书签`);
  if (counts.entityMarks > 0) parts.push(`${counts.entityMarks} 个词条`);
  if (counts.translations > 0) parts.push(`${counts.translations} 条自译`);
  if (counts.aiHistory > 0) parts.push(`${counts.aiHistory} 条问答`);
  return parts.join(' · ');
}

function sanitizeBookIdSlug(val: string): string {
  return val.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80) || 'book_item';
}

export function upsertFingerprintEntry(
  registry: BookFingerprintEntry[],
  next: BookFingerprintEntry
): BookFingerprintEntry[] {
  const cleaned = registry.filter((item) => item.bookId !== next.bookId);
  return [next, ...cleaned].slice(0, MAX_FINGERPRINT_ENTRIES);
}

export function resolveReimportMatch(
  input: FingerprintBookInput,
  registry: BookFingerprintEntry[],
  activeBookIds: Set<string>,
  countsByBookId: Record<string, BookRecordCounts>
): ReimportMatchResult {
  const { fingerprint, stableBookId, titleKey } = computeBookFingerprint(input);

  const pickBest = (candidates: BookFingerprintEntry[]): BookFingerprintEntry | undefined => {
    if (candidates.length === 0) return undefined;
    return [...candidates].sort((a, b) => {
      const ca = countsByBookId[a.bookId]?.total || 0;
      const cb = countsByBookId[b.bookId]?.total || 0;
      if (cb !== ca) return cb - ca;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    })[0];
  };

  const hasActiveCopy =
    activeBookIds.has(stableBookId) ||
    registry.some((entry) => entry.fingerprint === fingerprint && activeBookIds.has(entry.bookId));

  // 1. Exact content fingerprint match against a deleted book (handles legacy random IDs too)
  const fpCandidates = registry.filter(
    (entry) =>
      entry.fingerprint === fingerprint &&
      !activeBookIds.has(entry.bookId) &&
      (!hasActiveCopy || (countsByBookId[entry.bookId]?.total || 0) > 0)
  );
  const fpMatch = pickBest(fpCandidates);
  if (fpMatch) {
    return {
      resolvedBookId: sanitizeBookIdSlug(fpMatch.bookId),
      fingerprint,
      titleKey,
      matchedBy: 'fingerprint',
      matchedTitle: fpMatch.title,
      counts: countsByBookId[fpMatch.bookId] || EMPTY_COUNTS,
    };
  }

  // 2. Normalized title match against a deleted book that still has saved reading records
  if (titleKey) {
    const titleCandidates = registry.filter(
      (entry) =>
        entry.titleKey === titleKey &&
        !activeBookIds.has(entry.bookId) &&
        (countsByBookId[entry.bookId]?.total || 0) > 0
    );
    const titleMatch = pickBest(titleCandidates);
    if (titleMatch) {
      return {
        resolvedBookId: sanitizeBookIdSlug(titleMatch.bookId),
        fingerprint,
        titleKey,
        matchedBy: 'title',
        matchedTitle: titleMatch.title,
        counts: countsByBookId[titleMatch.bookId] || EMPTY_COUNTS,
      };
    }
  }

  // 3. Deterministic cross-device bookId match (works even without local fingerprint registry)
  if (!activeBookIds.has(stableBookId)) {
    const counts = countsByBookId[stableBookId] || EMPTY_COUNTS;
    if (counts.total > 0) {
      return {
        resolvedBookId: stableBookId,
        fingerprint,
        titleKey,
        matchedBy: 'stable-id',
        counts,
      };
    }
    return {
      resolvedBookId: stableBookId,
      fingerprint,
      titleKey,
      matchedBy: 'new',
      counts: EMPTY_COUNTS,
    };
  }

  // 4. An active book with the exact same stableBookId is already on the shelf; disambiguate
  let suffix = 2;
  let candidateId = sanitizeBookIdSlug(`${stableBookId}_${suffix}`);
  while (activeBookIds.has(candidateId) && suffix < 100) {
    suffix++;
    candidateId = sanitizeBookIdSlug(`${stableBookId}_${suffix}`);
  }
  return {
    resolvedBookId: candidateId,
    fingerprint,
    titleKey,
    matchedBy: 'new',
    counts: EMPTY_COUNTS,
  };
}
