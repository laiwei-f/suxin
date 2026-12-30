import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Hourglass,
  Columns2,
  Copy,
  Download,
  Edit3,
  GitFork,
  Languages,
  MapPin,
  Maximize2,
  MessageSquarePlus,
  PanelLeft,
  PanelRight,
  Plus,
  Sparkles,
  Star,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  getAiAnnotationKind,
  resolveDisplayAnnotation,
} from '../lib/annotationAnchor';
import { MarkdownContent, stripMarkdownPreview } from './MarkdownContent';
import {
  escapeRegExp,
  formatCalendarLabel,
  formatLifeDate,
  getEntityInlineDisplayText,
  getPersonStatusNote,
  guessBookDomainMode,
  isEntityAppliedToBook,
  normalizeDomainMode,
} from '../lib/entityUtils';
import {
  AnnotationItem,
  BookData,
  BookmarkItem,
  ChapterData,
  EntityCalendar,
  EntityCategory,
  EntityDomainMode,
  EntityExperienceItem,
  EntityInfo,
  EntityPlaceAffiliationItem,
  EntityPlaceChangeItem,
  EntityRelationItem,
  HighlightColor,
  ParagraphData,
  ReaderPreferences,
  ScholarNote,
  TextSegment,
  UserEntityMark,
  UserParagraphTranslation,
} from '../types/reader';
import {
  createEmptyEntityDraft,
  draftFromUserEntityMark,
  EntityComposerDraft,
  EntityComposerModal,
} from './EntityComposerModal';

interface ReadingCanvasProps {
  book: BookData;
  chapter: ChapterData;
  prefs: ReaderPreferences;
  onUpdatePrefs: (patch: Partial<ReaderPreferences>) => void;
  annotations: AnnotationItem[];
  bookmarks: BookmarkItem[];
  onAddAnnotation: (input: {
    bookId: string;
    chapterId: string;
    paragraphId: string;
    quote: string;
    note: string;
    color: HighlightColor;
    tags: string[];
  }) => Promise<string | void | undefined>;
  onUpdateAnnotation: (
    id: string,
    patch: { quote: string; note: string; color: HighlightColor; tags: string[] }
  ) => Promise<void>;
  onDeleteAnnotation: (id: string) => Promise<void>;
  onToggleBookmarkStar: (bookId: string, chapterId: string, paragraphId: string) => void;
  onAddCustomTag: (bookId: string, chapterId: string, paragraphId: string, tag: string) => void;
  onRemoveCustomTag: (bookId: string, chapterId: string, paragraphId: string, tag: string) => void;
  entityMarks: UserEntityMark[];
  onAddEntityMark: (input: {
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
  }) => Promise<void>;
  onUpdateEntityMark: (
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
  ) => Promise<void>;
  onDeleteEntityMark: (id: string) => Promise<void>;
  paragraphTranslations: UserParagraphTranslation[];
  onSaveParagraphTranslation: (
    bookId: string,
    chapterId: string,
    paragraphId: string,
    content: string
  ) => Promise<void>;
  onDeleteParagraphTranslation: (
    bookId: string,
    chapterId: string,
    paragraphId: string
  ) => Promise<void>;
  tocOpen: boolean;
  onToggleToc: () => void;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
  onAskAiForPassage: (
    text: string,
    focus?: 'deep' | 'dilemma' | 'glossary' | 'define',
    contextParagraph?: string,
    anchor?: { paragraphId: string; quote: string }
  ) => void;
  onExportChapterMarkdown: () => void;
  onOpenMindMap: () => void;
  onSelectChapter: (bookId: string, chapterId: string) => void;
  onJumpToParagraph?: (bookId: string, chapterId: string, paragraphId: string) => void;
  focusedParagraphId?: string | null;
  focusedAnnotationId?: string | null;
  focusedEntityTarget?: { id: string; name: string; category: EntityCategory } | null;
  onClearFocusedEntity?: () => void;
}

const COLOR_STYLES: Record<
  HighlightColor,
  {
    label: string;
    mark: string;
    markActive: string;
    card: string;
    dot: string;
    badge: string;
    stroke: string;
    quoteBorder: string;
  }
> = {
  amber: {
    label: '琥珀黄',
    mark: 'bg-amber-200/65 dark:bg-amber-700/45 text-slate-900 dark:text-amber-100 rounded px-0.5',
    markActive: 'ring-2 ring-amber-500/80 bg-amber-200/90 dark:bg-amber-600/60',
    card: 'bg-[#FFFBEB] dark:bg-[#241E11] border-amber-200/90 dark:border-amber-800/70',
    dot: 'bg-amber-400',
    badge: 'text-amber-700 dark:text-amber-300',
    stroke: '#D97706',
    quoteBorder: 'border-amber-300 dark:border-amber-700',
  },
  blue: {
    label: '晴空蓝',
    mark: 'bg-blue-200/60 dark:bg-blue-700/45 text-slate-900 dark:text-blue-100 rounded px-0.5',
    markActive: 'ring-2 ring-blue-500/85 bg-blue-200/90 dark:bg-blue-600/60',
    card: 'bg-[#F4F8FF] dark:bg-[#111B2D] border-blue-200/90 dark:border-blue-800/70',
    dot: 'bg-blue-500',
    badge: 'text-blue-700 dark:text-blue-300',
    stroke: '#2563EB',
    quoteBorder: 'border-blue-300 dark:border-blue-700',
  },
  emerald: {
    label: '青翠绿',
    mark: 'bg-emerald-200/60 dark:bg-emerald-700/45 text-slate-900 dark:text-emerald-100 rounded px-0.5',
    markActive: 'ring-2 ring-emerald-500/80 bg-emerald-200/90 dark:bg-emerald-600/60',
    card: 'bg-[#F0FDF7] dark:bg-[#10231C] border-emerald-200/90 dark:border-emerald-800/70',
    dot: 'bg-emerald-500',
    badge: 'text-emerald-700 dark:text-emerald-300',
    stroke: '#059669',
    quoteBorder: 'border-emerald-300 dark:border-emerald-700',
  },
  rose: {
    label: '珊瑚红',
    mark: 'bg-rose-200/60 dark:bg-rose-700/45 text-slate-900 dark:text-rose-100 rounded px-0.5',
    markActive: 'ring-2 ring-rose-500/80 bg-rose-200/90 dark:bg-rose-600/60',
    card: 'bg-[#FFF3F5] dark:bg-[#271319] border-rose-200/90 dark:border-rose-800/70',
    dot: 'bg-rose-500',
    badge: 'text-rose-700 dark:text-rose-300',
    stroke: '#E11D48',
    quoteBorder: 'border-rose-300 dark:border-rose-700',
  },
};

const AI_ANNOTATION_STYLE = {
  mark: 'bg-violet-200/55 dark:bg-violet-800/40 text-slate-900 dark:text-violet-100 rounded px-0.5 underline decoration-dotted decoration-violet-500/80 underline-offset-[5px]',
  markActive: 'ring-2 ring-violet-500/85 bg-violet-200/90 dark:bg-violet-700/60',
  card: 'bg-[#F7F3FF] dark:bg-[#1D152E] border-violet-300/90 dark:border-violet-700/75 border-dashed',
  dot: 'bg-violet-500',
  badge: 'text-violet-700 dark:text-violet-300',
  stroke: '#7C3AED',
  quoteBorder: 'border-violet-300 dark:border-violet-700',
  focusRing: 'ring-[1.5px] ring-violet-500/80 shadow-lg',
};

function getAnnotationVisualStyle(ann: AnnotationItem) {
  const aiKind = getAiAnnotationKind(ann);
  if (aiKind) {
    return {
      ...AI_ANNOTATION_STYLE,
      isAi: true,
      aiKind,
      title: aiKind === 'define' ? 'AI 释义' : 'AI 札记',
    };
  }
  const base = COLOR_STYLES[ann.color] || COLOR_STYLES.amber;
  return {
    ...base,
    focusRing: 'ring-[1.5px] ring-blue-500/80 shadow-lg',
    isAi: false,
    aiKind: null as null,
    title: '批注笔记',
  };
}

function isMeaningfulTranslation(t?: string): boolean {
  if (!t) return false;
  const s = t.trim();
  if (!s) return false;
  if (s.includes('本地导入原文，可划选句段')) return false;
  if (s.includes('手动分段导入，可在阅读界面')) return false;
  return true;
}

const INBODY_CHAPTER_HEADING_RE =
  /^(?:第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[章回卷节篇话幕集部](?:[\s　:：、.\-—].*)?|卷\s*[零一二三四五六七八九十百千万0-9]+(?:[\s　:：、.\-—].*)?|(?:序章|序言|引言|引子|楔子|间章|幕间|终章|尾声|番外|外传|后记|附录)(?:[\s　:：、.\-—].*)?|(?:Chapter|Part|Book|Volume|Section|Prologue|Epilogue|Interlude|Appendix|Afterword)\b.*|#{1,3}\s+.+)$/i;

const CONTENTS_PAGE_TITLE_RE =
  /^(?:contents|table\s+of\s+contents|目\s*录|总\s*目|篇\s*目)$/i;

const CONTENTS_MAJOR_ENTRY_RE =
  /^(?:第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[部卷篇章]|卷\s*[零一二三四五六七八九十百千万0-9]+|外传|番外|后记|附录|尾声|终章|(?:Part|Book|Volume|Chapter|Appendix|Afterword)\b)/i;

const CONTENTS_MINOR_ENTRY_RE =
  /^(?:第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[话节回幕]|序章|序言|引子|楔子|间章|幕间|Prologue\b|Interlude\b)/i;

const MERGED_LEGACY_TOC_LINE_RE =
  /^(序章|序言|引子|楔子|终章|尾声)\s+(第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[章回卷节篇话].*)$/;

function isContentsChapter(chapter: ChapterData): boolean {
  if (chapter.isContentsPage) return true;
  const nonEmpty = chapter.paragraphs.filter((p) => (p.originalText || '').trim().length > 0);
  if (nonEmpty.length < 3) return false;
  const linkedCount = nonEmpty.filter((p) => Boolean(p.linkTarget?.chapterId)).length;
  if (linkedCount >= 3 && linkedCount / nonEmpty.length >= 0.5) return true;
  const firstText = (nonEmpty[0].originalText || '').trim();
  const hasContentsTitle =
    CONTENTS_PAGE_TITLE_RE.test((chapter.chapterTitle || '').trim()) ||
    CONTENTS_PAGE_TITLE_RE.test(firstText);
  if (!hasContentsTitle) return false;
  const shortNonSentenceCount = nonEmpty.filter((p) => {
    const t = (p.originalText || '').trim();
    return t.length <= 60 && !/[。]/.test(t);
  }).length;
  return shortNonSentenceCount / nonEmpty.length >= 0.75;
}

function normalizeMatchTitle(raw: string): string {
  return raw
    .replace(/[\s\u3000\u00A0]+/g, '')
    .replace(/[「」『』《》“”"'‘’:：·—\-、，,.。]/g, '')
    .toLowerCase();
}

function resolveTocEntryTarget(
  text: string,
  explicitTarget: { chapterId: string; paragraphId?: string } | undefined,
  book: BookData,
  currentChapterId: string
): { chapterId: string; paragraphId?: string } | null {
  if (explicitTarget?.chapterId) {
    const exists = book.chapters.some((c) => c.id === explicitTarget.chapterId);
    if (exists) return explicitTarget;
  }

  const normLabel = normalizeMatchTitle(text);
  if (!normLabel) return null;

  const candidates = book.chapters.filter((c) => c.id !== currentChapterId);

  // 1. Exact normalized chapter title match
  const exact = candidates.find((c) => normalizeMatchTitle(c.chapterTitle) === normLabel);
  if (exact) return { chapterId: exact.id };

  // 2. Partial match (prefer shortest matching title to avoid accidental broad hits)
  let best: { chapter: ChapterData; score: number } | null = null;
  for (const ch of candidates) {
    const normTitle = normalizeMatchTitle(ch.chapterTitle);
    if (!normTitle || normTitle.length < 2) continue;
    if (normTitle.includes(normLabel) || normLabel.includes(normTitle)) {
      const diff = Math.abs(normTitle.length - normLabel.length);
      if (!best || diff < best.score) {
        best = { chapter: ch, score: diff };
      }
    }
  }
  if (best && best.score <= Math.max(8, Math.floor(normLabel.length * 0.6))) {
    return { chapterId: best.chapter.id };
  }

  // 3. Check opening heading paragraphs of each chapter (useful for EPUB omnibus chapters)
  for (const ch of candidates) {
    for (const para of ch.paragraphs.slice(0, 4)) {
      const normPara = normalizeMatchTitle(para.originalText || '');
      if (normPara && (normPara === normLabel || (normLabel.length >= 3 && normPara.startsWith(normLabel) && normPara.length - normLabel.length <= 6))) {
        return { chapterId: ch.id, paragraphId: para.id };
      }
    }
  }

  return null;
}

function isChapterHeadingParagraph(
  p: ParagraphData,
  paraIdx: number,
  chapter: ChapterData,
  inContentsPage = false
): boolean {
  if (inContentsPage || p.linkTarget) return false;
  if (p.isHeading) return true;
  const t = (p.originalText || '').trim();
  if (!t || t.length > 60 || /[。]/.test(t)) return false;
  const baseChapterTitle = (chapter.chapterTitle || '')
    .trim()
    .replace(/\s*[（(]\d+\/\d+[）)]\s*$/, '')
    .trim();
  if (paraIdx <= 4 && baseChapterTitle && t === baseChapterTitle) {
    return true;
  }
  if (paraIdx <= 4 && INBODY_CHAPTER_HEADING_RE.test(t)) {
    return true;
  }
  if (t.length <= 45 && !/[，,；;]/.test(t) && INBODY_CHAPTER_HEADING_RE.test(t)) {
    return true;
  }
  return false;
}

const BARE_CHAPTER_HEADING_RE =
  /^(?:第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[章回卷节篇话幕集部]|卷\s*[零一二三四五六七八九十百千万0-9]+|(?:序章|序言|引言|引子|楔子|间章|幕间|终章|尾声|番外|外传|后记|附录)|(?:Chapter|Part|Book|Volume|Section)\s*\d+)$/i;

type HeadingParaRole = 'none' | 'heading' | 'subheading';

function getHeadingParagraphRole(
  chapter: ChapterData,
  paraIdx: number,
  inContentsPage = false
): HeadingParaRole {
  const p = chapter.paragraphs[paraIdx];
  if (!p || inContentsPage || p.linkTarget) return 'none';
  if (isChapterHeadingParagraph(p, paraIdx, chapter, inContentsPage)) {
    return 'heading';
  }

  const t = (p.originalText || '').trim();
  if (!t || t.length > 48 || /[。！？；;]/.test(t)) return 'none';

  // Find the immediately preceding non-empty text paragraph
  let prevIdx = paraIdx - 1;
  while (prevIdx >= 0) {
    const prevText = (chapter.paragraphs[prevIdx]?.originalText || '').trim();
    if (prevText) break;
    prevIdx--;
  }
  if (prevIdx < 0) return 'none';

  const prevPara = chapter.paragraphs[prevIdx];
  const prevText = (prevPara.originalText || '').trim();
  if (
    !isChapterHeadingParagraph(prevPara, prevIdx, chapter, inContentsPage) ||
    !BARE_CHAPTER_HEADING_RE.test(prevText)
  ) {
    return 'none';
  }

  const baseChapterTitle = (chapter.chapterTitle || '')
    .trim()
    .replace(/\s*[（(]\d+\/\d+[）)]\s*$/, '')
    .trim();
  const normChapter = normalizeMatchTitle(baseChapterTitle);
  const normPrev = normalizeMatchTitle(prevText);
  const normCurr = normalizeMatchTitle(t);

  if (
    normChapter &&
    normCurr &&
    (normPrev + normCurr === normChapter ||
      (paraIdx <= 6 && normChapter.startsWith(normPrev) && normChapter.endsWith(normCurr)))
  ) {
    return 'subheading';
  }

  if (paraIdx <= 5 && t.length <= 28 && !/[，,]/.test(t)) {
    return 'subheading';
  }

  return 'none';
}

function renderHighlightedString(
  text: string,
  highlights: { quote: string; color: HighlightColor; id: string; isAi?: boolean }[],
  focusedAnnId: string | null,
  onClickHighlight: (id: string) => void
): React.ReactNode {
  if (!text || !highlights.length) return text;

  interface SpanInterval {
    start: number;
    end: number;
    id: string;
    color: HighlightColor;
    isAi?: boolean;
  }

  const intervals: SpanInterval[] = [];
  for (const h of highlights) {
    const q = h.quote?.trim();
    if (!q) continue;
    let idx = text.indexOf(q);
    let len = q.length;
    if (idx === -1) {
      const prefix = q.slice(0, Math.min(8, q.length));
      const idxPrefix = prefix.length >= 2 ? text.indexOf(prefix) : -1;
      if (idxPrefix !== -1 && q.replace(/\s+/g, '') === text.slice(idxPrefix, idxPrefix + q.length + 4).replace(/\s+/g, '').slice(0, q.replace(/\s+/g, '').length)) {
        idx = idxPrefix;
        len = Math.min(text.length - idxPrefix, q.length);
      }
    }
    if (idx !== -1 && len > 0) {
      intervals.push({ start: idx, end: idx + len, id: h.id, color: h.color, isAi: h.isAi });
    }
  }

  if (intervals.length === 0) return text;

  const pointsSet = new Set<number>([0, text.length]);
  for (const iv of intervals) {
    pointsSet.add(iv.start);
    pointsSet.add(iv.end);
  }
  const points = Array.from(pointsSet).sort((a, b) => a - b);

  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const s = points[i];
    const e = points[i + 1];
    if (s >= e) continue;
    const chunk = text.slice(s, e);
    const covering = intervals.filter((iv) => iv.start <= s && iv.end >= e);

    if (covering.length === 0) {
      nodes.push(<React.Fragment key={`${s}-${e}`}>{chunk}</React.Fragment>);
      continue;
    }

    const focusedMatch = covering.find((c) => c.id === focusedAnnId);
    const primary = focusedMatch || covering[covering.length - 1];
    const markIdsAttr = covering.map((c) => c.id).join(' ');
    const isFocused = Boolean(focusedMatch);

    nodes.push(
      <mark
        key={`${s}-${e}`}
        data-ann-marks={markIdsAttr}
        onClick={(ev) => {
          ev.stopPropagation();
          if (covering.length > 1 && focusedAnnId) {
            const curIdx = covering.findIndex((c) => c.id === focusedAnnId);
            const next = covering[(curIdx + 1) % covering.length];
            onClickHighlight(next.id);
          } else {
            onClickHighlight(primary.id);
          }
        }}
        title={
          covering.length > 1
            ? `此处共有 ${covering.length} 条批注，点击切换定位`
            : '点击定位对应批注与引导线'
        }
        className={`cursor-pointer transition-all hover:opacity-85 ${
          primary.isAi ? AI_ANNOTATION_STYLE.mark : COLOR_STYLES[primary.color].mark
        } ${
          isFocused
            ? primary.isAi
              ? AI_ANNOTATION_STYLE.markActive
              : COLOR_STYLES[primary.color].markActive
            : ''
        } ${
          covering.length > 1 && !isFocused && !primary.isAi
            ? 'underline decoration-dotted decoration-slate-500/70 underline-offset-4'
            : ''
        }`}
      >
        {chunk}
      </mark>
    );
  }

  return nodes;
}

interface BookWideEntityMatcher {
  regex: RegExp;
  map: Map<string, UserEntityMark>;
}

function renderTextWithEntitiesAndHighlights(
  text: string,
  highlights: { quote: string; color: HighlightColor; id: string; isAi?: boolean }[],
  entityMarks: UserEntityMark[],
  focusedAnnId: string | null,
  onClickHighlight: (id: string) => void,
  onClickEntityMark: (mark: UserEntityMark) => void,
  tracedEntity?: { id: string; name: string; category: EntityCategory } | null,
  bookWideMatcher?: BookWideEntityMatcher | null
): React.ReactNode {
  if (!text) return text;
  if (!entityMarks.length && !bookWideMatcher) {
    return renderHighlightedString(text, highlights, focusedAnnId, onClickHighlight);
  }

  interface EntityMatch {
    start: number;
    end: number;
    mark: UserEntityMark;
  }

  const matches: EntityMatch[] = [];
  const isOccupied = (s: number, e: number) =>
    matches.some((m) => s < m.end && e > m.start);

  // 1. Paragraph-local marks take priority over book-wide auto matches
  if (entityMarks.length > 0) {
    const sortedMarks = [...entityMarks]
      .filter((m) => m.name.trim().length > 0)
      .sort((a, b) => b.name.length - a.name.length);

    for (const mark of sortedMarks) {
      const token = mark.name.trim();
      let searchFrom = 0;
      while (searchFrom < text.length) {
        const idx = text.indexOf(token, searchFrom);
        if (idx === -1) break;
        const end = idx + token.length;
        if (!isOccupied(idx, end)) {
          matches.push({ start: idx, end, mark });
        }
        searchFrom = end;
      }
    }
  }

  // 2. Book-wide marks matched in a single pass via pre-compiled longest-first RegExp
  if (bookWideMatcher) {
    bookWideMatcher.regex.lastIndex = 0;
    let exec: RegExpExecArray | null;
    while ((exec = bookWideMatcher.regex.exec(text)) !== null) {
      const token = exec[0];
      if (!token) {
        bookWideMatcher.regex.lastIndex++;
        continue;
      }
      const start = exec.index;
      const end = start + token.length;
      if (!isOccupied(start, end)) {
        const mark = bookWideMatcher.map.get(token);
        if (mark) {
          matches.push({ start, end, mark });
        }
      }
    }
  }

  if (matches.length === 0) {
    return renderHighlightedString(text, highlights, focusedAnnId, onClickHighlight);
  }

  matches.sort((a, b) => a.start - b.start);

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    if (m.start > cursor) {
      const slice = text.slice(cursor, m.start);
      nodes.push(
        <React.Fragment key={`t-${cursor}-${m.start}`}>
          {renderHighlightedString(slice, highlights, focusedAnnId, onClickHighlight)}
        </React.Fragment>
      );
    }

    const tokenText = text.slice(m.start, m.end);
    const isPlace = m.mark.category === 'place';
    const isTerm = m.mark.category === 'term';
    const isPeriod = m.mark.category === 'period';

    // Check if any highlight annotation encompasses this entity token so leader lines still attach cleanly
    const coveringAnnIds = highlights
      .filter((h) => {
        const q = h.quote?.trim();
        if (!q) return false;
        const hIdx = text.indexOf(q);
        return hIdx !== -1 && hIdx <= m.start && hIdx + q.length >= m.end;
      })
      .map((h) => h.id);

    const hasFocusedAnn = Boolean(focusedAnnId && coveringAnnIds.includes(focusedAnnId));
    const isTracedEntity = Boolean(
      tracedEntity &&
        (m.mark.id === tracedEntity.id ||
          (m.mark.category === tracedEntity.category && m.mark.name === tracedEntity.name))
    );

    nodes.push(
      <button
        key={`e-${m.mark.id}-${m.start}`}
        type="button"
        data-ann-marks={coveringAnnIds.length > 0 ? coveringAnnIds.join(' ') : undefined}
        data-entity-trace={isTracedEntity ? 'true' : undefined}
        onClick={(ev) => {
          ev.stopPropagation();
          onClickEntityMark(m.mark);
        }}
        title={`${isPlace ? '地点标记' : isTerm ? '专有名词标记' : isPeriod ? '时段标记' : '人物标记'}：${m.mark.name}${m.mark.role ? `（${m.mark.role}）` : ''} — 点击查看或编辑卡片`}
        className={`inline mx-[1px] px-[2px] py-0 rounded-sm border-b-[1.5px] transition-colors align-baseline cursor-pointer text-slate-900 dark:text-slate-100 ${
          isPlace
            ? 'border-dashed border-orange-400/80 dark:border-orange-400/65 bg-orange-50/35 dark:bg-orange-950/20 hover:border-solid hover:border-orange-500 hover:bg-orange-100/70 dark:hover:bg-orange-900/40'
            : isTerm
              ? 'border-dotted border-teal-500/80 dark:border-teal-400/65 bg-teal-50/35 dark:bg-teal-950/20 hover:border-solid hover:border-teal-500 hover:bg-teal-100/70 dark:hover:bg-teal-900/40'
              : isPeriod
                ? 'border-dashed border-sky-400/80 dark:border-sky-400/65 bg-sky-50/35 dark:bg-sky-950/20 hover:border-solid hover:border-sky-500 hover:bg-sky-100/70 dark:hover:bg-sky-900/40'
                : 'border-indigo-400/70 dark:border-indigo-400/55 bg-indigo-50/30 dark:bg-indigo-950/20 hover:border-indigo-500 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40'
        } ${
          isTracedEntity
            ? isPlace
              ? 'border-solid ring-2 ring-offset-1 ring-orange-500 bg-orange-100/95 dark:bg-orange-900/70 dark:ring-offset-slate-900 rounded'
              : isTerm
                ? 'border-solid ring-2 ring-offset-1 ring-teal-500 bg-teal-100/95 dark:bg-teal-900/70 dark:ring-offset-slate-900 rounded'
                : isPeriod
                  ? 'border-solid ring-2 ring-offset-1 ring-sky-500 bg-sky-100/95 dark:bg-sky-900/70 dark:ring-offset-slate-900 rounded'
                  : 'ring-2 ring-offset-1 ring-indigo-500 bg-indigo-100/95 dark:bg-indigo-900/70 dark:ring-offset-slate-900 rounded'
            : hasFocusedAnn
              ? 'ring-2 ring-blue-500/80 rounded'
              : ''
        }`}
      >
        {isPlace ? (
          <MapPin className="inline w-2.5 h-2.5 mr-[1.5px] -translate-y-[1px] text-orange-500/80 dark:text-orange-400/80" />
        ) : isTerm ? (
          <Tag className="inline w-2.5 h-2.5 mr-[1.5px] -translate-y-[1px] text-teal-600/80 dark:text-teal-400/80" />
        ) : isPeriod ? (
          <Hourglass className="inline w-2.5 h-2.5 mr-[1.5px] -translate-y-[1px] text-sky-500/85 dark:text-sky-400/85" />
        ) : (
          <User className="inline w-2.5 h-2.5 mr-[1.5px] -translate-y-[1px] text-indigo-500/75 dark:text-indigo-400/75" />
        )}
        <span>{tokenText}</span>
        {(() => {
          const inlineMeta = getEntityInlineDisplayText(m.mark);
          if (!inlineMeta) return null;
          return (
            <span
              className={`ml-0.5 text-[10px] font-sans font-mono-num ${
                isPlace
                  ? 'text-orange-600/80 dark:text-orange-300/80'
                  : isTerm
                    ? 'text-teal-600/85 dark:text-teal-300/85'
                    : isPeriod
                      ? 'text-sky-600/85 dark:text-sky-300/85'
                      : 'text-indigo-600/75 dark:text-indigo-300/80'
              }`}
            >
              {inlineMeta}
            </span>
          );
        })()}
      </button>
    );

    cursor = m.end;
  }

  if (cursor < text.length) {
    const tail = text.slice(cursor);
    nodes.push(
      <React.Fragment key={`t-${cursor}-${text.length}`}>
        {renderHighlightedString(tail, highlights, focusedAnnId, onClickHighlight)}
      </React.Fragment>
    );
  }

  return nodes;
}

type ViewedEntity =
  | { source: 'builtin'; entity: EntityInfo }
  | { source: 'user'; mark: UserEntityMark };

const MARGINALIA_CARD_ANCHOR_Y = 16;

interface ScrollAnchor {
  top: number;
  paragraphId?: string;
  offsetPx?: number;
}

const SCROLL_STORAGE_KEY = 'suxin_scroll_v1';
const MAX_SCROLL_ENTRIES = 120;
const scrollMemory = new Map<string, ScrollAnchor>();
let scrollMemoryHydrated = false;
let scrollPersistTimer: number | null = null;

function hydrateScrollMemory() {
  if (scrollMemoryHydrated) return;
  scrollMemoryHydrated = true;
  try {
    const raw = window.localStorage.getItem(SCROLL_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        scrollMemory.set(k, { top: Math.round(v) });
      } else if (v && typeof v === 'object') {
        const obj = v as Record<string, unknown>;
        const top = typeof obj.top === 'number' && Number.isFinite(obj.top) ? Math.max(0, Math.round(obj.top)) : 0;
        const paragraphId = typeof obj.paragraphId === 'string' && obj.paragraphId ? obj.paragraphId : undefined;
        const offsetPx = typeof obj.offsetPx === 'number' && Number.isFinite(obj.offsetPx) ? Math.round(obj.offsetPx) : undefined;
        scrollMemory.set(k, { top, paragraphId, offsetPx });
      }
    }
  } catch {
    // Ignore storage read errors in restricted iframe environments
  }
}

function flushScrollMemoryNow() {
  if (scrollPersistTimer !== null) {
    window.clearTimeout(scrollPersistTimer);
    scrollPersistTimer = null;
  }
  try {
    const entries = Array.from(scrollMemory.entries());
    const trimmed =
      entries.length > MAX_SCROLL_ENTRIES
        ? entries.slice(entries.length - MAX_SCROLL_ENTRIES)
        : entries;
    const obj: Record<string, ScrollAnchor> = {};
    for (const [k, v] of trimmed) {
      obj[k] = v;
    }
    window.localStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota / storage errors
  }
}

function persistScrollMemorySoon() {
  if (scrollPersistTimer !== null) {
    window.clearTimeout(scrollPersistTimer);
  }
  scrollPersistTimer = window.setTimeout(flushScrollMemoryNow, 160);
}

function captureScrollAnchor(container: HTMLElement): ScrollAnchor {
  const top = Math.max(0, Math.round(container.scrollTop));
  if (top <= 2) return { top: 0 };

  const cRect = container.getBoundingClientRect();
  const threshold = cRect.top + 8;
  const articles = container.querySelectorAll('article[id^="para-"]');
  if (articles.length === 0) return { top };

  // Binary search for the first paragraph whose bottom is below the viewport top edge
  let low = 0;
  let high = articles.length - 1;
  let foundIdx = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const r = (articles[mid] as HTMLElement).getBoundingClientRect();
    if (r.bottom > threshold) {
      foundIdx = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  if (foundIdx === -1) return { top };

  const el = articles[foundIdx] as HTMLElement;
  const r = el.getBoundingClientRect();
  return {
    top,
    paragraphId: el.id.slice('para-'.length),
    offsetPx: Math.round(r.top - cRect.top),
  };
}

function applyScrollAnchor(container: HTMLElement, anchor: ScrollAnchor) {
  if (anchor.top <= 0) {
    container.scrollTop = 0;
    return;
  }
  if (anchor.paragraphId) {
    const para = document.getElementById(`para-${anchor.paragraphId}`);
    if (para) {
      const cRect = container.getBoundingClientRect();
      const pRect = para.getBoundingClientRect();
      const targetOffset = anchor.offsetPx ?? 0;
      const delta = pRect.top - cRect.top - targetOffset;
      if (Math.abs(delta) > 0.5) {
        container.scrollTop += delta;
      }
      return;
    }
  }
  container.scrollTop = anchor.top;
}

function setSavedScrollAnchor(key: string, anchor: ScrollAnchor) {
  hydrateScrollMemory();
  // Refresh insertion order for simple LRU trimming
  scrollMemory.delete(key);
  scrollMemory.set(key, anchor);
  persistScrollMemorySoon();
}

function getSavedScrollAnchor(key: string): ScrollAnchor | null {
  hydrateScrollMemory();
  return scrollMemory.get(key) ?? null;
}

interface LeaderLineCoords {
  x1: number;
  railY: number;
  channelX: number;
  isSideBySide: boolean;
  x2: number;
  y2: number;
  color: HighlightColor;
  strokeHex?: string;
}

function buildOrthogonalLeaderPath(
  x1: number,
  railY: number,
  channelX: number,
  x2: number,
  y2: number,
  isSideBySide: boolean
): string {
  if (!isSideBySide) {
    // Stacked mobile view: short crisp vertical elbow into the card top edge
    const midY = Math.round((railY + y2) / 2);
    if (Math.abs(x2 - x1) <= 2) return `M ${x1} ${railY} L ${x2} ${y2}`;
    return `M ${x1} ${railY} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
  }

  const dy = y2 - railY;
  if (Math.abs(dy) <= 2) {
    // Perfectly straight horizontal rule along the empty inter-line gap
    return `M ${x1} ${railY} L ${x2} ${railY}`;
  }

  const dir = dy > 0 ? 1 : -1;
  const cx = Math.round(Math.max(x1 + 4, Math.min(x2 - 4, channelX)));
  const maxR = Math.min(
    10,
    Math.abs(dy) / 2,
    Math.max(0, cx - x1),
    Math.max(0, x2 - cx)
  );
  const r = Math.max(0, Math.round(maxR));

  if (r < 2) {
    return `M ${x1} ${railY} L ${cx} ${railY} L ${cx} ${y2} L ${x2} ${y2}`;
  }

  return [
    `M ${x1} ${railY}`,
    `L ${cx - r} ${railY}`,
    `Q ${cx} ${railY} ${cx} ${railY + dir * r}`,
    `L ${cx} ${y2 - dir * r}`,
    `Q ${cx} ${y2} ${cx + r} ${y2}`,
    `L ${x2} ${y2}`,
  ].join(' ');
}

interface StackedCardEntry {
  key: string;
  isFocused: boolean;
  node: React.ReactNode;
}

const FANNED_PEEK_STEP = 28;
const FANNED_MAX_X_SHIFT = 56;
const FANNED_IDEAL_X_STEP = 14;

/**
 * Compact diagonal-staggered index-card stack scoped to a SINGLE paragraph row.
 * Cards overlap tightly with peeking header rows and a subtle horizontal cascade
 * (capped so cards never squeeze thin or overflow) while expanding row height naturally.
 */
const ParagraphCardStack: React.FC<{
  items: StackedCardEntry[];
  peekStep?: number;
}> = ({ items, peekStep = FANNED_PEEK_STEP }) => {
  const stackRef = useRef<HTMLDivElement>(null);
  const [minHeight, setMinHeight] = useState<number>(() =>
    items.length <= 1 ? 0 : (items.length - 1) * peekStep + 56
  );

  const itemsKey = items.map((i) => i.key).join('|');
  const xStep =
    items.length <= 1
      ? 0
      : Math.min(FANNED_IDEAL_X_STEP, Math.floor(FANNED_MAX_X_SHIFT / (items.length - 1)));
  const maxOffset = items.length <= 1 ? 0 : (items.length - 1) * xStep;

  useEffect(() => {
    if (items.length <= 1) {
      setMinHeight(0);
      return;
    }

    const el = stackRef.current;
    if (!el) return;

    const slots = Array.from(el.querySelectorAll('[data-stack-slot]')) as HTMLElement[];
    let rafId: number | null = null;
    const measure = () => {
      rafId = null;
      let maxBottom = 0;
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const idx = Number(slot.dataset.stackSlot || 0);
        const h = slot.offsetHeight;
        if (h > 0) {
          maxBottom = Math.max(maxBottom, idx * peekStep + h);
        }
      }
      if (maxBottom > 0) {
        const nextH = Math.ceil(maxBottom + 4);
        setMinHeight((prev) => (Math.abs(prev - nextH) > 1 ? nextH : prev));
      }
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(measure);
    };

    scheduleMeasure();
    const tId = window.setTimeout(scheduleMeasure, 120);
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(el);
    slots.forEach((slot) => ro.observe(slot));

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.clearTimeout(tId);
      ro.disconnect();
    };
  }, [items.length, itemsKey, peekStep]);

  if (items.length === 0) return null;
  if (items.length === 1) {
    return <div className="space-y-1.5">{items[0].node}</div>;
  }

  return (
    <>
      {/* Desktop: compact diagonal-staggered stack (downward + gentle rightward shift) */}
      <div
        ref={stackRef}
        style={{ minHeight }}
        className="hidden lg:block relative w-full"
      >
        {items.map((item, idx) => {
          const leftOffset = idx * xStep;
          const rightOffset = Math.max(0, maxOffset - leftOffset);
          return (
            <div
              key={item.key}
              data-stack-slot={idx}
              style={{
                top: idx * peekStep,
                left: leftOffset,
                right: rightOffset,
                zIndex: item.isFocused ? 40 : 10 + Math.min(idx, 18),
              }}
              className="absolute transition-[box-shadow] duration-150"
            >
              {item.node}
            </div>
          );
        })}
      </div>

      {/* Mobile: clean normal vertical stack below paragraph */}
      <div className="lg:hidden space-y-1.5">
        {items.map((item) => (
          <React.Fragment key={item.key}>{item.node}</React.Fragment>
        ))}
      </div>
    </>
  );
};

export const ReadingCanvas: React.FC<ReadingCanvasProps> = ({
  book,
  chapter,
  prefs,
  onUpdatePrefs,
  annotations,
  bookmarks,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onToggleBookmarkStar,
  onAddCustomTag,
  onRemoveCustomTag,
  entityMarks,
  onAddEntityMark,
  onUpdateEntityMark,
  onDeleteEntityMark,
  paragraphTranslations,
  onSaveParagraphTranslation,
  onDeleteParagraphTranslation,
  tocOpen,
  onToggleToc,
  assistantOpen,
  onToggleAssistant,
  onAskAiForPassage,
  onExportChapterMarkdown,
  onOpenMindMap,
  onSelectChapter,
  onJumpToParagraph,
  focusedParagraphId,
  focusedAnnotationId,
  focusedEntityTarget,
  onClearFocusedEntity,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentWrapperRef = useRef<HTMLDivElement>(null);
  const isRestoringScrollRef = useRef(false);
  const scrollCaptureTimerRef = useRef<number | null>(null);
  const cancelRestoreRef = useRef<(() => void) | null>(null);
  const scrollKey = `${book.id}::${chapter.id}`;
  const activeScrollKeyRef = useRef(scrollKey);
  activeScrollKeyRef.current = scrollKey;
  const hasExplicitJumpTarget = Boolean(
    focusedParagraphId || focusedAnnotationId || focusedEntityTarget
  );

  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [expandedScholarNotes, setExpandedScholarNotes] = useState<Record<string, boolean>>({});
  const [viewedEntity, setViewedEntity] = useState<ViewedEntity | null>(null);
  const [copiedParaId, setCopiedParaId] = useState<string | null>(null);
  const [zoomImage, setZoomImage] = useState<{ src: string; alt?: string } | null>(null);

  const [addingTagParaId, setAddingTagParaId] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState('');

  const [selectionPopover, setSelectionPopover] = useState<{
    text: string;
    paragraphId: string;
    top: number;
    left: number;
  } | null>(null);

  const [composer, setComposer] = useState<{
    mode: 'create' | 'edit';
    annotationId?: string;
    paragraphId: string;
    quote: string;
    note: string;
    color: HighlightColor;
    tagsInput: string;
  } | null>(null);

  const [entityComposer, setEntityComposer] = useState<EntityComposerDraft | null>(null);
  const composerPersonSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...entityMarks
            .filter((m) => m.bookId === book.id && m.category === 'person')
            .map((m) => m.name.trim()),
          ...Object.values(book.entities)
            .filter((e) => (e.category || 'person') === 'person')
            .map((e) => e.name.trim()),
          ...entityMarks.filter((m) => m.category === 'person').map((m) => m.name.trim()),
        ])
      ).filter(Boolean),
    [entityMarks, book.id, book.entities]
  );
  const composerPlaceSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...entityMarks
            .filter((m) => m.bookId === book.id && m.category === 'place')
            .map((m) => m.name.trim()),
          ...Object.values(book.entities)
            .filter((e) => e.category === 'place')
            .map((e) => e.name.trim()),
          ...entityMarks.filter((m) => m.category === 'place').map((m) => m.name.trim()),
          ...entityMarks
            .filter((m) => m.bookId === book.id)
            .flatMap((m) => [
              ...(m.experiences || []).map((ex) => (ex.place || '').trim()),
              ...(m.placeAffiliations || []).map((af) => af.parent.trim()),
              ...(m.placeChanges || []).map((ch) => (ch.nameOrStatus || '').trim()),
            ]),
          ...entityMarks.flatMap((m) => [
            ...(m.experiences || []).map((ex) => (ex.place || '').trim()),
            ...(m.placeChanges || []).map((ch) => (ch.nameOrStatus || '').trim()),
          ]),
        ])
      ).filter(Boolean),
    [entityMarks, book.id, book.entities]
  );
  const composerRelationTypeSuggestions = useMemo(
    () =>
      Array.from(
        new Set(
          entityMarks
            .filter((m) => m.category === 'person')
            .flatMap((m) => (m.relations || []).map((r) => r.type.trim()))
        )
      ).filter(Boolean),
    [entityMarks]
  );
  const composerPeriodSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...entityMarks
            .filter((m) => m.bookId === book.id && m.category === 'period')
            .map((m) => m.name.trim()),
          ...Object.values(book.entities)
            .filter((e) => e.category === 'period')
            .map((e) => e.name.trim()),
          ...entityMarks.filter((m) => m.category === 'period').map((m) => m.name.trim()),
          ...entityMarks
            .filter((m) => m.bookId === book.id)
            .flatMap((m) => [
              ...(m.experiences || []).map((ex) => (ex.time || '').trim()),
              ...(m.placeChanges || []).map((ch) => (ch.time || '').trim()),
              ...(m.placeAffiliations || []).map((af) => (af.period || '').trim()),
            ]),
          ...entityMarks.flatMap((m) => [
            ...(m.experiences || []).map((ex) => (ex.time || '').trim()),
            ...(m.placeChanges || []).map((ch) => (ch.time || '').trim()),
            ...(m.placeAffiliations || []).map((af) => (af.period || '').trim()),
          ]),
        ])
      ).filter(Boolean),
    [entityMarks, book.id, book.entities]
  );
  const [viewedAnnotation, setViewedAnnotation] = useState<AnnotationItem | null>(null);
  const [copiedAnnId, setCopiedAnnId] = useState<string | null>(null);

  const [focusedAnnId, setFocusedAnnId] = useState<string | null>(focusedAnnotationId || null);
  const [focusedScholarId, setFocusedScholarId] = useState<string | null>(null);
  const [viewedScholarNote, setViewedScholarNote] = useState<{
    note: ScholarNote;
    paragraphText: string;
    paragraphId: string;
  } | null>(null);
  const [copiedScholarId, setCopiedScholarId] = useState<string | null>(null);
  const [editingTranslationParaId, setEditingTranslationParaId] = useState<string | null>(null);
  const [translationDraft, setTranslationDraft] = useState('');
  const [savingTranslation, setSavingTranslation] = useState(false);
  const [showBuiltinTrByPara, setShowBuiltinTrByPara] = useState<Record<string, boolean>>({});
  const [leaderLine, setLeaderLine] = useState<LeaderLineCoords | null>(null);

  useEffect(() => {
    setSelectionPopover(null);
    setViewedEntity(null);
    setViewedAnnotation(null);
    setViewedScholarNote(null);
    setEntityComposer(null);
    setEditingTranslationParaId(null);
    setFocusedAnnId(focusedAnnotationId || null);
    setFocusedScholarId(null);
    if (!focusedAnnotationId) setLeaderLine(null);
  }, [chapter.id, focusedAnnotationId]);

  useEffect(() => {
    if (!viewedAnnotation && !viewedScholarNote) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewedAnnotation(null);
        setViewedScholarNote(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewedAnnotation, viewedScholarNote]);

  // Restore exact paragraph reading anchor across tab/chapter switches and compensate for async layout shifts
  useLayoutEffect(() => {
    const el = containerRef.current;
    const wrapper = contentWrapperRef.current;
    if (!el) return;

    if (hasExplicitJumpTarget) {
      isRestoringScrollRef.current = false;
      return;
    }

    const anchor = getSavedScrollAnchor(scrollKey);
    if (!anchor || anchor.top <= 0) {
      isRestoringScrollRef.current = false;
      el.scrollTop = 0;
      return;
    }

    isRestoringScrollRef.current = true;
    const snap = () => {
      if (isRestoringScrollRef.current && containerRef.current) {
        applyScrollAnchor(containerRef.current, anchor);
      }
    };

    // Apply pixel fallback first, then immediately lock to exact paragraph offset
    el.scrollTop = anchor.top;
    snap();

    let raf2: number | null = null;
    const raf1 = requestAnimationFrame(() => {
      snap();
      raf2 = requestAnimationFrame(snap);
    });

    // Keep compensating while ParagraphCardStack ResizeObserver & fonts/images settle
    const ro = wrapper ? new ResizeObserver(snap) : null;
    if (wrapper && ro) ro.observe(wrapper);

    let settleId: number | null = null;
    const stopRestore = () => {
      if (!isRestoringScrollRef.current && !ro && settleId === null) return;
      isRestoringScrollRef.current = false;
      if (settleId !== null) {
        window.clearTimeout(settleId);
        settleId = null;
      }
      if (raf2 !== null) {
        cancelAnimationFrame(raf2);
        raf2 = null;
      }
      ro?.disconnect();
    };
    cancelRestoreRef.current = stopRestore;

    settleId = window.setTimeout(() => {
      snap();
      stopRestore();
    }, 550);

    return () => {
      cancelAnimationFrame(raf1);
      if (raf2 !== null) cancelAnimationFrame(raf2);
      if (settleId !== null) window.clearTimeout(settleId);
      ro?.disconnect();
      cancelRestoreRef.current = null;
      if (scrollCaptureTimerRef.current !== null) {
        window.clearTimeout(scrollCaptureTimerRef.current);
        scrollCaptureTimerRef.current = null;
      }
      // Only capture from the live container if its DOM still belongs to this scrollKey
      // (avoids overwriting Chapter A's saved anchor with Chapter B's paragraphs on switch)
      if (
        containerRef.current &&
        containerRef.current.dataset.scrollKey === scrollKey &&
        !isRestoringScrollRef.current
      ) {
        setSavedScrollAnchor(scrollKey, captureScrollAnchor(containerRef.current));
        flushScrollMemoryNow();
      } else {
        flushScrollMemoryNow();
      }
      isRestoringScrollRef.current = false;
    };
  }, [scrollKey, hasExplicitJumpTarget]);

  useEffect(() => {
    if (focusedAnnotationId) {
      setFocusedAnnId(focusedAnnotationId);
      const timer = window.setTimeout(() => {
        const wrapper = contentWrapperRef.current;
        const cardEl = wrapper?.querySelector(
          `[data-ann-card="${focusedAnnotationId}"]`
        ) as HTMLElement | null;
        const paraEl = focusedParagraphId
          ? document.getElementById(`para-${focusedParagraphId}`)
          : null;
        (cardEl || paraEl)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
      return () => window.clearTimeout(timer);
    }

    if (focusedEntityTarget && focusedParagraphId) {
      const timer = window.setTimeout(() => {
        const paraEl = document.getElementById(`para-${focusedParagraphId}`);
        const tokenEl = paraEl?.querySelector('[data-entity-trace="true"]') as HTMLElement | null;
        (tokenEl || paraEl)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
      return () => window.clearTimeout(timer);
    }

    if (focusedParagraphId) {
      const el = document.getElementById(`para-${focusedParagraphId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [focusedAnnotationId, focusedEntityTarget, focusedParagraphId, chapter.id]);

  const chapterIndex = book.chapters.findIndex((c) => c.id === chapter.id);
  const prevChapter = chapterIndex > 0 ? book.chapters[chapterIndex - 1] : null;
  const nextChapter =
    chapterIndex >= 0 && chapterIndex < book.chapters.length - 1
      ? book.chapters[chapterIndex + 1]
      : null;

  const fontSizeClass =
    prefs.fontSize === 'sm'
      ? 'text-[15.5px] leading-[1.85]'
      : prefs.fontSize === 'lg'
        ? 'text-[19.5px] leading-[1.98]'
        : 'text-[17px] leading-[1.9]';

  const headingFontSizeClass =
    prefs.fontSize === 'sm'
      ? 'text-[18.5px] leading-[1.55]'
      : prefs.fontSize === 'lg'
        ? 'text-[23px] leading-[1.55]'
        : 'text-[20.5px] leading-[1.55]';

  const isContentsView = useMemo(() => isContentsChapter(chapter), [chapter]);

  const contentsHierarchyStats = useMemo(() => {
    if (!isContentsView) {
      return { hasExplicitLevels: false, hasMajorAndMinor: false };
    }
    const items = chapter.paragraphs.filter((p) => {
      const t = (p.originalText || '').trim();
      return t.length > 0 && !CONTENTS_PAGE_TITLE_RE.test(t);
    });
    const levels = new Set(items.map((p) => p.tocLevel).filter(Boolean));
    const hasMajor = items.some((p) => CONTENTS_MAJOR_ENTRY_RE.test((p.originalText || '').trim()));
    const hasMinor = items.some((p) => CONTENTS_MINOR_ENTRY_RE.test((p.originalText || '').trim()));
    return {
      hasExplicitLevels: levels.size > 1,
      hasMajorAndMinor: hasMajor && hasMinor,
    };
  }, [chapter.paragraphs, isContentsView]);

  const navigateToTarget = (target: { chapterId: string; paragraphId?: string }) => {
    if (target.paragraphId && onJumpToParagraph) {
      onJumpToParagraph(book.id, target.chapterId, target.paragraphId);
    } else {
      onSelectChapter(book.id, target.chapterId);
    }
  };

  const translationFontClass =
    prefs.fontSize === 'sm'
      ? 'text-[13px] leading-[1.7]'
      : prefs.fontSize === 'lg'
        ? 'text-[15px] leading-[1.8]'
        : 'text-[13.5px] leading-[1.74]';

  const handleMouseUp = (paragraphId: string) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const text = sel.toString().trim();
    if (text.length < 2) return;

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const wrapperRect = contentWrapperRef.current?.getBoundingClientRect();
    if (!wrapperRect) return;

    const top = Math.max(12, rect.top - wrapperRect.top - 52);
    const left = Math.min(
      Math.max(16, rect.left - wrapperRect.left + rect.width / 2 - 200),
      Math.max(16, wrapperRect.width - 420)
    );

    setSelectionPopover({
      text: text.slice(0, 800),
      paragraphId,
      top,
      left,
    });
  };

  const openComposerFromSelection = (color: HighlightColor) => {
    if (!selectionPopover) return;
    setComposer({
      mode: 'create',
      paragraphId: selectionPopover.paragraphId,
      quote: selectionPopover.text,
      note: '',
      color,
      tagsInput: '',
    });
    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();
  };

  const openEntityComposerFromSelection = (category: EntityCategory) => {
    if (!selectionPopover) return;
    const trimmed = selectionPopover.text.trim();
    setEntityComposer(
      createEmptyEntityDraft({
        paragraphId: selectionPopover.paragraphId,
        category,
        domainMode: guessBookDomainMode(book),
        name: selectionPopover.text.slice(0, 40),
        applyToBook: trimmed.length >= 2,
      })
    );
    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleSaveEntityComposer = async (draft: EntityComposerDraft) => {
    if (!draft.name.trim()) return;
    if (draft.mode === 'edit' && draft.markId) {
      await onUpdateEntityMark(draft.markId, {
        category: draft.category,
        domainMode: draft.domainMode,
        name: draft.name,
        subLabel: draft.subLabel,
        role: draft.role,
        bio: draft.bio,
        calendar: draft.calendar,
        calendarDetail: draft.calendarDetail,
        birthEra: draft.birthEra,
        birthYear: draft.birthYear,
        birthMonth: draft.birthMonth,
        birthDay: draft.birthDay,
        deathEra: draft.deathEra,
        deathYear: draft.deathYear,
        deathMonth: draft.deathMonth,
        deathDay: draft.deathDay,
        courtesyName: draft.courtesyName,
        applyToBook: draft.applyToBook,
        experiences: draft.experiences,
        relations: draft.relations,
        placeChanges: draft.placeChanges,
        placeAffiliations: draft.placeAffiliations,
      });
    } else {
      await onAddEntityMark({
        bookId: book.id,
        chapterId: chapter.id,
        paragraphId: draft.paragraphId,
        category: draft.category,
        domainMode: draft.domainMode,
        name: draft.name,
        subLabel: draft.subLabel,
        role: draft.role,
        bio: draft.bio,
        calendar: draft.calendar,
        calendarDetail: draft.calendarDetail,
        birthEra: draft.birthEra,
        birthYear: draft.birthYear,
        birthMonth: draft.birthMonth,
        birthDay: draft.birthDay,
        deathEra: draft.deathEra,
        deathYear: draft.deathYear,
        deathMonth: draft.deathMonth,
        deathDay: draft.deathDay,
        courtesyName: draft.courtesyName,
        applyToBook: draft.applyToBook,
        experiences: draft.experiences,
        relations: draft.relations,
        placeChanges: draft.placeChanges,
        placeAffiliations: draft.placeAffiliations,
      });
    }
    setEntityComposer(null);
  };

  const handleQuickHighlight = async (color: HighlightColor) => {
    if (!selectionPopover) return;
    await onAddAnnotation({
      bookId: book.id,
      chapterId: chapter.id,
      paragraphId: selectionPopover.paragraphId,
      quote: selectionPopover.text,
      note: '',
      color,
      tags: ['重点划线'],
    });
    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleSaveComposer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composer) return;
    const tags = composer.tagsInput
      .split(/[,，\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (composer.mode === 'edit' && composer.annotationId) {
      await onUpdateAnnotation(composer.annotationId, {
        quote: composer.quote,
        note: composer.note,
        color: composer.color,
        tags,
      });
    } else {
      await onAddAnnotation({
        bookId: book.id,
        chapterId: chapter.id,
        paragraphId: composer.paragraphId,
        quote: composer.quote,
        note: composer.note,
        color: composer.color,
        tags,
      });
    }
    setComposer(null);
  };

  const resolvedChapterAnnotations = useMemo(() => {
    return annotations
      .filter((ann) => ann.bookId === book.id && ann.chapterId === chapter.id)
      .map((ann) => resolveDisplayAnnotation(ann, chapter.paragraphs));
  }, [annotations, book.id, chapter.id, chapter.paragraphs]);

  const annotationsByPara = useMemo(() => {
    const map: Record<string, AnnotationItem[]> = {};
    for (const ann of resolvedChapterAnnotations) {
      if (!map[ann.paragraphId]) map[ann.paragraphId] = [];
      map[ann.paragraphId].push(ann);
    }
    return map;
  }, [resolvedChapterAnnotations]);

  const entityMarksByPara = useMemo(() => {
    const map: Record<string, UserEntityMark[]> = {};
    for (const mark of entityMarks) {
      if (mark.bookId === book.id && mark.chapterId === chapter.id) {
        if (!map[mark.paragraphId]) map[mark.paragraphId] = [];
        map[mark.paragraphId].push(mark);
      }
    }
    return map;
  }, [entityMarks, book.id, chapter.id]);

  // Pre-compile a single longest-first RegExp for all book-wide entity cards in this book
  const bookWideEntityMatcher = useMemo<BookWideEntityMatcher | null>(() => {
    const tokenMap = new Map<string, UserEntityMark>();
    for (const mark of entityMarks) {
      if (mark.bookId !== book.id) continue;
      if (!isEntityAppliedToBook(mark)) continue;
      const token = mark.name.trim();
      if (!token || tokenMap.has(token)) continue;
      tokenMap.set(token, mark);
    }
    if (tokenMap.size === 0) return null;
    const tokens = Array.from(tokenMap.keys()).sort((a, b) => b.length - a.length);
    return {
      regex: new RegExp(tokens.map(escapeRegExp).join('|'), 'g'),
      map: tokenMap,
    };
  }, [entityMarks, book.id]);

  const bookmarksByPara = useMemo(() => {
    const map: Record<string, BookmarkItem> = {};
    for (const bm of bookmarks) {
      if (bm.bookId === book.id && bm.chapterId === chapter.id) {
        map[bm.paragraphId] = bm;
      }
    }
    return map;
  }, [bookmarks, book.id, chapter.id]);

  const userTranslationsByPara = useMemo(() => {
    const map: Record<string, UserParagraphTranslation> = {};
    for (const tr of paragraphTranslations) {
      if (tr.bookId === book.id && tr.chapterId === chapter.id) {
        map[tr.paragraphId] = tr;
      }
    }
    return map;
  }, [paragraphTranslations, book.id, chapter.id]);

  const chapterHasTranslations = useMemo(
    () =>
      chapter.paragraphs.some(
        (p) =>
          isMeaningfulTranslation(p.translation) ||
          Boolean(userTranslationsByPara[p.id]?.content)
      ),
    [chapter.paragraphs, userTranslationsByPara]
  );

  const chapterHasSideColumn = useMemo(() => {
    if (editingTranslationParaId) return true;
    if (chapterHasTranslations && prefs.showTranslation) return true;
    const hasParaAnn = chapter.paragraphs.some(
      (p) => (annotationsByPara[p.id] || []).length > 0
    );
    if (hasParaAnn) return true;
    const hasVisibleNotes = chapter.paragraphs.some((p) => {
      const hasInline = (p.segments || []).some(
        (s) =>
          s.type === 'comment' &&
          s.commentId &&
          (expandedComments[`${p.id}__${s.commentId}`] || prefs.showInlineNotes)
      );
      const hasScholar = (p.scholarNotes || []).some(
        (sn) => expandedScholarNotes[sn.id] || prefs.showInlineNotes
      );
      return hasInline || hasScholar;
    });
    return hasVisibleNotes;
  }, [
    annotationsByPara,
    chapter.paragraphs,
    chapterHasTranslations,
    editingTranslationParaId,
    expandedComments,
    expandedScholarNotes,
    prefs.showInlineNotes,
    prefs.showTranslation,
  ]);

  const openTranslationEditor = (p: ParagraphData) => {
    const existing = userTranslationsByPara[p.id]?.content;
    const builtin = isMeaningfulTranslation(p.translation) ? p.translation : '';
    setTranslationDraft(existing ?? builtin ?? '');
    setEditingTranslationParaId(p.id);
    if (!prefs.showTranslation) {
      onUpdatePrefs({ showTranslation: true });
    }
  };

  const handleSaveTranslationDraft = async (paragraphId: string) => {
    if (savingTranslation) return;
    setSavingTranslation(true);
    try {
      await onSaveParagraphTranslation(book.id, chapter.id, paragraphId, translationDraft);
      setEditingTranslationParaId(null);
      setTranslationDraft('');
    } finally {
      setSavingTranslation(false);
    }
  };

  // Compute SVG connector coordinates relative to contentWrapperRef (scroll-proof & exact to quote)
  useEffect(() => {
    if (!focusedAnnId) {
      setLeaderLine(null);
      return;
    }

    const computeLine = () => {
      const wrapper = contentWrapperRef.current;
      if (!wrapper) return;
      const ann = resolvedChapterAnnotations.find((a) => a.id === focusedAnnId);
      if (!ann) {
        setLeaderLine(null);
        return;
      }

      const cardEl =
        Array.from(
          wrapper.querySelectorAll(`[data-ann-card="${focusedAnnId}"]`)
        ).find((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }) as HTMLElement | undefined;
      if (!cardEl) {
        setLeaderLine(null);
        return;
      }

      const markEls = Array.from(
        wrapper.querySelectorAll(`[data-ann-marks~="${focusedAnnId}"]`)
      ) as HTMLElement[];
      const paraSourceEl = wrapper.querySelector(
        `[data-para-source="${ann.paragraphId}"]`
      ) as HTMLElement | null;
      const paraSideEl = wrapper.querySelector(
        `[data-para-side="${ann.paragraphId}"]`
      ) as HTMLElement | null;

      const wRect = wrapper.getBoundingClientRect();
      const paraRect = paraSourceEl?.getBoundingClientRect();
      const sideRect = paraSideEl?.getBoundingClientRect();
      const cardRect = cardEl.getBoundingClientRect();

      const x2 = Math.round(cardRect.left - wRect.left);
      const y2 = Math.round(
        cardRect.top + Math.min(MARGINALIA_CARD_ANCHOR_Y, cardRect.height / 2) - wRect.top
      );
      const isSideBySide = cardRect.left >= (paraRect ? paraRect.right - 8 : wRect.left + wRect.width * 0.45);
      // Route vertical bends strictly along the empty column divider line (never over body text)
      const channelX = Math.round(
        sideRect && sideRect.width > 10 && isSideBySide
          ? sideRect.left - wRect.left
          : paraRect
            ? (paraRect.right - wRect.left + x2) / 2
            : x2 - 20
      );

      const allRects: DOMRect[] = [];
      for (const el of markEls) {
        const rects = Array.from(el.getClientRects()).filter(
          (r) => r.width > 0.5 && r.height > 0.5
        );
        allRects.push(...rects);
      }

      if (allRects.length > 0) {
        // Anchor cleanly at bottom-right edge of the highlight frame so adjacent text stays unobstructed
        const firstRect = allRects[0];
        const railY = Math.round(firstRect.bottom + 2 - wRect.top);
        const x1 = Math.round(firstRect.right - 2 - wRect.left);

        setLeaderLine({
          x1,
          railY,
          channelX,
          isSideBySide,
          x2,
          y2: isSideBySide ? y2 : Math.round(cardRect.top - wRect.top),
          color: ann.color,
          strokeHex: getAnnotationVisualStyle(ann).stroke,
        });
        return;
      }

      if (paraRect) {
        const fallbackY = Math.round(paraRect.top + Math.min(24, paraRect.height / 2) - wRect.top);
        setLeaderLine({
          x1: Math.round(paraRect.right - wRect.left - 8),
          railY: isSideBySide ? fallbackY : Math.round(paraRect.bottom + 2 - wRect.top),
          channelX,
          isSideBySide,
          x2,
          y2: isSideBySide ? y2 : Math.round(cardRect.top - wRect.top),
          color: ann.color,
          strokeHex: getAnnotationVisualStyle(ann).stroke,
        });
        return;
      }

      setLeaderLine(null);
    };

    const rafId = requestAnimationFrame(computeLine);
    const settleId = window.setTimeout(computeLine, 180);
    const wrapper = contentWrapperRef.current;
    const ro = wrapper ? new ResizeObserver(computeLine) : null;
    if (wrapper && ro) ro.observe(wrapper);
    window.addEventListener('resize', computeLine);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
      ro?.disconnect();
      window.removeEventListener('resize', computeLine);
    };
  }, [
    focusedAnnId,
    resolvedChapterAnnotations,
    chapter.id,
    prefs.fontSize,
    prefs.showTranslation,
    prefs.showInlineNotes,
    tocOpen,
    assistantOpen,
    expandedComments,
    expandedScholarNotes,
  ]);

  const renderAnnotationCard = (
    ann: AnnotationItem,
    paragraphId: string,
    compact = false
  ) => {
    const style = getAnnotationVisualStyle(ann);
    const displayTags = style.isAi
      ? ann.tags.filter((t) => t !== 'AI释义' && t !== 'AI札记')
      : ann.tags;
    const isFocused = focusedAnnId === ann.id;
    const isJumpMatch = isFocused && focusedAnnotationId === ann.id;
    const isDimmed = Boolean((focusedAnnId && !isFocused) || focusedScholarId);
    const notePreview = ann.note ? stripMarkdownPreview(ann.note) : '';
    const hasMoreDetail = Boolean(
      ann.note &&
        (notePreview.length > (compact ? 22 : 34) || /\r?\n/.test(ann.note))
    );
    return (
      <div
        key={ann.id}
        data-ann-card={ann.id}
        onClick={(e) => {
          e.stopPropagation();
          setFocusedScholarId(null);
          setFocusedAnnId((prev) => (prev === ann.id ? null : ann.id));
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setViewedAnnotation(ann);
        }}
        title="单击显示定位引导线，双击查看批注详情"
        className={`group/card rounded-xl border ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        } cursor-pointer transition-[border-color,box-shadow] duration-150 ${style.card} ${
          isFocused
            ? style.focusRing
            : isDimmed
              ? 'border-slate-200/80 dark:border-slate-800/80 shadow-none hover:shadow-md'
              : 'shadow-[0_-1px_6px_rgba(15,23,42,0.05)] hover:shadow-md'
        }`}
      >
        <div
          className={`transition-opacity duration-150 ${
            isDimmed ? 'opacity-40 group-hover/card:opacity-95' : 'opacity-100'
          }`}
        >
          {/* Row 1: type badge + inline quote chip + hover/focus actions */}
          <div className="flex items-center justify-between gap-1.5 min-h-[19px]">
            <div className="flex items-center gap-1.5 min-w-0 flex-1 text-[11px] font-medium">
              {style.isAi ? (
                <Sparkles className="w-3 h-3 text-violet-600 dark:text-violet-400 shrink-0" />
              ) : (
                <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
              )}
              <span className={`shrink-0 ${style.badge}`}>{style.title}</span>
              {isJumpMatch && (
                <span className="shrink-0 px-1 py-0 rounded bg-blue-600 text-white text-[9.5px] leading-[15px] font-medium">
                  回溯
                </span>
              )}
              {ann.quote && (
                <span className="min-w-0 truncate px-1.5 rounded bg-white/75 dark:bg-slate-900/50 text-[10.5px] leading-[17px] font-classical font-normal text-slate-500 dark:text-slate-400">
                  “{ann.quote}”
                </span>
              )}
              {!ann.quote && displayTags.length > 0 && (
                <span className="min-w-0 truncate text-[10.5px] text-slate-400 font-normal">
                  · {displayTags[0]}
                </span>
              )}
            </div>
            <div
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              className={`flex items-center gap-0.5 shrink-0 transition-opacity duration-150 ${
                isFocused ? 'opacity-100' : 'opacity-0 group-hover/card:opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={() => setViewedAnnotation(ann)}
                title="批注详情"
                className="p-0.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white/85 dark:hover:bg-slate-800 transition-colors"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setComposer({
                    mode: 'edit',
                    annotationId: ann.id,
                    paragraphId,
                    quote: ann.quote,
                    note: ann.note,
                    color: ann.color,
                    tagsInput: ann.tags.join(' '),
                  })
                }
                title="编辑批注"
                className="p-0.5 rounded-md text-slate-400 hover:text-blue-600 hover:bg-white/85 dark:hover:bg-slate-800 transition-colors"
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteAnnotation(ann.id)}
                title="删除批注"
                className="p-0.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-white/85 dark:hover:bg-slate-800 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Row 2: single-line content preview + inline detail trigger */}
          {notePreview && (
            <div className="mt-0.5 flex items-center gap-1.5 min-w-0 font-sans">
              <p className="min-w-0 flex-1 truncate text-[12px] leading-[1.45] text-slate-700 dark:text-slate-200">
                {notePreview}
              </p>
              {hasMoreDetail && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setViewedAnnotation(ann);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  className={`shrink-0 inline-flex items-center gap-0.5 text-[10.5px] font-medium hover:underline ${style.badge}`}
                >
                  <span>详情</span>
                  <ChevronRight className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderSegments = (
    p: ParagraphData,
    highlights: { quote: string; color: HighlightColor; id: string; isAi?: boolean }[],
    paraEntityMarks: UserEntityMark[],
    paraTracedEntity: { id: string; name: string; category: EntityCategory } | null
  ) => {
    const handleOpenMark = (mark: UserEntityMark) => {
      setViewedEntity({ source: 'user', mark });
    };

    if (!p.segments || p.segments.length === 0) {
      return renderTextWithEntitiesAndHighlights(
        p.originalText,
        highlights,
        paraEntityMarks,
        focusedAnnId,
        (id) => setFocusedAnnId((prev) => (prev === id ? null : id)),
        handleOpenMark,
        paraTracedEntity,
        bookWideEntityMatcher
      );
    }

    return p.segments.map((seg: TextSegment, idx: number) => {
      if (seg.type === 'text') {
        return (
          <React.Fragment key={idx}>
            {renderTextWithEntitiesAndHighlights(
              seg.text,
              highlights,
              paraEntityMarks,
              focusedAnnId,
              (id) => setFocusedAnnId((prev) => (prev === id ? null : id)),
              handleOpenMark,
              paraTracedEntity,
              bookWideEntityMatcher
            )}
          </React.Fragment>
        );
      }
      if (seg.type === 'entity' && seg.entityId) {
        const entity = book.entities[seg.entityId];
        const isTracedBuiltin = Boolean(
          paraTracedEntity &&
            (seg.entityId === paraTracedEntity.id ||
              (entity && entity.name === paraTracedEntity.name))
        );
        const isPlaceBuiltin = entity?.category === 'place';
        const isTermBuiltin = entity?.category === 'term';
        const isPeriodBuiltin = entity?.category === 'period';
        return (
          <button
            key={idx}
            type="button"
            data-entity-trace={isTracedBuiltin ? 'true' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              if (entity) setViewedEntity({ source: 'builtin', entity });
            }}
            className={`inline mx-[1px] px-[2px] py-0 rounded-sm border-b transition-colors align-baseline cursor-pointer text-slate-900 dark:text-slate-100 ${
              isTracedBuiltin
                ? isPlaceBuiltin
                  ? 'border-orange-500 ring-2 ring-offset-1 ring-orange-500 bg-orange-100/90 dark:bg-orange-900/65 dark:ring-offset-slate-900 rounded'
                  : isTermBuiltin
                    ? 'border-teal-500 ring-2 ring-offset-1 ring-teal-500 bg-teal-100/90 dark:bg-teal-900/65 dark:ring-offset-slate-900 rounded'
                    : isPeriodBuiltin
                      ? 'border-sky-500 ring-2 ring-offset-1 ring-sky-500 bg-sky-100/90 dark:bg-sky-900/65 dark:ring-offset-slate-900 rounded'
                      : 'border-indigo-500 ring-2 ring-offset-1 ring-indigo-500 bg-indigo-100/90 dark:bg-indigo-900/65 dark:ring-offset-slate-900 rounded'
                : isPlaceBuiltin
                  ? 'border-dashed border-orange-400/75 dark:border-orange-500/60 hover:border-solid hover:border-orange-500 hover:bg-orange-50/70 dark:hover:bg-orange-950/35'
                  : isTermBuiltin
                    ? 'border-dotted border-teal-500/75 dark:border-teal-500/60 hover:border-solid hover:border-teal-500 hover:bg-teal-50/70 dark:hover:bg-teal-950/35'
                    : isPeriodBuiltin
                      ? 'border-dashed border-sky-400/75 dark:border-sky-500/60 hover:border-solid hover:border-sky-500 hover:bg-sky-50/70 dark:hover:bg-sky-950/35'
                      : 'border-slate-400/70 dark:border-slate-500/70 hover:border-indigo-500 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/35'
            }`}
          >
            <span>{seg.text}</span>
            {seg.subLabel && (
              <span className="ml-0.5 text-[10px] font-sans text-slate-400/85 dark:text-slate-500 font-mono-num">
                {seg.subLabel}
              </span>
            )}
          </button>
        );
      }
      if (seg.type === 'comment' && seg.commentId) {
        const key = `${p.id}__${seg.commentId}`;
        const isOpen = Boolean(expandedComments[key]) || prefs.showInlineNotes;
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpandedComments((prev) => ({ ...prev, [key]: !isOpen }));
            }}
            className={`inline mx-0.5 px-1.5 py-0.5 rounded-lg text-[13px] font-sans transition-colors ${
              isOpen
                ? 'bg-blue-100/80 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300'
                : 'text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40'
            }`}
          >
            {seg.text}
          </button>
        );
      }
      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    });
  };

  const paperCardClass =
    prefs.paperTheme === 'paper'
      ? 'theme-paper-card'
      : 'bg-white dark:bg-slate-900 border-slate-200/75 dark:border-slate-800';

  return (
    <section
      className={`flex-1 min-w-0 h-full flex flex-col border rounded-2xl overflow-hidden relative ${paperCardClass}`}
    >
      {/* Top Sub-header: Breadcrumb & Quick Actions */}
      <div className="px-4 lg:px-7 py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleToc}
            title={tocOpen ? '收起目录栏' : '展开目录栏'}
            className="w-8 h-8 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors shrink-0"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 truncate">
              <span className="font-medium text-slate-900 dark:text-slate-100">{book.title}</span>
              <span className="text-slate-300 dark:text-slate-600">/</span>
              <span className="truncate">{chapter.volumeTitle}</span>
              <span className="text-slate-300 dark:text-slate-600">/</span>
              <span
                title={chapter.chapterTitle}
                className="text-blue-600 dark:text-blue-400 font-medium truncate"
              >
                {chapter.chapterTitle}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
              {book.authorLine}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {chapterHasTranslations && (
            <button
              type="button"
              onClick={() => onUpdatePrefs({ showTranslation: !prefs.showTranslation })}
              className={`h-8 px-2.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                prefs.showTranslation
                  ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">文白对照</span>
            </button>
          )}

          {!book.isCustom && (
            <button
              type="button"
              onClick={() => onUpdatePrefs({ showInlineNotes: !prefs.showInlineNotes })}
              className={`h-8 px-2.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                prefs.showInlineNotes
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">辑注</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenMindMap}
            title="在导图画板中查看本书批注"
            className="h-8 px-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:border-blue-300 hover:bg-[#EEF4FF] dark:hover:bg-blue-950/40 text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <GitFork className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">导图</span>
          </button>

          <button
            type="button"
            onClick={onExportChapterMarkdown}
            title="导出本篇原文与批注"
            className="h-8 w-8 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          {!assistantOpen && (
            <button
              type="button"
              onClick={onToggleAssistant}
              title="打开研读助手"
              className="h-8 px-2.5 rounded-xl bg-[#EEF4FF] dark:bg-blue-950/60 hover:bg-blue-100 text-[#1D4ED8] dark:text-blue-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">助手</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Reading Canvas */}
      <div
        ref={containerRef}
        data-scroll-key={scrollKey}
        onScroll={(e) => {
          if (isRestoringScrollRef.current) return;
          const target = e.currentTarget;
          const capturedKey = scrollKey;
          if (scrollCaptureTimerRef.current !== null) {
            window.clearTimeout(scrollCaptureTimerRef.current);
          }
          scrollCaptureTimerRef.current = window.setTimeout(() => {
            scrollCaptureTimerRef.current = null;
            if (
              !isRestoringScrollRef.current &&
              activeScrollKeyRef.current === capturedKey &&
              target.dataset.scrollKey === capturedKey
            ) {
              setSavedScrollAnchor(capturedKey, captureScrollAnchor(target));
            }
          }, 140);
        }}
        onWheel={() => {
          cancelRestoreRef.current?.();
          isRestoringScrollRef.current = false;
        }}
        onTouchStart={() => {
          cancelRestoreRef.current?.();
          isRestoringScrollRef.current = false;
        }}
        onPointerDown={() => {
          cancelRestoreRef.current?.();
          isRestoringScrollRef.current = false;
        }}
        onClick={() => {
          if (focusedAnnId) setFocusedAnnId(null);
          if (focusedScholarId) setFocusedScholarId(null);
          if (focusedEntityTarget) onClearFocusedEntity?.();
        }}
        className="flex-1 overflow-y-auto relative"
      >
        <div ref={contentWrapperRef} className="relative px-6 lg:px-12 py-8">
          {/* Editorial Hairline Leader Line SVG Overlay */}
          {leaderLine && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full overflow-visible z-30"
            >
              {(() => {
                const {
                  x1,
                  railY,
                  channelX,
                  isSideBySide,
                  x2,
                  y2,
                  color,
                  strokeHex: customStroke,
                } = leaderLine;
                const strokeHex = customStroke || COLOR_STYLES[color]?.stroke || '#2563EB';
                const d = buildOrthogonalLeaderPath(
                  x1,
                  railY,
                  channelX,
                  x2,
                  y2,
                  isSideBySide
                );

                return (
                  <g>
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeHex}
                      strokeOpacity={0.68}
                      strokeWidth={1.25}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx={x1}
                      cy={railY}
                      r={2.5}
                      fill={prefs.paperTheme === 'paper' ? '#FAF6EE' : undefined}
                      className={
                        prefs.paperTheme === 'paper'
                          ? ''
                          : 'fill-white dark:fill-slate-900'
                      }
                      stroke={strokeHex}
                      strokeWidth={1.25}
                      strokeOpacity={0.9}
                    />
                    <circle
                      cx={x2}
                      cy={y2}
                      r={2}
                      fill={strokeHex}
                      fillOpacity={0.9}
                    />
                  </g>
                );
              })()}
            </svg>
          )}

        {/* Floating Selection Popover */}
        {selectionPopover && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ top: selectionPopover.top, left: selectionPopover.left }}
            className="absolute z-40 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white shadow-xl border border-slate-700/80 px-2.5 py-1.5 flex items-center gap-1 flex-wrap max-w-[520px]"
          >
            {(['amber', 'blue', 'emerald', 'rose'] as HighlightColor[]).map((color) => (
              <button
                key={color}
                type="button"
                title={`以${COLOR_STYLES[color].label}划线`}
                onClick={() => handleQuickHighlight(color)}
                className="w-6 h-6 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors"
              >
                <span className={`w-3.5 h-3.5 rounded-full ${COLOR_STYLES[color].dot}`} />
              </button>
            ))}

            <span className="w-px h-4 bg-slate-700 mx-0.5" />

            <button
              type="button"
              onClick={() => openComposerFromSelection('blue')}
              className="px-2 py-1 rounded-xl hover:bg-white/15 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-blue-400" />
              <span>写批注</span>
            </button>

            <button
              type="button"
              onClick={() => openEntityComposerFromSelection('person')}
              title="将选中文本标记为人物词条"
              className="px-2 py-1 rounded-xl hover:bg-white/15 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <User className="w-3.5 h-3.5 text-indigo-300" />
              <span>标人物</span>
            </button>

            <button
              type="button"
              onClick={() => openEntityComposerFromSelection('place')}
              title="将选中文本标记为地点词条"
              className="px-2 py-1 rounded-xl hover:bg-white/15 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-orange-300" />
              <span>标地点</span>
            </button>

            <button
              type="button"
              onClick={() => openEntityComposerFromSelection('term')}
              title="将选中文本标记为专有名词词条"
              className="px-2 py-1 rounded-xl hover:bg-white/15 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Tag className="w-3.5 h-3.5 text-teal-300" />
              <span>标名词</span>
            </button>

            <button
              type="button"
              onClick={() => openEntityComposerFromSelection('period')}
              title="将选中文本标记为时段词条"
              className="px-2 py-1 rounded-xl hover:bg-white/15 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Hourglass className="w-3.5 h-3.5 text-sky-300" />
              <span>标时段</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const ctxPara =
                  chapter.paragraphs.find((p) => p.id === selectionPopover.paragraphId)
                    ?.originalText || '';
                onAskAiForPassage(selectionPopover.text, 'define', ctxPara, {
                  paragraphId: selectionPopover.paragraphId,
                  quote: selectionPopover.text,
                });
                setSelectionPopover(null);
              }}
              className="px-2 py-1 rounded-xl hover:bg-white/15 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>AI 释义</span>
            </button>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(selectionPopover.text);
                setSelectionPopover(null);
              }}
              title="复制"
              className="p-1 rounded-lg hover:bg-white/15 text-slate-300"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setSelectionPopover(null)}
              className="p-1 rounded-lg hover:bg-white/15 text-slate-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Chapter Header */}
        <div className="mb-6 pb-5 border-b border-slate-100 dark:border-slate-800/70">
          <h1 className="text-2xl lg:text-[28px] font-bold font-classical text-slate-900 dark:text-slate-100 tracking-tight">
            {chapter.chapterTitle}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
            <span>〔{chapter.eraLabel}〕</span>
            <span aria-hidden="true">·</span>
            {isContentsView ? (
              <span>目录页 · 点击蓝色条目可跳转至对应章节</span>
            ) : (
              <>
                <span className="font-mono-num">共 {chapter.paragraphs.length} 段</span>
                <span aria-hidden="true">·</span>
                <span>划选词句即可批注，点击右侧批注卡片可显示定位引导线</span>
              </>
            )}
          </div>
        </div>

        {/* Standard EPUB-style In-Book CONTENTS Page */}
        {isContentsView ? (
          <nav
            aria-label="书内目录"
            className="max-w-2xl py-2 space-y-1 font-classical"
          >
            {chapter.paragraphs.map((p, pIdx) => {
              const rawText = (p.originalText || '').trim();
              if (!rawText) {
                if (p.images && p.images.length > 0) {
                  return (
                    <div key={p.id} className="my-3 space-y-2.5">
                      {p.images.map((img, iIdx) => (
                        <figure
                          key={iIdx}
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomImage(img);
                          }}
                          className="cursor-zoom-in rounded-xl overflow-hidden bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/60"
                        >
                          <img
                            src={img.src}
                            alt={img.alt || '插图'}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-auto max-h-[520px] object-contain mx-auto"
                          />
                        </figure>
                      ))}
                    </div>
                  );
                }
                return null;
              }

              // Skip duplicate top CONTENTS / 目录 heading already shown in page header
              if (
                pIdx <= 1 &&
                CONTENTS_PAGE_TITLE_RE.test(rawText) &&
                normalizeMatchTitle(rawText) === normalizeMatchTitle(chapter.chapterTitle)
              ) {
                return null;
              }

              // Heading title line inside the contents list (e.g. a secondary CONTENTS heading)
              if (CONTENTS_PAGE_TITLE_RE.test(rawText)) {
                return (
                  <h2
                    key={p.id}
                    className="pt-4 pb-2 text-xl font-bold text-slate-900 dark:text-slate-100 tracking-wide"
                  >
                    {rawText}
                  </h2>
                );
              }

              // Handle legacy already-imported books where "序章" and "第一话 「…」" were merged into one line
              const mergedLegacyMatch =
                !p.linkTarget && rawText.match(MERGED_LEGACY_TOC_LINE_RE);
              const displayItems = mergedLegacyMatch
                ? [
                    { text: mergedLegacyMatch[1], explicit: undefined },
                    { text: mergedLegacyMatch[2], explicit: undefined },
                  ]
                : [{ text: rawText, explicit: p.linkTarget }];

              return (
                <React.Fragment key={p.id}>
                  {displayItems.map((entry, eIdx) => {
                    const target = resolveTocEntryTarget(
                      entry.text,
                      entry.explicit,
                      book,
                      chapter.id
                    );

                    let level: 1 | 2 | 3 = 2;
                    if (contentsHierarchyStats.hasExplicitLevels && p.tocLevel) {
                      level = p.tocLevel;
                    } else if (contentsHierarchyStats.hasMajorAndMinor) {
                      if (CONTENTS_MAJOR_ENTRY_RE.test(entry.text)) level = 1;
                      else if (CONTENTS_MINOR_ENTRY_RE.test(entry.text)) level = 2;
                    } else if (p.tocLevel) {
                      level = p.tocLevel;
                    }

                    const sizeClass =
                      level === 1
                        ? prefs.fontSize === 'sm'
                          ? 'text-[17px] leading-[1.6] font-semibold'
                          : prefs.fontSize === 'lg'
                            ? 'text-[22px] leading-[1.6] font-semibold'
                            : 'text-[19px] leading-[1.6] font-semibold'
                        : prefs.fontSize === 'sm'
                          ? 'text-[15px] leading-[1.7]'
                          : prefs.fontSize === 'lg'
                            ? 'text-[19px] leading-[1.7]'
                            : 'text-[16.5px] leading-[1.7]';

                    const spacingClass =
                      level === 1
                        ? pIdx === 0 && eIdx === 0
                          ? 'pt-1 pb-1.5'
                          : 'pt-5 pb-1.5'
                        : level === 3
                          ? 'py-1 pl-6'
                          : 'py-1 pl-0.5';

                    return (
                      <div key={`${p.id}-${eIdx}`} className={spacingClass}>
                        {target ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigateToTarget(target);
                            }}
                            title={`跳转至：${entry.text}`}
                            className={`text-left whitespace-pre-wrap transition-colors cursor-pointer hover:underline underline-offset-4 ${sizeClass} text-blue-700 dark:text-blue-400 hover:text-blue-900 dark:hover:text-blue-300`}
                          >
                            {entry.text}
                          </button>
                        ) : (
                          <span
                            className={`block whitespace-pre-wrap ${sizeClass} ${
                              level === 1
                                ? 'text-slate-900 dark:text-slate-100'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {entry.text}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </nav>
        ) : (
        <>
        {/* Editorial Column Guide when side marginalia/translation column is active */}
        {chapterHasSideColumn && (
          <div className="hidden lg:grid lg:grid-cols-12 items-center mb-3 pb-2 border-b border-slate-100/90 dark:border-slate-800/60 text-[11px]">
            <div className="lg:col-span-7 lg:pr-7 font-classical tracking-widest text-slate-400 dark:text-slate-500">
              原文正文
            </div>
            <div className="lg:col-span-5 lg:pl-7 lg:border-l lg:border-slate-200/70 dark:lg:border-slate-800/80 font-sans tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
              <span>{chapterHasTranslations && prefs.showTranslation ? '白话译文与批注区' : '随文批注与笔记区'}</span>
              {focusedAnnId && (
                <span className="text-[11px] text-blue-600 dark:text-blue-400">
                  已连线定位来源
                </span>
              )}
            </div>
          </div>
        )}

        {/* Unified Paragraph-Paired Rows — each paragraph dynamically grows to match its fanned annotation stack */}
        <div>
          {(() => {
            const canMergeInlineSub = (subPara: ParagraphData) => {
              if (subPara.images && subPara.images.length > 0) return false;
              if (subPara.scholarNotes && subPara.scholarNotes.length > 0) return false;
              if ((annotationsByPara[subPara.id] || []).length > 0) return false;
              const subBm = bookmarksByPara[subPara.id];
              if (subBm && (subBm.isStarred || subBm.customTags.length > 0)) return false;
              if (userTranslationsByPara[subPara.id]?.content) return false;
              if (isMeaningfulTranslation(subPara.translation)) return false;
              if (editingTranslationParaId === subPara.id) return false;
              return true;
            };

            const inlineMergedSubByHeadIdx = new Map<number, number>();
            const inlineConsumedSubIndices = new Set<number>();

            for (let i = 0; i < chapter.paragraphs.length; i++) {
              if (inlineConsumedSubIndices.has(i)) continue;
              if (getHeadingParagraphRole(chapter, i, isContentsView) !== 'heading') continue;
              let nextIdx = i + 1;
              let hasIntermediateContent = false;
              while (nextIdx < chapter.paragraphs.length) {
                const mid = chapter.paragraphs[nextIdx];
                if ((mid?.originalText || '').trim()) break;
                if (
                  (mid.images && mid.images.length > 0) ||
                  (mid.scholarNotes && mid.scholarNotes.length > 0) ||
                  (annotationsByPara[mid.id] || []).length > 0
                ) {
                  hasIntermediateContent = true;
                  break;
                }
                nextIdx++;
              }
              if (
                !hasIntermediateContent &&
                nextIdx < chapter.paragraphs.length &&
                getHeadingParagraphRole(chapter, nextIdx, isContentsView) === 'subheading' &&
                canMergeInlineSub(chapter.paragraphs[nextIdx])
              ) {
                inlineMergedSubByHeadIdx.set(i, nextIdx);
                inlineConsumedSubIndices.add(nextIdx);
              }
            }

            return chapter.paragraphs.map((p, pIdx) => {
            if (inlineConsumedSubIndices.has(pIdx)) return null;
            const headingRole = getHeadingParagraphRole(chapter, pIdx, isContentsView);
            const isHeadingPara = headingRole === 'heading';
            const isSubHeadingPara = headingRole === 'subheading';
            const inlineSubIdx = inlineMergedSubByHeadIdx.get(pIdx);
            const inlineSubPara =
              inlineSubIdx !== undefined ? chapter.paragraphs[inlineSubIdx] : null;
            let nextNonEmptyIdx = pIdx + 1;
            while (nextNonEmptyIdx < chapter.paragraphs.length) {
              if ((chapter.paragraphs[nextNonEmptyIdx]?.originalText || '').trim()) break;
              nextNonEmptyIdx++;
            }
            const hasAttachedSubHeading =
              !inlineSubPara &&
              isHeadingPara &&
              nextNonEmptyIdx < chapter.paragraphs.length &&
              getHeadingParagraphRole(chapter, nextNonEmptyIdx, isContentsView) === 'subheading';
            const isLastPara =
              pIdx === chapter.paragraphs.length - 1 ||
              (inlineSubIdx !== undefined && inlineSubIdx === chapter.paragraphs.length - 1);
            const rowGapClass = isLastPara
              ? 'mb-0'
              : hasAttachedSubHeading
                ? 'mb-0'
                : chapterHasTranslations && prefs.showTranslation
                  ? 'mb-3'
                  : 'mb-2.5';
            const paraAnnotations = annotationsByPara[p.id] || [];
            const paraEntityMarks = entityMarksByPara[p.id] || [];
            const inlineSubEntityMarks = inlineSubPara
              ? entityMarksByPara[inlineSubPara.id] || []
              : [];
            const bookmark = bookmarksByPara[p.id];
            const isStarred = Boolean(bookmark?.isStarred);
            const customTags = bookmark?.customTags || [];
            const highlights = paraAnnotations.map((a) => ({
              id: a.id,
              quote: a.quote,
              color: a.color,
              isAi: Boolean(getAiAnnotationKind(a)),
            }));

            const inlineCommentIds = (p.segments || [])
              .filter((s) => s.type === 'comment' && s.commentId)
              .map((s) => s.commentId!);

            const visibleInlineComments = inlineCommentIds.filter(
              (cid) => expandedComments[`${p.id}__${cid}`] || prefs.showInlineNotes
            );

            const visibleScholarNotes = (p.scholarNotes || []).filter(
              (sn) => expandedScholarNotes[sn.id] || prefs.showInlineNotes
            );

            const builtinTranslation = isMeaningfulTranslation(p.translation) ? p.translation : '';
            const userTranslation = userTranslationsByPara[p.id];
            const isEditingTr = editingTranslationParaId === p.id;
            const showBuiltinOverride = Boolean(showBuiltinTrByPara[p.id]);
            const hasDisplayTranslation = Boolean(userTranslation?.content || builtinTranslation);
            const showDualColumn = isEditingTr || (prefs.showTranslation && hasDisplayTranslation);

            const hasSideNotes = paraAnnotations.length > 0 || visibleScholarNotes.length > 0;
            const hasSideItems = showDualColumn || hasSideNotes;

            const isTracedParagraph = Boolean(
              focusedEntityTarget && focusedParagraphId === p.id
            );

            const stackedSideEntries: StackedCardEntry[] = [
              ...visibleScholarNotes.map((sn) => {
                const isScholarFocused = focusedScholarId === sn.id;
                const isScholarDimmed = Boolean(
                  (focusedScholarId && !isScholarFocused) || focusedAnnId
                );
                const scholarPreview = stripMarkdownPreview(sn.content || '');
                const hasMoreScholar = Boolean(
                  sn.content && (scholarPreview.length > 22 || /\r?\n/.test(sn.content))
                );
                return {
                  key: `sn-${sn.id}`,
                  isFocused: isScholarFocused,
                  node: (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setFocusedAnnId(null);
                        setFocusedScholarId((prev) => (prev === sn.id ? null : sn.id));
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setViewedScholarNote({
                          note: sn,
                          paragraphText: p.originalText || '',
                          paragraphId: p.id,
                        });
                      }}
                      title="单击置顶查看，双击打开注释详情"
                      className={`group/card rounded-xl border bg-[#F8FAFC] dark:bg-slate-900 px-2.5 py-1.5 cursor-pointer transition-[border-color,box-shadow] duration-150 ${
                        isScholarFocused
                          ? 'border-amber-400/90 dark:border-amber-600 ring-[1.5px] ring-amber-400/70 shadow-lg'
                          : isScholarDimmed
                            ? 'border-slate-200/80 dark:border-slate-800/80 shadow-none hover:shadow-md'
                            : 'border-slate-200/90 dark:border-slate-700 shadow-[0_-1px_6px_rgba(15,23,42,0.04)] hover:shadow-md'
                      }`}
                    >
                      <div
                        className={`transition-opacity duration-150 ${
                          isScholarDimmed ? 'opacity-40 group-hover/card:opacity-95' : 'opacity-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 min-h-[19px] text-[11px] text-slate-500 dark:text-slate-400">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                            <span className="min-w-0 truncate font-semibold text-slate-700 dark:text-slate-200">
                              {sn.source} · {sn.title}
                            </span>
                            {sn.author && (
                              <span className="shrink-0 text-[10.5px] text-slate-400 font-normal">
                                {sn.author}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewedScholarNote({
                                note: sn,
                                paragraphText: p.originalText || '',
                                paragraphId: p.id,
                              });
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            title="查看注释详情"
                            className={`p-0.5 rounded-md text-slate-400 hover:text-amber-600 hover:bg-white/85 dark:hover:bg-slate-800 transition-opacity duration-150 shrink-0 ${
                              isScholarFocused ? 'opacity-100' : 'opacity-0 group-hover/card:opacity-100'
                            }`}
                          >
                            <Maximize2 className="w-3 h-3" />
                          </button>
                        </div>
                        {scholarPreview && (
                          <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
                            <p className="min-w-0 flex-1 truncate text-[12px] leading-[1.45] text-slate-600 dark:text-slate-300">
                              {scholarPreview}
                            </p>
                            {hasMoreScholar && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewedScholarNote({
                                    note: sn,
                                    paragraphText: p.originalText || '',
                                    paragraphId: p.id,
                                  });
                                }}
                                onDoubleClick={(e) => e.stopPropagation()}
                                className="shrink-0 inline-flex items-center gap-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-400 hover:underline"
                              >
                                <span>详情</span>
                                <ChevronRight className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                };
              }),
              ...paraAnnotations.map((ann) => ({
                key: `ann-${ann.id}`,
                isFocused: focusedAnnId === ann.id,
                node: renderAnnotationCard(ann, p.id, true),
              })),
            ];

            return (
              <article
                key={p.id}
                id={`para-${p.id}`}
                className={`group relative ${rowGapClass} ${
                  isSubHeadingPara
                    ? `mt-0 pt-0 ${hasSideNotes ? 'pb-3' : 'pb-1.5'}`
                    : hasAttachedSubHeading
                      ? 'pt-1.5 pb-0'
                      : hasSideNotes
                        ? 'pt-1.5 pb-3'
                        : 'py-1.5'
                } transition-colors`}
              >
                {/* Floating Hover Micro-Toolbar (zero vertical layout space, keeps all paragraphs uniform) */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`${
                    addingTagParaId === p.id
                      ? 'flex'
                      : 'hidden group-hover:flex group-focus-within:flex'
                  } items-center gap-1 absolute -top-3.5 ${
                    chapterHasSideColumn ? 'lg:right-[42%] right-0' : 'right-0'
                  } z-20 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-sm px-2 py-0.5 backdrop-blur-xs text-[11px]`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleBookmarkStar(book.id, chapter.id, p.id)}
                    title={isStarred ? '取消星标' : '星标收藏'}
                    className={`h-6 px-1.5 rounded-lg flex items-center gap-1 transition-colors ${
                      isStarred
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 font-medium'
                        : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${isStarred ? 'fill-current' : ''}`} />
                    <span>{isStarred ? '已收藏' : '收藏'}</span>
                  </button>

                  {addingTagParaId === p.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (newTagInput.trim()) {
                          onAddCustomTag(book.id, chapter.id, p.id, newTagInput.trim());
                        }
                        setNewTagInput('');
                        setAddingTagParaId(null);
                      }}
                      className="inline-flex items-center"
                    >
                      <input
                        autoFocus
                        type="text"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onBlur={() => setAddingTagParaId(null)}
                        placeholder="输入标签…"
                        className="w-20 h-6 px-2 rounded-lg border border-blue-400 bg-white dark:bg-slate-800 text-[11px] focus:outline-none"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingTagParaId(p.id)}
                      title="添加标签"
                      className="h-6 px-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-100/80 dark:hover:bg-slate-800 flex items-center gap-0.5 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>标签</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setComposer({
                        mode: 'create',
                        paragraphId: p.id,
                        quote: (p.originalText || '').slice(0, 60),
                        note: '',
                        color: 'blue',
                        tagsInput: p.topicTags[0] || '',
                      })
                    }
                    className="h-6 px-2 rounded-lg text-slate-500 hover:text-[#1D4ED8] hover:bg-slate-100/80 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors"
                  >
                    <MessageSquarePlus className="w-3 h-3" />
                    <span>批注</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openTranslationEditor(p)}
                    title={userTranslation ? '编辑本段自译文' : '在右侧为本段添加白话译文'}
                    className={`h-6 px-2 rounded-lg flex items-center gap-1 transition-colors ${
                      userTranslation
                        ? 'text-teal-700 dark:text-teal-300 bg-teal-50/80 dark:bg-teal-950/40 font-medium'
                        : 'text-slate-500 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Languages className="w-3 h-3" />
                    <span>{userTranslation ? '改译文' : '译文'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setEntityComposer(
                        createEmptyEntityDraft({
                          paragraphId: p.id,
                          category: 'person',
                          domainMode: guessBookDomainMode(book),
                        })
                      )
                    }
                    title="为本段人物或地点添加释义卡片"
                    className="h-6 px-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100/80 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors"
                  >
                    <User className="w-3 h-3 text-indigo-500" />
                    <span>标词条</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onAskAiForPassage(p.originalText || chapter.chapterTitle, 'deep', undefined, {
                        paragraphId: p.id,
                        quote: (p.originalText || chapter.chapterTitle).slice(0, 120),
                      })
                    }
                    className="h-6 px-2 rounded-lg text-slate-500 hover:text-[#1D4ED8] hover:bg-slate-100/80 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors"
                  >
                    <Sparkles className="w-3 h-3 text-[#2563EB]" />
                    <span>AI 精读</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `${p.originalText}\n——${book.title}·${chapter.chapterTitle}`
                      );
                      setCopiedParaId(p.id);
                      setTimeout(() => setCopiedParaId(null), 1500);
                    }}
                    title="复制本段"
                    className="h-6 w-6 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100/80 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
                  >
                    {copiedParaId === p.id ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>

                {/* Uniform Grid Across Entire Chapter — each paragraph and its own notes stay paired */}
                <div
                  className={`grid items-stretch ${
                    chapterHasSideColumn
                      ? 'grid-cols-1 lg:grid-cols-12'
                      : 'grid-cols-1 max-w-3xl'
                  }`}
                >
                  {/* LEFT ZONE: Classical Literary Serif Prose + EPUB Illustrations */}
                  <div
                    data-para-source={p.id}
                    onMouseUp={() => handleMouseUp(p.id)}
                    className={`font-classical text-slate-900 dark:text-slate-100 select-text ${fontSizeClass} ${
                      chapterHasSideColumn ? 'lg:col-span-7 lg:pr-7' : ''
                    }`}
                  >
                    {p.originalText && (
                      <p
                        className={`relative ${inlineSubPara ? 'whitespace-normal' : 'whitespace-pre-wrap'} ${
                          isHeadingPara
                            ? `${headingFontSizeClass} font-bold text-slate-950 dark:text-white tracking-wide mt-2 ${
                                hasAttachedSubHeading ? 'mb-0 pt-0.5 pb-1' : 'mb-1 py-0.5'
                              } pl-3 border-l-[3px] border-blue-600/85 dark:border-blue-400/85`
                            : isSubHeadingPara
                              ? `${headingFontSizeClass} font-bold text-slate-900 dark:text-slate-100 tracking-wide mt-0 mb-1 pt-0 pb-0.5 pl-3 border-l-[3px] border-blue-600/85 dark:border-blue-400/85`
                              : /^[　\u3000]{2}/.test(p.originalText)
                                ? ''
                                : 'indent-[2em]'
                        }`}
                      >
                        {isStarred && (
                          <span
                            title="已星标收藏"
                            className="inline-flex items-center mr-1.5 align-middle select-none indent-0"
                          >
                            <Star className="w-3 h-3 text-amber-500 fill-current" />
                          </span>
                        )}
                        {renderSegments(
                          p,
                          highlights,
                          paraEntityMarks,
                          isTracedParagraph ? (focusedEntityTarget ?? null) : null
                        )}
                        {inlineSubPara && (
                          <span id={`para-${inlineSubPara.id}`} data-para-source={inlineSubPara.id}>
                            {' '}
                            {renderSegments(
                              inlineSubPara,
                              [],
                              inlineSubEntityMarks,
                              focusedEntityTarget && focusedParagraphId === inlineSubPara.id
                                ? focusedEntityTarget
                                : null
                            )}
                          </span>
                        )}
                      </p>
                    )}

                    {/* Subtle inline custom tags & scholar note triggers only when explicitly added */}
                    {(customTags.length > 0 || (p.scholarNotes && p.scholarNotes.length > 0)) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px]">
                        {customTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50/75 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                          >
                            <span>#{tag}</span>
                            <button
                              type="button"
                              onClick={() => onRemoveCustomTag(book.id, chapter.id, p.id, tag)}
                              className="hover:text-rose-500"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}

                        {p.scholarNotes &&
                          p.scholarNotes.map((sn) => {
                            const isOpen = expandedScholarNotes[sn.id] || prefs.showInlineNotes;
                            return (
                              <button
                                key={sn.id}
                                type="button"
                                onClick={() =>
                                  setExpandedScholarNotes((prev) => ({
                                    ...prev,
                                    [sn.id]: !isOpen,
                                  }))
                                }
                                className={`px-2 py-0.5 rounded-lg transition-colors ${
                                  isOpen
                                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium'
                                    : 'text-blue-600 dark:text-blue-400 hover:underline'
                                }`}
                              >
                                {sn.source}
                              </button>
                            );
                          })}
                      </div>
                    )}

                    {/* EPUB / Book Illustrations */}
                    {p.images && p.images.length > 0 && (
                      <div className="my-3 space-y-2.5">
                        {p.images.map((img, iIdx) => (
                          <figure
                            key={iIdx}
                            onClick={(e) => {
                              e.stopPropagation();
                              setZoomImage(img);
                            }}
                            className="rounded-2xl overflow-hidden border border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 p-2 cursor-zoom-in hover:border-blue-300 transition-colors"
                          >
                            <img
                              src={img.src}
                              alt={img.alt || '书籍插图'}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="max-h-[460px] w-auto mx-auto rounded-xl object-contain"
                            />
                            {img.alt && (
                              <figcaption className="mt-1.5 text-center text-xs font-sans text-slate-400">
                                {img.alt}
                              </figcaption>
                            )}
                          </figure>
                        ))}
                      </div>
                    )}

                    {/* Expanded Inline Comments */}
                    {visibleInlineComments.length > 0 && (
                      <div className="mt-2.5 space-y-1.5 font-sans">
                        {visibleInlineComments.map((cid) => {
                          const c = book.inlineComments[cid];
                          if (!c) return null;
                          return (
                            <div
                              key={cid}
                              className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/40 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                            >
                              <span className="font-semibold text-blue-700 dark:text-blue-400 mr-1.5">
                                〔{c.author}〕
                              </span>
                              <span>{c.content}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* RIGHT ZONE: Paired translation & fanned annotation stack for THIS paragraph */}
                  {chapterHasSideColumn && (
                    <div
                      data-para-side={p.id}
                      className={`lg:col-span-5 lg:pl-7 lg:border-l lg:border-slate-200/70 dark:lg:border-slate-800/80 font-sans ${
                        hasSideItems ? 'mt-2.5 lg:mt-0 space-y-2' : ''
                      }`}
                    >
                      {isEditingTr ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-xl border border-teal-300/90 dark:border-teal-700 bg-teal-50/60 dark:bg-teal-950/30 p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-300">
                              <Languages className="w-3 h-3" />
                              <span>{userTranslation ? '编辑本段译文' : '添加本段译文'}</span>
                            </span>
                            <span className="text-[10px] text-slate-400">Ctrl/⌘ + Enter 保存</span>
                          </div>
                          <textarea
                            autoFocus
                            rows={3}
                            value={translationDraft}
                            onChange={(e) => setTranslationDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveTranslationDraft(p.id);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingTranslationParaId(null);
                                setTranslationDraft('');
                              }
                            }}
                            placeholder="在这里输入这段的白话译文或释译…"
                            className="w-full rounded-lg border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                          />
                          <div className="flex items-center justify-between gap-2">
                            {userTranslation ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  setEditingTranslationParaId(null);
                                  setTranslationDraft('');
                                  await onDeleteParagraphTranslation(book.id, chapter.id, p.id);
                                }}
                                className="px-2 py-1 rounded-lg text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{builtinTranslation ? '恢复原译' : '删除译文'}</span>
                              </button>
                            ) : (
                              <div />
                            )}
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTranslationParaId(null);
                                  setTranslationDraft('');
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-50"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                disabled={savingTranslation}
                                onClick={() => void handleSaveTranslationDraft(p.id)}
                                className="px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-[11px] font-medium transition-colors"
                              >
                                {savingTranslation ? '保存中…' : '保存译文'}
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        showDualColumn && (
                          <div className="group/tr relative space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              {userTranslation ? (
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-teal-700 dark:text-teal-300">
                                  <Languages className="w-3 h-3" />
                                  <span>自译</span>
                                </span>
                              ) : (
                                <span />
                              )}
                              <div className="flex items-center gap-1 opacity-0 group-hover/tr:opacity-100 focus-within:opacity-100 transition-opacity">
                                {userTranslation && builtinTranslation && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowBuiltinTrByPara((prev) => ({
                                        ...prev,
                                        [p.id]: !prev[p.id],
                                      }));
                                    }}
                                    className="px-1.5 py-0.5 rounded-md text-[10.5px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                  >
                                    {showBuiltinOverride ? '收起原译' : '查看原译'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openTranslationEditor(p);
                                  }}
                                  title={userTranslation ? '编辑自译文' : '修订/重写本段译文'}
                                  className="p-0.5 rounded-md text-slate-400 hover:text-teal-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            <div
                              onMouseUp={() => handleMouseUp(p.id)}
                              className={`text-slate-600 dark:text-slate-300 select-text whitespace-pre-wrap ${translationFontClass}`}
                            >
                              {userTranslation?.content || builtinTranslation}
                            </div>
                            {userTranslation && builtinTranslation && showBuiltinOverride && (
                              <div className="mt-1 rounded-lg bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70 px-2.5 py-1.5 text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                <span className="font-medium text-slate-600 dark:text-slate-300 mr-1">
                                  原书译文：
                                </span>
                                {builtinTranslation}
                              </div>
                            )}
                          </div>
                        )
                      )}

                      {stackedSideEntries.length > 0 && (
                        <ParagraphCardStack items={stackedSideEntries} />
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          });
          })()}
        </div>
        </>
        )}

        {/* Bottom Chapter Pagination */}
        <div className="mt-10 pt-6 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          {prevChapter ? (
            <button
              type="button"
              onClick={() => onSelectChapter(book.id, prevChapter.id)}
              className="px-4 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:border-blue-400 hover:bg-[#EEF4FF]/60 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-blue-600" />
              <span>上一篇：{prevChapter.chapterTitle}</span>
            </button>
          ) : (
            <div />
          )}

          {nextChapter ? (
            <button
              type="button"
              onClick={() => onSelectChapter(book.id, nextChapter.id)}
              className="px-4 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 hover:border-blue-400 hover:bg-[#EEF4FF]/60 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <span>下一篇：{nextChapter.chapterTitle}</span>
              <ChevronRight className="w-4 h-4 text-blue-600" />
            </button>
          ) : (
            <div />
          )}
        </div>
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {zoomImage && (
        <div
          onClick={() => setZoomImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-6 cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-3">
            <img
              src={zoomImage.src}
              alt={zoomImage.alt || '插图放大预览'}
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-auto rounded-2xl shadow-2xl object-contain bg-white"
            />
            {zoomImage.alt && (
              <p className="text-xs text-slate-200">{zoomImage.alt}</p>
            )}
          </div>
        </div>
      )}

      {/* Entity Detail Modal (Compact Editorial Card) */}
      {viewedEntity && (
        <div
          onClick={() => setViewedEntity(null)}
          className="fixed inset-0 z-50 bg-slate-950/30 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          {(() => {
            const isUser = viewedEntity.source === 'user';
            const liveUserMark = isUser
              ? entityMarks.find((m) => m.id === viewedEntity.mark.id) || viewedEntity.mark
              : null;
            const builtinEntity = viewedEntity.source === 'builtin' ? viewedEntity.entity : null;
            const category: EntityCategory = liveUserMark
              ? liveUserMark.category
              : builtinEntity?.category || 'person';
            const isPlace = category === 'place';
            const isTerm = category === 'term';
            const isPeriod = category === 'period';
            const domainMode: EntityDomainMode = liveUserMark
              ? normalizeDomainMode(liveUserMark.domainMode)
              : 'classic';
            const name = liveUserMark ? liveUserMark.name : builtinEntity?.name || '';
            const subLabel = liveUserMark
              ? isPlace || isTerm || isPeriod
                ? liveUserMark.subLabel
                : getPersonStatusNote(liveUserMark)
              : builtinEntity?.eraOrDates;
            const role = liveUserMark ? liveUserMark.role : builtinEntity?.role || '';
            const bio = liveUserMark ? liveUserMark.bio : builtinEntity?.bio || '';
            const calLabel = liveUserMark
              ? formatCalendarLabel(liveUserMark.calendar, liveUserMark.calendarDetail)
              : '';
            const courtesyName = liveUserMark ? liveUserMark.courtesyName : '';
            const appliedToBook = liveUserMark ? isEntityAppliedToBook(liveUserMark) : false;
            const birthText = liveUserMark
              ? formatLifeDate(
                  liveUserMark.birthYear,
                  liveUserMark.birthMonth,
                  liveUserMark.birthDay,
                  liveUserMark.birthEra,
                  liveUserMark.calendar
                )
              : '';
            const deathText = liveUserMark
              ? formatLifeDate(
                  liveUserMark.deathYear,
                  liveUserMark.deathMonth,
                  liveUserMark.deathDay,
                  liveUserMark.deathEra,
                  liveUserMark.calendar
                )
              : '';

            const experiences = liveUserMark?.experiences || [];
            const relations = liveUserMark?.relations || [];
            const placeChanges = liveUserMark?.placeChanges || [];
            const placeAffiliations = liveUserMark?.placeAffiliations || [];
            const hasStructuredSection =
              (!isPlace && !isTerm && !isPeriod && (experiences.length > 0 || relations.length > 0)) ||
              (isPlace && (placeChanges.length > 0 || placeAffiliations.length > 0));

            const findLinkedEntity = (targetName: string, preferredCat: EntityCategory) => {
              const t = targetName.trim();
              if (!t) return null;
              const userMatch =
                entityMarks.find(
                  (m) => m.bookId === book.id && m.name.trim() === t && m.category === preferredCat
                ) ||
                entityMarks.find((m) => m.bookId === book.id && m.name.trim() === t) ||
                entityMarks.find((m) => m.name.trim() === t);
              if (userMatch) return { source: 'user' as const, mark: userMatch };
              const builtinMatch = Object.values(book.entities).find((e) => e.name.trim() === t);
              if (builtinMatch) return { source: 'builtin' as const, entity: builtinMatch };
              return null;
            };

            return (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`${hasStructuredSection ? 'max-w-lg' : 'max-w-sm'} w-full max-h-[86vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-4 gap-3`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        isPlace
                          ? 'bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400'
                          : isTerm
                            ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400'
                            : isPeriod
                              ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400'
                              : isUser
                                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isPlace ? (
                        <MapPin className="w-3.5 h-3.5" />
                      ) : isTerm ? (
                        <Tag className="w-3.5 h-3.5" />
                      ) : isPeriod ? (
                        <Hourglass className="w-3.5 h-3.5" />
                      ) : (
                        <User className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium flex flex-wrap items-center gap-1 text-slate-400 dark:text-slate-500">
                        <span
                          className={
                            isPlace
                              ? 'text-orange-600 dark:text-orange-400'
                              : isTerm
                                ? 'text-teal-600 dark:text-teal-400'
                                : isPeriod
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : isUser
                                    ? 'text-indigo-600 dark:text-indigo-400'
                                    : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {isPlace ? '地点' : isTerm ? '专有名词' : isPeriod ? '时段' : isUser ? '人物' : '典籍人物'}
                        </span>
                        {isUser && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{domainMode === 'fiction' ? '小说' : '古籍'}</span>
                          </>
                        )}
                        {calLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{calLabel}</span>
                          </>
                        )}
                        {subLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums font-mono-num">{subLabel}</span>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-baseline gap-1.5 mt-0.5">
                        <h3 className="text-base font-bold font-classical text-slate-900 dark:text-slate-100 leading-snug">
                          {name}
                        </h3>
                        {courtesyName && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {courtesyName}
                          </span>
                        )}
                      </div>
                      {role && (
                        <p
                          className={`text-xs font-medium mt-0.5 ${
                            isPlace
                              ? 'text-orange-700 dark:text-orange-400'
                              : isTerm
                                ? 'text-teal-700 dark:text-teal-400'
                                : isPeriod
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {role}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewedEntity(null)}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {!isPlace && !isTerm && !isPeriod && (birthText || deathText) && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 text-[11px] tabular-nums font-mono-num text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    {calLabel && (
                      <span className="font-sans font-medium text-indigo-600 dark:text-indigo-400">
                        {calLabel}
                      </span>
                    )}
                    {birthText && <span>生于：{birthText}</span>}
                    {deathText && <span>逝于：{deathText}</span>}
                  </div>
                )}

                <div className="space-y-3 overflow-y-auto pr-1 min-h-0">
                  {bio ? (
                    <MarkdownContent
                      content={bio}
                      size="sm"
                      className="text-slate-600 dark:text-slate-300"
                    />
                  ) : !hasStructuredSection ? (
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isPlace || isTerm || isPeriod ? '暂无详细备注，可点击编辑或让 AI 考证。' : '暂无详细备注，可点击编辑或让 AI 考据。'}
                    </p>
                  ) : null}

                  {/* Person: Experiences Table */}
                  {!isPlace && !isTerm && !isPeriod && experiences.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        人物经历表（{experiences.length}）
                      </div>
                      <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 max-h-56 overflow-y-auto">
                        <table className="w-full table-fixed text-left border-collapse text-[11.5px]">
                          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            <tr>
                              <th className="w-[22%] py-1.5 px-2.5 font-medium whitespace-nowrap">时间</th>
                              <th className="w-[28%] py-1.5 px-2.5 font-medium whitespace-nowrap">地点</th>
                              <th className="w-[50%] py-1.5 px-2.5 font-medium whitespace-nowrap">经历</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {experiences.map((row, idx) => {
                              const linkedPlace = row.place
                                ? findLinkedEntity(row.place, 'place')
                                : undefined;
                              const linkedPeriod = row.time
                                ? findLinkedEntity(row.time, 'period')
                                : undefined;
                              return (
                                <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                                  <td className="py-2 px-2.5 align-top text-slate-600 dark:text-slate-300 tabular-nums font-mono-num break-words">
                                    {row.time ? (
                                      linkedPeriod ? (
                                        <button
                                          type="button"
                                          onClick={() => setViewedEntity(linkedPeriod)}
                                          className="text-left text-sky-600 dark:text-sky-400 hover:underline font-medium"
                                        >
                                          {row.time}
                                        </button>
                                      ) : (
                                        row.time
                                      )
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2.5 align-top break-words">
                                    {row.place ? (
                                      linkedPlace ? (
                                        <button
                                          type="button"
                                          onClick={() => setViewedEntity(linkedPlace)}
                                          className="text-left text-orange-600 dark:text-orange-400 hover:underline font-medium"
                                        >
                                          {row.place}
                                        </button>
                                      ) : (
                                        <span className="text-orange-600/85 dark:text-orange-400/85">
                                          {row.place}
                                        </span>
                                      )
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2.5 align-top text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                                    {row.event || <span className="text-slate-300 dark:text-slate-600">—</span>}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Person: Relations */}
                  {!isPlace && !isTerm && !isPeriod && relations.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        人物关系（{relations.length}）
                      </div>
                      <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                        {relations.map((rel, idx) => {
                          const linked = findLinkedEntity(rel.target, 'person');
                          return (
                            <div
                              key={idx}
                              className="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 px-2.5 py-1.5 text-[11.5px] flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
                            >
                              {rel.type && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[10.5px] font-medium shrink-0">
                                  {rel.type}
                                </span>
                              )}
                              {linked ? (
                                <button
                                  type="button"
                                  onClick={() => setViewedEntity(linked)}
                                  className="font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                                >
                                  {rel.target}
                                </button>
                              ) : (
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                  {rel.target || '—'}
                                </span>
                              )}
                              {rel.note && (
                                <span className="text-slate-500 dark:text-slate-400 leading-snug">
                                  {rel.note}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Place: Affiliations */}
                  {isPlace && placeAffiliations.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        隶属关系（{placeAffiliations.length}）
                      </div>
                      <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                        {placeAffiliations.map((aff, idx) => {
                          const linked = findLinkedEntity(aff.parent, 'place');
                          return (
                            <div
                              key={idx}
                              className="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 px-2.5 py-1.5 text-[11.5px] flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
                            >
                              <span className="text-[10.5px] text-orange-600 dark:text-orange-400 font-medium shrink-0">
                                隶属
                              </span>
                              {linked ? (
                                <button
                                  type="button"
                                  onClick={() => setViewedEntity(linked)}
                                  className="font-semibold text-orange-700 dark:text-orange-300 hover:underline"
                                >
                                  {aff.parent}
                                </button>
                              ) : (
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                  {aff.parent || '—'}
                                </span>
                              )}
                              {aff.period && (
                                <span className="text-[10.5px] text-slate-400 tabular-nums font-mono-num">
                                  {aff.period}
                                </span>
                              )}
                              {aff.note && (
                                <span className="text-slate-500 dark:text-slate-400 leading-snug">
                                  {aff.note}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Place: Historical Changes Table */}
                  {isPlace && placeChanges.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        地点变迁表（{placeChanges.length}）
                      </div>
                      <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 max-h-56 overflow-y-auto">
                        <table className="w-full table-fixed text-left border-collapse text-[11.5px]">
                          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            <tr>
                              <th className="w-[22%] py-1.5 px-2.5 font-medium whitespace-nowrap">时期</th>
                              <th className="w-[28%] py-1.5 px-2.5 font-medium whitespace-nowrap">名称 / 建制</th>
                              <th className="w-[50%] py-1.5 px-2.5 font-medium whitespace-nowrap">变迁</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {placeChanges.map((row, idx) => {
                              const linkedPlace = row.nameOrStatus
                                ? findLinkedEntity(row.nameOrStatus, 'place')
                                : undefined;
                              const linkedPeriod = row.time
                                ? findLinkedEntity(row.time, 'period')
                                : undefined;
                              return (
                                <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                                  <td className="py-2 px-2.5 align-top text-slate-600 dark:text-slate-300 tabular-nums font-mono-num break-words">
                                    {row.time ? (
                                      linkedPeriod ? (
                                        <button
                                          type="button"
                                          onClick={() => setViewedEntity(linkedPeriod)}
                                          className="text-left text-sky-600 dark:text-sky-400 hover:underline font-medium"
                                        >
                                          {row.time}
                                        </button>
                                      ) : (
                                        row.time
                                      )
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2.5 align-top break-words">
                                    {row.nameOrStatus ? (
                                      linkedPlace ? (
                                        <button
                                          type="button"
                                          onClick={() => setViewedEntity(linkedPlace)}
                                          className="text-left text-orange-600 dark:text-orange-400 hover:underline font-medium"
                                        >
                                          {row.nameOrStatus}
                                        </button>
                                      ) : (
                                        <span className="text-orange-600/85 dark:text-orange-400/85">
                                          {row.nameOrStatus}
                                        </span>
                                      )
                                    ) : (
                                      <span className="text-slate-300 dark:text-slate-600">—</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2.5 align-top text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                                    {row.event || <span className="text-slate-300 dark:text-slate-600">—</span>}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  {liveUserMark ? (
                    <div className="flex items-center gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={async () => {
                          const nextVal = !appliedToBook;
                          await onUpdateEntityMark(liveUserMark.id, {
                            category: liveUserMark.category,
                            domainMode: liveUserMark.domainMode,
                            name: liveUserMark.name,
                            subLabel: liveUserMark.subLabel,
                            role: liveUserMark.role,
                            bio: liveUserMark.bio,
                            calendar: liveUserMark.calendar,
                            calendarDetail: liveUserMark.calendarDetail,
                            birthEra: liveUserMark.birthEra,
                            birthYear: liveUserMark.birthYear,
                            birthMonth: liveUserMark.birthMonth,
                            birthDay: liveUserMark.birthDay,
                            deathEra: liveUserMark.deathEra,
                            deathYear: liveUserMark.deathYear,
                            deathMonth: liveUserMark.deathMonth,
                            deathDay: liveUserMark.deathDay,
                            courtesyName: liveUserMark.courtesyName,
                            applyToBook: nextVal,
                          });
                          setViewedEntity({
                            source: 'user',
                            mark: { ...liveUserMark, applyToBook: nextVal },
                          });
                        }}
                        title={
                          appliedToBook
                            ? '当前全书自动标记同名文本，点击切换为仅当前段落'
                            : '当前仅标记源段落，点击切换为标记到全文'
                        }
                        className={`px-2 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
                          appliedToBook
                            ? 'border-blue-200 dark:border-blue-800 bg-blue-50/80 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>{appliedToBook ? '全书标记' : '仅本段'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setViewedEntity(null);
                          setEntityComposer(draftFromUserEntityMark(liveUserMark));
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1 transition-colors"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>编辑</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const id = liveUserMark.id;
                          setViewedEntity(null);
                          await onDeleteEntityMark(id);
                        }}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>删除</span>
                      </button>
                    </div>
                  ) : (
                    <div />
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const targetParaId =
                        viewedEntity.source === 'user'
                          ? viewedEntity.mark.paragraphId
                          : chapter.paragraphs.find((para) =>
                              (para.originalText || '').includes(name)
                            )?.id;
                      setViewedEntity(null);
                      onAskAiForPassage(
                        isPlace
                          ? `请结合《${book.title}·${chapter.chapterTitle}》背景，考证地点「${name}」的设定/地望与相关剧情或沿革。`
                          : isTerm
                            ? `请结合《${book.title}·${chapter.chapterTitle}》背景，考证专有名词「${name}」的释义、渊源与相关设定。`
                            : isPeriod
                              ? `请结合《${book.title}·${chapter.chapterTitle}》背景，考证时段「${name}」的起止跨度、所属朝代或纪元及主要事件。`
                              : `请结合《${book.title}·${chapter.chapterTitle}》背景，深度介绍「${name}」的生平设定、人物关系与作用。`,
                        'glossary',
                        undefined,
                        targetParaId ? { paragraphId: targetParaId, quote: name } : undefined
                      );
                    }}
                    className={`px-3 py-1.5 rounded-lg text-white text-xs font-medium flex items-center gap-1 transition-colors ${
                      isPlace
                        ? 'bg-orange-600 hover:bg-orange-700'
                        : isTerm
                          ? 'bg-teal-600 hover:bg-teal-700'
                          : isPeriod
                            ? 'bg-sky-600 hover:bg-sky-700'
                            : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isPlace || isTerm || isPeriod ? 'AI 考证' : 'AI 考据'}</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Entity Mark Composer Modal (Create / Edit Person or Place) */}
      <EntityComposerModal
        draft={entityComposer}
        onChange={setEntityComposer}
        onClose={() => setEntityComposer(null)}
        onSave={handleSaveEntityComposer}
        bookTitle={book.title}
        chapterTitle={chapter.chapterTitle}
        contextText={
          entityComposer
            ? chapter.paragraphs.find((p) => p.id === entityComposer.paragraphId)?.originalText || ''
            : ''
        }
        personSuggestions={composerPersonSuggestions}
        placeSuggestions={composerPlaceSuggestions}
        relationTypeSuggestions={composerRelationTypeSuggestions}
        periodSuggestions={composerPeriodSuggestions}
      />

      {/* Annotation Composer Modal */}
      {composer && (
        <div
          onClick={() => setComposer(null)}
          className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveComposer}
            className="max-w-lg w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {composer.mode === 'edit' ? '编辑读书批注' : '添加读书批注'}
              </h3>
              <button
                type="button"
                onClick={() => setComposer(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                摘录词句
              </label>
              <textarea
                rows={2}
                required
                value={composer.quote}
                onChange={(e) => setComposer({ ...composer, quote: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                批注色标
              </label>
              <div className="flex items-center gap-2">
                {(['amber', 'blue', 'emerald', 'rose'] as HighlightColor[]).map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setComposer({ ...composer, color })}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                      composer.color === color
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`w-3 h-3 rounded-full ${COLOR_STYLES[color].dot}`} />
                    <span>{COLOR_STYLES[color].label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                批注心得
              </label>
              <textarea
                rows={4}
                value={composer.note}
                onChange={(e) => setComposer({ ...composer, note: e.target.value })}
                placeholder="写下你的感悟、考据或疑问…"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                批注标签（空格或逗号分隔）
              </label>
              <input
                type="text"
                value={composer.tagsInput}
                onChange={(e) => setComposer({ ...composer, tagsInput: e.target.value })}
                placeholder="例如：名分制度 历史启示"
                className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setComposer(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-sm transition-colors"
              >
                保存批注
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Annotation Full Detail Modal */}
      {viewedAnnotation && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewedAnnotation(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            {(() => {
              const modalStyle = getAnnotationVisualStyle(viewedAnnotation);
              const modalTags = modalStyle.isAi
                ? viewedAnnotation.tags.filter((t) => t !== 'AI释义' && t !== 'AI札记')
                : viewedAnnotation.tags;
              return (
                <>
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {modalStyle.isAi ? (
                        <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                      ) : (
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${modalStyle.dot}`}
                        />
                      )}
                      <span className={`text-sm font-semibold ${modalStyle.badge}`}>
                        {modalStyle.isAi ? `${modalStyle.title}详情` : '批注详情'}
                      </span>
                      {modalTags.length > 0 && (
                        <span className="text-xs text-slate-400 truncate">
                          · {modalTags.join(' · ')}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewedAnnotation(null)}
                      title="关闭"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                    {viewedAnnotation.quote && (
                      <div
                        className={`border-l-2 pl-3.5 py-2 rounded-r-xl bg-slate-50 dark:bg-slate-800/60 font-classical text-[13.5px] text-slate-700 dark:text-slate-200 leading-relaxed ${modalStyle.quoteBorder}`}
                      >
                        “{viewedAnnotation.quote}”
                      </div>
                    )}

              {viewedAnnotation.note ? (
                <div className="font-sans">
                  <MarkdownContent
                    content={viewedAnnotation.note}
                    size="sm"
                    className="text-slate-800 dark:text-slate-100"
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">暂无文字批注心得</p>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                {viewedAnnotation.note && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(viewedAnnotation.note);
                      setCopiedAnnId(viewedAnnotation.id);
                      setTimeout(() => setCopiedAnnId(null), 1600);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors"
                  >
                    {copiedAnnId === viewedAnnotation.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>复制全文</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = viewedAnnotation;
                    setViewedAnnotation(null);
                    setComposer({
                      mode: 'edit',
                      annotationId: target.id,
                      paragraphId: target.paragraphId,
                      quote: target.quote,
                      note: target.note,
                      color: target.color,
                      tagsInput: target.tags.join(' '),
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 hover:border-blue-300 flex items-center gap-1.5 transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>编辑</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAnnotation(viewedAnnotation.id);
                    setViewedAnnotation(null);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-500 hover:text-rose-600 hover:border-rose-300 flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>删除</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setViewedAnnotation(null)}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
              >
                关闭
              </button>
            </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
      {/* Scholar Note Full Detail Modal */}
      {viewedScholarNote && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewedScholarNote(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {viewedScholarNote.note.source} · {viewedScholarNote.note.title}
                </span>
                {viewedScholarNote.note.author && (
                  <span className="text-xs text-slate-400">
                    {viewedScholarNote.note.author}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewedScholarNote(null)}
                title="关闭"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {viewedScholarNote.paragraphText && (
                <div className="border-l-2 border-amber-400/80 dark:border-amber-600 pl-3.5 py-2 rounded-r-xl bg-amber-50/50 dark:bg-amber-950/25 font-classical text-[13.5px] text-slate-700 dark:text-slate-200 leading-relaxed line-clamp-4">
                  {viewedScholarNote.paragraphText}
                </div>
              )}
              <div className="font-sans text-[14px] text-slate-800 dark:text-slate-100 leading-[1.85] whitespace-pre-wrap">
                {viewedScholarNote.note.content}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `${viewedScholarNote.note.source} · ${viewedScholarNote.note.title}（${viewedScholarNote.note.author}）\n${viewedScholarNote.note.content}`
                  );
                  setCopiedScholarId(viewedScholarNote.note.id);
                  setTimeout(() => setCopiedScholarId(null), 1600);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-1.5 transition-colors"
              >
                {copiedScholarId === viewedScholarNote.note.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>已复制</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>复制注释</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setViewedScholarNote(null)}
                className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition-colors"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
