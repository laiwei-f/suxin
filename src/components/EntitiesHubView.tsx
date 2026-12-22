import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowUpRight,
  BookOpen,
  Hourglass,
  Download,
  Edit3,
  GitFork,
  MapPin,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import { stripMarkdownPreview } from './MarkdownContent';
import {
  ENTITY_CALENDARS,
  extractLifeSortYears,
  formatCalendarLabel,
  formatLifeDate,
  getPersonStatusNote,
  hasAnyLifeDate,
  isEntityAppliedToBook,
  normalizeCalendar,
  normalizeDomainMode,
} from '../lib/entityUtils';
import {
  BookData,
  EntityCalendar,
  EntityCategory,
  EntityDomainMode,
  EntityExperienceItem,
  EntityPlaceAffiliationItem,
  EntityPlaceChangeItem,
  EntityRelationItem,
  UserEntityMark,
} from '../types/reader';
import {
  draftFromUserEntityMark,
  EntityComposerDraft,
  EntityComposerModal,
} from './EntityComposerModal';

type SourceFilter = 'all' | 'user' | 'builtin';
type CategoryFilter = 'all' | EntityCategory;
type DomainFilter = 'all' | EntityDomainMode;
type CalendarFilter = 'all' | 'unset' | Exclude<EntityCalendar, ''>;
type CompletenessFilter = 'all' | 'has_info' | 'full_month_day' | 'missing_info';
type SortField = 'updatedAt' | 'birthYear' | 'deathYear' | 'name' | 'category' | 'book';
type SortDir = 'asc' | 'desc';

interface UnifiedEntityRecord {
  key: string;
  id: string;
  source: 'user' | 'builtin';
  category: EntityCategory;
  domainMode: EntityDomainMode;
  name: string;
  subLabel: string;
  role: string;
  bio: string;
  calendar: EntityCalendar;
  calendarDetail: string;
  birthEra: string;
  birthYear: string;
  birthMonth: string;
  birthDay: string;
  deathEra: string;
  deathYear: string;
  deathMonth: string;
  deathDay: string;
  courtesyName: string;
  birthSortYear: number | null;
  deathSortYear: number | null;
  bookId: string;
  bookTitle: string;
  bookOrder: number;
  chapterId: string;
  chapterTitle: string;
  paragraphId: string;
  paraIndexLabel: string;
  updatedAtMs: number;
  experiences: EntityExperienceItem[];
  relations: EntityRelationItem[];
  placeChanges: EntityPlaceChangeItem[];
  placeAffiliations: EntityPlaceAffiliationItem[];
  rawMark?: UserEntityMark;
}

interface EntitiesHubViewProps {
  books: BookData[];
  entityMarks: UserEntityMark[];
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
  onJumpToParagraph: (
    bookId: string,
    chapterId: string,
    paragraphId: string,
    entityTarget?: { id: string; name: string; category: EntityCategory }
  ) => void;
  onOpenMindMap: () => void;
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  dir: SortDir
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir === 'asc' ? a - b : b - a;
}

export const EntitiesHubView: React.FC<EntitiesHubViewProps> = ({
  books,
  entityMarks,
  onUpdateEntityMark,
  onDeleteEntityMark,
  onJumpToParagraph,
  onOpenMindMap,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [domainFilter, setDomainFilter] = useState<DomainFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [bookFilter, setBookFilter] = useState<string>('all');
  const [calendarFilter, setCalendarFilter] = useState<CalendarFilter>('all');
  const [completenessFilter, setCompletenessFilter] = useState<CompletenessFilter>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  const [sortBy, setSortBy] = useState<SortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const [editingDraft, setEditingDraft] = useState<EntityComposerDraft | null>(null);

  const bookMetaMap = useMemo(() => {
    const map = new Map<string, { book: BookData; order: number }>();
    books.forEach((b, idx) => map.set(b.id, { book: b, order: idx }));
    return map;
  }, [books]);

  const allRecords = useMemo<UnifiedEntityRecord[]>(() => {
    const list: UnifiedEntityRecord[] = [];

    for (const mark of entityMarks) {
      const meta = bookMetaMap.get(mark.bookId);
      const book = meta?.book;
      const chapter = book?.chapters.find((c) => c.id === mark.chapterId);
      const para = chapter?.paragraphs.find((p) => p.id === mark.paragraphId);
      const { birthSortYear, deathSortYear } = extractLifeSortYears({
        birthEra: mark.birthEra,
        birthYear: mark.birthYear,
        deathEra: mark.deathEra,
        deathYear: mark.deathYear,
        subLabel: mark.subLabel,
      });

      list.push({
        key: `user-${mark.id}`,
        id: mark.id,
        source: 'user',
        category: mark.category,
        domainMode: normalizeDomainMode(mark.domainMode),
        name: mark.name,
        subLabel: mark.subLabel,
        role: mark.role,
        bio: mark.bio,
        calendar: normalizeCalendar(mark.calendar),
        calendarDetail: mark.calendarDetail || '',
        birthEra: mark.birthEra || '',
        birthYear: mark.birthYear || '',
        birthMonth: mark.birthMonth || '',
        birthDay: mark.birthDay || '',
        deathEra: mark.deathEra || '',
        deathYear: mark.deathYear || '',
        deathMonth: mark.deathMonth || '',
        deathDay: mark.deathDay || '',
        courtesyName: mark.courtesyName || '',
        birthSortYear,
        deathSortYear,
        bookId: mark.bookId,
        bookTitle: book?.title || mark.bookId,
        bookOrder: meta?.order ?? 999,
        chapterId: mark.chapterId,
        chapterTitle: chapter?.chapterTitle || '',
        paragraphId: mark.paragraphId,
        paraIndexLabel: para?.indexLabel || '',
        updatedAtMs: mark.updatedAtMs || mark.createdAtMs || 0,
        experiences: mark.experiences || [],
        relations: mark.relations || [],
        placeChanges: mark.placeChanges || [],
        placeAffiliations: mark.placeAffiliations || [],
        rawMark: mark,
      });
    }

    books.forEach((book, bIdx) => {
      const entityLocation = new Map<
        string,
        { chapterId: string; chapterTitle: string; paragraphId: string; indexLabel: string }
      >();
      for (const ch of book.chapters) {
        for (const p of ch.paragraphs) {
          for (const seg of p.segments || []) {
            if (seg.type === 'entity' && seg.entityId && !entityLocation.has(seg.entityId)) {
              entityLocation.set(seg.entityId, {
                chapterId: ch.id,
                chapterTitle: ch.chapterTitle,
                paragraphId: p.id,
                indexLabel: p.indexLabel,
              });
            }
          }
        }
      }

      for (const ent of Object.values(book.entities)) {
        const loc = entityLocation.get(ent.id);
        const sub = ent.eraOrDates || '';
        const { birthSortYear, deathSortYear } = extractLifeSortYears({ subLabel: sub });
        const pair = sub.split(/\s*[-–—~至]\s*/);

        list.push({
          key: `builtin-${book.id}-${ent.id}`,
          id: ent.id,
          source: 'builtin',
          category: ent.category || 'person',
          domainMode: 'classic',
          name: ent.name,
          subLabel: sub,
          role: ent.role || '',
          bio: ent.bio || '',
          calendar: '',
          calendarDetail: '',
          birthEra: '',
          birthYear: pair.length >= 1 && /\d/.test(pair[0]) ? pair[0].trim() : '',
          birthMonth: '',
          birthDay: '',
          deathEra: '',
          deathYear: pair.length >= 2 && /\d/.test(pair[1]) ? pair[1].trim() : '',
          deathMonth: '',
          deathDay: '',
          courtesyName: '',
          birthSortYear,
          deathSortYear,
          bookId: book.id,
          bookTitle: book.title,
          bookOrder: bIdx,
          chapterId: loc?.chapterId || '',
          chapterTitle: loc?.chapterTitle || '',
          paragraphId: loc?.paragraphId || '',
          paraIndexLabel: loc?.indexLabel || '',
          updatedAtMs: 0,
          experiences: [],
          relations: [],
          placeChanges: [],
          placeAffiliations: [],
        });
      }
    });

    return list;
  }, [books, bookMetaMap, entityMarks]);

  const distinctRoles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allRecords) {
      const role = item.role.trim();
      if (!role) continue;
      counts.set(role, (counts.get(role) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
      .map(([role, count]) => ({ role, count }));
  }, [allRecords]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = allRecords.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (domainFilter !== 'all' && item.domainMode !== domainFilter) return false;
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (bookFilter !== 'all' && item.bookId !== bookFilter) return false;
      if (roleFilter !== 'all' && item.role.trim() !== roleFilter) return false;

      if (calendarFilter === 'unset') {
        if (item.calendar !== '') return false;
      } else if (calendarFilter !== 'all') {
        if (item.calendar !== calendarFilter) return false;
      }

      if (completenessFilter !== 'all') {
        const hasDateOrSub =
          hasAnyLifeDate(item) || Boolean(item.subLabel.trim());
        const hasMonthDay = Boolean(
          item.birthMonth.trim() ||
            item.birthDay.trim() ||
            item.deathMonth.trim() ||
            item.deathDay.trim()
        );
        if (completenessFilter === 'has_info' && !hasDateOrSub) return false;
        if (completenessFilter === 'full_month_day' && !hasMonthDay) return false;
        if (completenessFilter === 'missing_info' && hasDateOrSub) return false;
      }

      if (q) {
        const hay = [
          item.name,
          item.courtesyName,
          item.subLabel,
          item.role,
          item.bio,
          item.calendar,
          item.calendarDetail,
          item.birthEra,
          item.deathEra,
          item.bookTitle,
          item.chapterTitle,
          ...item.experiences.flatMap((x) => [x.time, x.place || '', x.event]),
          ...item.relations.flatMap((r) => [r.target, r.type, r.note || '']),
          ...item.placeChanges.flatMap((c) => [c.time, c.nameOrStatus || '', c.event]),
          ...item.placeAffiliations.flatMap((a) => [a.parent, a.period || '', a.note || '']),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'updatedAt':
          cmp =
            sortDir === 'asc'
              ? a.updatedAtMs - b.updatedAtMs
              : b.updatedAtMs - a.updatedAtMs;
          break;
        case 'birthYear':
          cmp = compareNullableNumbers(a.birthSortYear, b.birthSortYear, sortDir);
          break;
        case 'deathYear':
          cmp = compareNullableNumbers(a.deathSortYear, b.deathSortYear, sortDir);
          break;
        case 'name':
          cmp =
            sortDir === 'asc'
              ? a.name.localeCompare(b.name, 'zh-CN')
              : b.name.localeCompare(a.name, 'zh-CN');
          break;
        case 'category':
          cmp =
            sortDir === 'asc'
              ? a.category.localeCompare(b.category)
              : b.category.localeCompare(a.category);
          break;
        case 'book':
          cmp =
            sortDir === 'asc'
              ? a.bookOrder - b.bookOrder
              : b.bookOrder - a.bookOrder;
          break;
      }
      if (cmp !== 0) return cmp;
      return a.name.localeCompare(b.name, 'zh-CN');
    });

    return sorted;
  }, [
    allRecords,
    bookFilter,
    calendarFilter,
    categoryFilter,
    completenessFilter,
    domainFilter,
    roleFilter,
    searchQuery,
    sortBy,
    sortDir,
    sourceFilter,
  ]);

  const countsSummary = useMemo(() => {
    let people = 0;
    let places = 0;
    let terms = 0;
    let periods = 0;
    let userCount = 0;
    for (const r of allRecords) {
      if (r.category === 'place') places++;
      else if (r.category === 'term') terms++;
      else if (r.category === 'period') periods++;
      else people++;
      if (r.source === 'user') userCount++;
    }
    return { total: allRecords.length, people, places, terms, periods, userCount };
  }, [allRecords]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'all' ||
    domainFilter !== 'all' ||
    sourceFilter !== 'all' ||
    bookFilter !== 'all' ||
    calendarFilter !== 'all' ||
    completenessFilter !== 'all' ||
    roleFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setDomainFilter('all');
    setSourceFilter('all');
    setBookFilter('all');
    setCalendarFilter('all');
    setCompletenessFilter('all');
    setRoleFilter('all');
  };

  const handleSortFieldChange = (next: SortField) => {
    setSortBy(next);
    if (next === 'updatedAt') {
      setSortDir('desc');
    } else {
      setSortDir('asc');
    }
  };

  const handleExportMarkdown = () => {
    const lines = ['# 素心读鉴 · 人物、地点、专有名词与时段辑录', ''];
    for (const item of filteredAndSorted) {
      const tag =
        item.category === 'place'
          ? '地点'
          : item.category === 'term'
            ? '专有名词'
            : item.category === 'period'
              ? '时段'
              : '人物';
      const modeTag = item.domainMode === 'fiction' ? '小说' : '古籍';
      const src = item.source === 'user' ? '自建' : '内置';
      const calLabel = formatCalendarLabel(item.calendar, item.calendarDetail);
      lines.push(`## ${item.name}（${tag} · ${modeTag} · ${src}）`);
      lines.push(`- **所属书目**：${item.bookTitle}${item.chapterTitle ? ` · ${item.chapterTitle}` : ''}`);
      if (item.courtesyName) lines.push(`- **别名 / 字号**：${item.courtesyName}`);
      if (item.role) lines.push(`- **属性 / 身份**：${item.role}`);
      if (item.category === 'person') {
        const bStr = formatLifeDate(
          item.birthYear,
          item.birthMonth,
          item.birthDay,
          item.birthEra,
          item.calendar
        );
        const dStr = formatLifeDate(
          item.deathYear,
          item.deathMonth,
          item.deathDay,
          item.deathEra,
          item.calendar
        );
        const statusNote = getPersonStatusNote(item);
        if (statusNote) {
          lines.push(`- **状态 / 简注**：${statusNote}`);
        }
        if (calLabel || bStr || dStr) {
          lines.push(
            `- **生卒纪年**：${[
              calLabel ? `历法：${calLabel}` : '',
              bStr ? `生于 ${bStr}` : '',
              dStr ? `逝于 ${dStr}` : '',
            ]
              .filter(Boolean)
              .join(' ｜ ')}`
          );
        }
      } else if (item.subLabel) {
        lines.push(
          `- **${
            item.category === 'term'
              ? '类别 / 标签'
              : item.category === 'period'
                ? '起止跨度'
                : '地域 / 地望'
          }**：${item.subLabel}`
        );
      }
      if (item.bio) lines.push(`\n${item.bio}`);
      if (item.category === 'person' && item.experiences.length > 0) {
        lines.push('', '### 人物经历表', '', '| 时间 / 时期 | 地点 | 经历 / 事迹 |', '| --- | --- | --- |');
        for (const row of item.experiences) {
          lines.push(
            `| ${(row.time || '—').replace(/\|/g, '\\|')} | ${(row.place || '—').replace(/\|/g, '\\|')} | ${(row.event || '—').replace(/\|/g, '\\|')} |`
          );
        }
      }
      if (item.category === 'person' && item.relations.length > 0) {
        lines.push('', '### 人物关系');
        for (const rel of item.relations) {
          const parts = [rel.type ? `【${rel.type}】` : '', rel.target, rel.note ? `— ${rel.note}` : ''].filter(Boolean);
          lines.push(`- ${parts.join(' ')}`);
        }
      }
      if (item.category === 'place' && item.placeAffiliations.length > 0) {
        lines.push('', '### 地点隶属关系');
        for (const aff of item.placeAffiliations) {
          const parts = [
            aff.parent,
            aff.period ? `（${aff.period}）` : '',
            aff.note ? `— ${aff.note}` : '',
          ].filter(Boolean);
          lines.push(`- ${parts.join(' ')}`);
        }
      }
      if (item.category === 'place' && item.placeChanges.length > 0) {
        lines.push('', '### 地点变迁表', '', '| 时期 / 年代 | 名称 / 建制 | 变迁说明 |', '| --- | --- | --- |');
        for (const row of item.placeChanges) {
          lines.push(
            `| ${(row.time || '—').replace(/\|/g, '\\|')} | ${(row.nameOrStatus || '—').replace(/\|/g, '\\|')} | ${(row.event || '—').replace(/\|/g, '\\|')} |`
          );
        }
      }
      lines.push('\n---\n');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `名物词条辑录_${new Date().toISOString().slice(0, 10)}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const editingBookContext = useMemo(() => {
    if (!editingDraft) return { bookTitle: '', chapterTitle: '', contextText: '' };
    const book = books.find((b) => b.id === editingDraft.bookId);
    const ch = book?.chapters.find((c) => c.id === editingDraft.chapterId);
    const p = ch?.paragraphs.find((para) => para.id === editingDraft.paragraphId);
    return {
      bookTitle: book?.title || '',
      chapterTitle: ch?.chapterTitle || '',
      contextText: p?.originalText || '',
    };
  }, [books, editingDraft]);

  const composerPersonSuggestions = useMemo(
    () =>
      Array.from(
        new Set(
          allRecords
            .filter((r) => r.category === 'person')
            .map((r) => r.name.trim())
            .filter(Boolean)
        )
      ),
    [allRecords]
  );

  const composerPlaceSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...allRecords
            .filter((r) => r.category === 'place')
            .map((r) => r.name.trim()),
          ...allRecords.flatMap((r) => [
            ...(r.experiences || []).map((ex) => (ex.place || '').trim()),
            ...(r.placeAffiliations || []).map((af) => af.parent.trim()),
            ...(r.placeChanges || []).map((ch) => (ch.nameOrStatus || '').trim()),
          ]),
        ])
      ).filter(Boolean),
    [allRecords]
  );

  const composerRelationTypeSuggestions = useMemo(
    () =>
      Array.from(
        new Set(
          allRecords
            .filter((r) => r.category === 'person')
            .flatMap((r) => (r.relations || []).map((rel) => rel.type.trim()))
        )
      ).filter(Boolean),
    [allRecords]
  );

  const composerPeriodSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...allRecords
            .filter((r) => r.category === 'period')
            .map((r) => r.name.trim()),
          ...allRecords.flatMap((r) => [
            ...(r.experiences || []).map((ex) => (ex.time || '').trim()),
            ...(r.placeChanges || []).map((ch) => (ch.time || '').trim()),
            ...(r.placeAffiliations || []).map((af) => (af.period || '').trim()),
          ]),
        ])
      ).filter(Boolean),
    [allRecords]
  );

  return (
    <div className="max-w-6xl mx-auto w-full py-6 px-4 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-classical text-slate-900 dark:text-slate-100">
            人物名物 · 典籍词条索引
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
            全库共 {countsSummary.total} 条记录（人物 {countsSummary.people} · 地点{' '}
            {countsSummary.places} · 专有名词 {countsSummary.terms} · 时段 {countsSummary.periods} · 自建标记 {countsSummary.userCount}）
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMindMap}
            className="px-3.5 py-2 rounded-xl bg-[#EEF4FF] dark:bg-blue-950/60 hover:bg-blue-100 text-[#1D4ED8] dark:text-blue-300 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <GitFork className="w-3.5 h-3.5" />
            <span>导图管理批注</span>
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            disabled={filteredAndSorted.length === 0}
            className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出词条 (.md)</span>
          </button>
        </div>
      </div>

      {/* Multi-Attribute Filter & Sort Control Panel */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
        {/* Row 1: Category / Domain Mode / Source quick tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Category Switch */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: '全部类型' },
                  { id: 'person', label: '人物' },
                  { id: 'place', label: '地点' },
                  { id: 'term', label: '专有名词' },
                  { id: 'period', label: '时段' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategoryFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap flex items-center gap-1 ${
                    categoryFilter === opt.id
                      ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {opt.id === 'person' && <User className="w-3 h-3 text-indigo-500" />}
                  {opt.id === 'place' && <MapPin className="w-3 h-3 text-orange-600" />}
                  {opt.id === 'term' && <Tag className="w-3 h-3 text-teal-600" />}
                  {opt.id === 'period' && <Hourglass className="w-3 h-3 text-sky-600" />}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>

            {/* Domain Mode Switch */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: '全部模式' },
                  { id: 'classic', label: '古籍历史' },
                  { id: 'fiction', label: '小说文学' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDomainFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    domainFilter === opt.id
                      ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Source Switch */}
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: '全部来源' },
                  { id: 'user', label: '自建' },
                  { id: 'builtin', label: '内置' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSourceFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    sourceFilter === opt.id
                      ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Search */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索姓名、词条、类别、地域或备注…"
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
        </div>

        {/* Row 2: Multi-Attribute Select Filters + Sorting */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Book Filter */}
            <select
              value={bookFilter}
              onChange={(e) => setBookFilter(e.target.value)}
              aria-label="按所属典籍筛选"
              className="h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="all">典籍：全部书目</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  《{b.title}》
                </option>
              ))}
            </select>

            {/* Calendar Filter */}
            <select
              value={calendarFilter}
              onChange={(e) => setCalendarFilter(e.target.value as CalendarFilter)}
              aria-label="按历法筛选"
              className="h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="all">历法：全部</option>
              {ENTITY_CALENDARS.filter((c) => c.value !== '').map((c) => (
                <option key={c.value} value={c.value}>
                  历法：{c.label}
                </option>
              ))}
              <option value="unset">历法：未注明</option>
            </select>

            {/* Completeness Filter */}
            <select
              value={completenessFilter}
              onChange={(e) => setCompletenessFilter(e.target.value as CompletenessFilter)}
              aria-label="按生卒与地望完整度筛选"
              className="h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="all">日期/地望：全部</option>
              <option value="has_info">已填生卒或地望</option>
              <option value="full_month_day">生卒详至月日</option>
              <option value="missing_info">暂无生卒/地望</option>
            </select>

            {/* Role / Attribute Filter */}
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="按身份或地理属性筛选"
              className="h-8 max-w-[190px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="all">身份/属性：全部</option>
              {distinctRoles.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.role} ({r.count})
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-500 dark:text-slate-300 flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>重置条件</span>
              </button>
            )}
          </div>

          {/* Sort Controls + Match Counter */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 font-mono-num whitespace-nowrap">
              匹配 {filteredAndSorted.length} / {countsSummary.total} 条
            </span>

            <select
              value={sortBy}
              onChange={(e) => handleSortFieldChange(e.target.value as SortField)}
              aria-label="排序依据"
              className="h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="updatedAt">排序：最近更新</option>
              <option value="birthYear">排序：生年先后</option>
              <option value="deathYear">排序：卒年先后</option>
              <option value="name">排序：名称字顺</option>
              <option value="category">排序：按词条类型分组</option>
              <option value="book">排序：所属典籍</option>
            </select>

            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              title="切换升序或降序"
              className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <ArrowDownUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{sortDir === 'asc' ? '升序' : '降序'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Results Grid (Compact 3-Column Editorial Hairline Cards) */}
      {filteredAndSorted.length === 0 ? (
        <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            没有符合当前多重筛选条件的词条记录
          </p>
          <p className="text-xs text-slate-400">
            在阅读界面划选任意文本点击“标人物 / 标地点 / 标名词 / 标时段”，即可切换古籍或小说模式补充词条。
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 text-xs font-medium hover:bg-blue-100"
            >
              <RotateCcw className="w-3 h-3" />
              <span>清空所有筛选</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {filteredAndSorted.map((item) => {
            const isPlace = item.category === 'place';
            const isTerm = item.category === 'term';
            const isPeriod = item.category === 'period';
            const isUser = item.source === 'user';
            const calLabel = formatCalendarLabel(item.calendar, item.calendarDetail);
            const birthText = formatLifeDate(
              item.birthYear,
              item.birthMonth,
              item.birthDay,
              item.birthEra,
              item.calendar
            );
            const deathText = formatLifeDate(
              item.deathYear,
              item.deathMonth,
              item.deathDay,
              item.deathEra,
              item.calendar
            );

            const statusNote =
              item.category === 'person' ? getPersonStatusNote(item) : item.subLabel;

            const metaSegments = [
              isPlace ? '地点' : isTerm ? '专有名词' : isPeriod ? '时段' : '人物',
              isUser ? (item.domainMode === 'fiction' ? '小说' : '古籍') : '内置',
              calLabel,
              item.category === 'person' && (birthText || deathText) ? statusNote : '',
              `《${item.bookTitle}》`,
            ].filter(Boolean);

            return (
              <article
                key={item.key}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 p-3.5 flex flex-col justify-between gap-2.5 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  {/* Top Metadata Line */}
                  <div className="flex items-center justify-between gap-1.5 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                          isPlace
                            ? 'bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400'
                            : isTerm
                              ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400'
                              : isPeriod
                                ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400'
                                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                        }`}
                      >
                        {isPlace ? (
                          <MapPin className="w-2.5 h-2.5" />
                        ) : isTerm ? (
                          <Tag className="w-2.5 h-2.5" />
                        ) : isPeriod ? (
                          <Hourglass className="w-2.5 h-2.5" />
                        ) : (
                          <User className="w-2.5 h-2.5" />
                        )}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500 truncate">
                        {metaSegments.join(' · ')}
                      </span>
                    </div>

                    {item.updatedAtMs > 0 && (
                      <span className="tabular-nums font-mono-num text-[10px] text-slate-400 shrink-0">
                        {new Date(item.updatedAtMs).toLocaleDateString('zh-CN')}
                      </span>
                    )}
                  </div>

                  {/* Name & Courtesy / Alias */}
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                    <div className="flex flex-wrap items-baseline gap-1.5 min-w-0">
                      <h2 className="text-[15px] font-bold font-classical text-slate-900 dark:text-slate-100 leading-snug">
                        {item.name}
                      </h2>
                      {item.courtesyName && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.courtesyName}
                        </span>
                      )}
                    </div>
                  </div>

                  {item.role && (
                    <div
                      className={`text-[11px] font-medium truncate ${
                        isPlace
                          ? 'text-orange-700 dark:text-orange-400'
                          : isTerm
                            ? 'text-teal-700 dark:text-teal-400'
                            : isPeriod
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      {item.role}
                    </div>
                  )}

                  {/* Structured Dates / Status / Location */}
                  {item.category === 'person' ? (
                    birthText || deathText ? (
                      <div className="text-[11px] tabular-nums font-mono-num text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                        {birthText && <span>生 {birthText}</span>}
                        {deathText && <span>逝 {deathText}</span>}
                      </div>
                    ) : statusNote ? (
                      <div className="text-[11px] tabular-nums font-mono-num text-slate-500 dark:text-slate-400 truncate">
                        {statusNote}
                      </div>
                    ) : null
                  ) : item.subLabel ? (
                    <div
                      className={`text-[11px] truncate ${
                        isTerm
                          ? 'text-teal-700/85 dark:text-teal-400/90'
                          : isPeriod
                            ? 'text-sky-700/85 dark:text-sky-400/90 tabular-nums font-mono-num'
                            : 'text-orange-700/85 dark:text-orange-400/90'
                      }`}
                    >
                      {item.subLabel}
                    </div>
                  ) : null}

                  {/* Compact Bio */}
                  <p className="text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                    {item.bio ? stripMarkdownPreview(item.bio) : '暂无备注'}
                  </p>

                  {/* Structured Summary Line */}
                  {item.category === 'person' &&
                    (item.experiences.length > 0 || item.relations.length > 0) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-indigo-600/85 dark:text-indigo-300/85 tabular-nums">
                        {item.experiences.length > 0 && (
                          <span>经历 {item.experiences.length} 条</span>
                        )}
                        {item.relations.length > 0 && (
                          <span className="truncate">
                            关系：{item.relations
                              .slice(0, 2)
                              .map((r) => (r.type ? `${r.target}(${r.type})` : r.target))
                              .join('、')}
                            {item.relations.length > 2 ? ` 等${item.relations.length}人` : ''}
                          </span>
                        )}
                      </div>
                    )}
                  {item.category === 'place' &&
                    (item.placeChanges.length > 0 || item.placeAffiliations.length > 0) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-orange-600/85 dark:text-orange-300/85 tabular-nums">
                        {item.placeAffiliations.length > 0 && (
                          <span className="truncate">
                            隶属：{item.placeAffiliations
                              .slice(0, 2)
                              .map((a) => a.parent)
                              .filter(Boolean)
                              .join('、')}
                            {item.placeAffiliations.length > 2 ? ` 等${item.placeAffiliations.length}处` : ''}
                          </span>
                        )}
                        {item.placeChanges.length > 0 && (
                          <span>变迁 {item.placeChanges.length} 条</span>
                        )}
                      </div>
                    )}
                </div>

                {/* Hairline Footer Actions */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                  <span className="text-slate-400 truncate">
                    {item.chapterTitle
                      ? `${item.chapterTitle}${item.paraIndexLabel ? ` · ${item.paraIndexLabel}` : ''}`
                      : '全书通检'}
                  </span>

                  <div className="flex items-center gap-1 shrink-0">
                    {isUser && item.rawMark && (() => {
                      const raw = item.rawMark;
                      const applied = isEntityAppliedToBook(raw);
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateEntityMark(raw.id, {
                                category: raw.category,
                                domainMode: raw.domainMode,
                                name: raw.name,
                                subLabel: raw.subLabel,
                                role: raw.role,
                                bio: raw.bio,
                                calendar: raw.calendar,
                                calendarDetail: raw.calendarDetail,
                                birthEra: raw.birthEra,
                                birthYear: raw.birthYear,
                                birthMonth: raw.birthMonth,
                                birthDay: raw.birthDay,
                                deathEra: raw.deathEra,
                                deathYear: raw.deathYear,
                                deathMonth: raw.deathMonth,
                                deathDay: raw.deathDay,
                                courtesyName: raw.courtesyName,
                                applyToBook: !applied,
                              })
                            }
                            title={
                              applied
                                ? '已标记到全文，点击改为仅标记源段落'
                                : '当前仅标记源段落，点击标记到全文'
                            }
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium flex items-center gap-0.5 transition-colors whitespace-nowrap ${
                              applied
                                ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 hover:bg-blue-100/80'
                                : 'text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <BookOpen className="w-2.5 h-2.5" />
                            <span>{applied ? '全书' : '本段'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDraft(draftFromUserEntityMark(raw))}
                            title="编辑词条卡片"
                            className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEntityMark(item.id)}
                            title="删除自建词条"
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      );
                    })()}

                    {item.chapterId && item.paragraphId && (
                      <button
                        type="button"
                        onClick={() =>
                          onJumpToParagraph(item.bookId, item.chapterId, item.paragraphId, {
                            id: item.id,
                            name: item.name,
                            category: item.category,
                          })
                        }
                        className="pl-1.5 font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 flex items-center gap-0.5 transition-colors whitespace-nowrap"
                      >
                        <span>回溯原文</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Inline Edit Modal for User Entity Marks */}
      <EntityComposerModal
        draft={editingDraft}
        onChange={setEditingDraft}
        onClose={() => setEditingDraft(null)}
        bookTitle={editingBookContext.bookTitle}
        chapterTitle={editingBookContext.chapterTitle}
        contextText={editingBookContext.contextText}
        personSuggestions={composerPersonSuggestions}
        placeSuggestions={composerPlaceSuggestions}
        relationTypeSuggestions={composerRelationTypeSuggestions}
        periodSuggestions={composerPeriodSuggestions}
        onSave={async (draft) => {
          if (draft.markId) {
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
          }
          setEditingDraft(null);
        }}
      />
    </div>
  );
};
