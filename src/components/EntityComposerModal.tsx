import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Feather, Loader2, MapPin, Sparkles, User, X } from 'lucide-react';
import {
  ENTITY_CALENDARS,
  formatCalendarLabel,
  formatLifeDate,
  getPersonStatusNote,
  hasAnyLifeDate,
  isEntityAppliedToBook,
  normalizeCalendar,
  normalizeDomainMode,
} from '../lib/entityUtils';
import { postAiJson } from '../lib/apiClient';
import { MarkdownContent } from './MarkdownContent';
import {
  EntityCalendar,
  EntityCategory,
  EntityDomainMode,
  UserEntityMark,
} from '../types/reader';

export interface EntityComposerDraft {
  mode: 'create' | 'edit';
  markId?: string;
  bookId?: string;
  chapterId?: string;
  paragraphId: string;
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
  applyToBook: boolean;
}

export function createEmptyEntityDraft(
  overrides: Partial<EntityComposerDraft> = {}
): EntityComposerDraft {
  return {
    mode: 'create',
    paragraphId: '',
    category: 'person',
    domainMode: 'classic',
    name: '',
    subLabel: '',
    role: '',
    bio: '',
    calendar: '',
    calendarDetail: '',
    birthEra: '',
    birthYear: '',
    birthMonth: '',
    birthDay: '',
    deathEra: '',
    deathYear: '',
    deathMonth: '',
    deathDay: '',
    courtesyName: '',
    applyToBook: true,
    ...overrides,
  };
}

export function draftFromUserEntityMark(mark: UserEntityMark): EntityComposerDraft {
  return {
    mode: 'edit',
    markId: mark.id,
    bookId: mark.bookId,
    chapterId: mark.chapterId,
    paragraphId: mark.paragraphId,
    category: mark.category,
    domainMode: normalizeDomainMode(mark.domainMode),
    name: mark.name,
    subLabel: mark.category === 'person' ? getPersonStatusNote(mark) : mark.subLabel,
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
    applyToBook: isEntityAppliedToBook(mark),
  };
}

interface EntityComposerModalProps {
  draft: EntityComposerDraft | null;
  onChange: React.Dispatch<React.SetStateAction<EntityComposerDraft | null>>;
  onClose: () => void;
  onSave: (draft: EntityComposerDraft) => Promise<void>;
  bookTitle?: string;
  chapterTitle?: string;
  contextText?: string;
}

export const EntityComposerModal: React.FC<EntityComposerModalProps> = ({
  draft,
  onChange,
  onClose,
  onSave,
  bookTitle = '',
  chapterTitle = '',
  contextText = '',
}) => {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [bioPreview, setBioPreview] = useState(false);

  useEffect(() => {
    if (!draft) return;
    const hasDates =
      Boolean(draft.calendar) ||
      Boolean(draft.calendarDetail.trim()) ||
      hasAnyLifeDate(draft);
    setShowMoreDetails(hasDates);
    setBioPreview(false);
    setAiError(null);
  }, [draft?.markId, draft?.mode, draft?.paragraphId, draft?.name]);

  if (!draft) return null;

  const isPlace = draft.category === 'place';
  const isFiction = draft.domainMode === 'fiction';

  const birthPreview = formatLifeDate(
    draft.birthYear,
    draft.birthMonth,
    draft.birthDay,
    draft.birthEra,
    draft.calendar
  );
  const deathPreview = formatLifeDate(
    draft.deathYear,
    draft.deathMonth,
    draft.deathDay,
    draft.deathEra,
    draft.calendar
  );
  const calPreview = formatCalendarLabel(draft.calendar, draft.calendarDetail);

  const handleCalendarChange = (nextCal: EntityCalendar) => {
    const cleanIncompatibleEra = (era: string) => {
      if (nextCal !== '公历' && (era === '公元' || era === '公元前')) {
        return '';
      }
      return era;
    };
    onChange({
      ...draft,
      calendar: nextCal,
      calendarDetail: nextCal === '其他' ? draft.calendarDetail : '',
      birthEra: cleanIncompatibleEra(draft.birthEra),
      deathEra: cleanIncompatibleEra(draft.deathEra),
    });
  };

  const handleAiFill = async () => {
    if (!draft.name.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const data = await postAiJson<Record<string, string | undefined>>('/api/ai/entity-fill', {
        name: draft.name.trim(),
        category: draft.category,
        domainMode: draft.domainMode,
        context: contextText,
        bookTitle,
        chapterTitle,
      });

      onChange((prev) => {
        if (!prev) return prev;
        const nextCal = prev.calendar || normalizeCalendar(data.calendar);
        const filledOptional =
          Boolean(nextCal) ||
          Boolean(data.birthYear || data.deathYear || data.birthEra || data.calendarDetail);
        if (filledOptional) setShowMoreDetails(true);
        return {
          ...prev,
          calendar: prev.category === 'person' ? nextCal : '',
          calendarDetail:
            prev.calendarDetail.trim() || String(data.calendarDetail || '').slice(0, 40),
          birthEra: prev.birthEra.trim() || String(data.birthEra || '').slice(0, 40),
          birthYear: prev.birthYear.trim() || String(data.birthYear || '').slice(0, 24),
          birthMonth: prev.birthMonth.trim() || String(data.birthMonth || '').slice(0, 16),
          birthDay: prev.birthDay.trim() || String(data.birthDay || '').slice(0, 16),
          deathEra: prev.deathEra.trim() || String(data.deathEra || '').slice(0, 40),
          deathYear: prev.deathYear.trim() || String(data.deathYear || '').slice(0, 24),
          deathMonth: prev.deathMonth.trim() || String(data.deathMonth || '').slice(0, 16),
          deathDay: prev.deathDay.trim() || String(data.deathDay || '').slice(0, 16),
          courtesyName: prev.courtesyName.trim() || String(data.courtesyName || '').slice(0, 60),
          subLabel: prev.subLabel.trim() || String(data.subLabel || '').slice(0, 60),
          role: prev.role.trim() || String(data.role || '').slice(0, 120),
          bio: prev.bio.trim() || String(data.bio || '').slice(0, 3000),
        };
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '请求失败，可继续手动填写');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim() || saving) return;
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  const renderDateRow = (which: 'birth' | 'death') => {
    const cal = draft.calendar;
    const isBirth = which === 'birth';
    const eraVal = isBirth ? draft.birthEra : draft.deathEra;
    const yearVal = isBirth ? draft.birthYear : draft.deathYear;
    const monthVal = isBirth ? draft.birthMonth : draft.deathMonth;
    const dayVal = isBirth ? draft.birthDay : draft.deathDay;

    const patchField = (field: 'Era' | 'Year' | 'Month' | 'Day', value: string) => {
      const key = `${which}${field}` as
        | 'birthEra'
        | 'birthYear'
        | 'birthMonth'
        | 'birthDay'
        | 'deathEra'
        | 'deathYear'
        | 'deathMonth'
        | 'deathDay';
      onChange({ ...draft, [key]: value });
    };

    const yearPh =
      cal === '年号纪年'
        ? '年序 如三年'
        : cal === '干支纪年'
          ? '年柱 如戊寅'
          : cal === '农历'
            ? '农历年'
            : cal === '公历'
              ? '年份 如1881'
              : '年 (选填)';
    const monthPh = cal === '农历' ? '月 如正月' : '月';
    const dayPh = cal === '农历' ? '日 如初一' : '日';

    return (
      <div className="flex items-start sm:items-center gap-2 min-w-0">
        <span className="w-7 shrink-0 text-xs font-medium text-slate-600 dark:text-slate-300 pt-1.5 sm:pt-0">
          {isBirth ? '生于' : '逝于'}
        </span>

        <div className="flex-1 min-w-0 grid grid-cols-12 gap-1.5">
          {cal === '公历' && (
            <>
              <select
                value={eraVal === '公元前' ? '公元前' : '公元'}
                onChange={(e) => patchField('Era', e.target.value)}
                aria-label={isBirth ? '生年公元前后' : '逝年公元前后'}
                className="col-span-4 sm:col-span-3 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                <option value="公元">公元</option>
                <option value="公元前">公元前</option>
              </select>
              <input
                type="text"
                maxLength={24}
                value={yearVal}
                onChange={(e) => patchField('Year', e.target.value)}
                placeholder={yearPh}
                className="col-span-8 sm:col-span-5 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={monthVal}
                onChange={(e) => patchField('Month', e.target.value)}
                placeholder={monthPh}
                className="col-span-6 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={dayVal}
                onChange={(e) => patchField('Day', e.target.value)}
                placeholder={dayPh}
                className="col-span-6 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </>
          )}

          {cal === '年号纪年' && (
            <>
              <input
                type="text"
                maxLength={40}
                value={eraVal === '公元' || eraVal === '公元前' ? '' : eraVal}
                onChange={(e) => patchField('Era', e.target.value)}
                placeholder={isBirth ? '年号 如贞观' : '年号 如永徽'}
                className="col-span-6 sm:col-span-4 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={24}
                value={yearVal}
                onChange={(e) => patchField('Year', e.target.value)}
                placeholder={yearPh}
                className="col-span-6 sm:col-span-4 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={monthVal}
                onChange={(e) => patchField('Month', e.target.value)}
                placeholder={monthPh}
                className="col-span-6 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={dayVal}
                onChange={(e) => patchField('Day', e.target.value)}
                placeholder={dayPh}
                className="col-span-6 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </>
          )}

          {cal === '干支纪年' && (
            <>
              <input
                type="text"
                maxLength={24}
                value={yearVal}
                onChange={(e) => patchField('Year', e.target.value)}
                placeholder={yearPh}
                className="col-span-6 sm:col-span-4 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={monthVal}
                onChange={(e) => patchField('Month', e.target.value)}
                placeholder={monthPh}
                className="col-span-3 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={dayVal}
                onChange={(e) => patchField('Day', e.target.value)}
                placeholder={dayPh}
                className="col-span-3 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={40}
                value={eraVal === '公元' || eraVal === '公元前' ? '' : eraVal}
                onChange={(e) => patchField('Era', e.target.value)}
                placeholder="公元 如前403"
                className="col-span-12 sm:col-span-4 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </>
          )}

          {cal === '其他' && (
            <>
              <input
                type="text"
                maxLength={40}
                value={eraVal === '公元' || eraVal === '公元前' ? '' : eraVal}
                onChange={(e) => patchField('Era', e.target.value)}
                placeholder="纪元 (选填)"
                className="col-span-6 sm:col-span-4 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={24}
                value={yearVal}
                onChange={(e) => patchField('Year', e.target.value)}
                placeholder="年"
                className="col-span-6 sm:col-span-4 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={monthVal}
                onChange={(e) => patchField('Month', e.target.value)}
                placeholder="月"
                className="col-span-6 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={dayVal}
                onChange={(e) => patchField('Day', e.target.value)}
                placeholder="日"
                className="col-span-6 sm:col-span-2 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </>
          )}

          {(cal === '' || cal === '农历') && (
            <>
              <input
                type="text"
                maxLength={24}
                value={yearVal}
                onChange={(e) => patchField('Year', e.target.value)}
                placeholder={yearPh}
                className="col-span-6 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                list={cal === '农历' ? 'suxin-lunar-months' : undefined}
                value={monthVal}
                onChange={(e) => patchField('Month', e.target.value)}
                placeholder={monthPh}
                className="col-span-3 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              <input
                type="text"
                maxLength={16}
                value={dayVal}
                onChange={(e) => patchField('Day', e.target.value)}
                placeholder={dayPh}
                className="col-span-3 min-w-0 w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs tabular-nums font-mono-num text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="max-w-xl w-full max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {draft.mode === 'edit' ? '编辑词条卡片' : '添加词条卡片'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-5 space-y-3">
          {/* Compact Dual Switches */}
          <div className="grid grid-cols-2 gap-2">
            <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChange({ ...draft, category: 'person' })}
                className={`py-1.5 px-2 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  draft.category === 'person'
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>人物卡</span>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...draft, category: 'place' })}
                className={`py-1.5 px-2 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  draft.category === 'place'
                    ? 'bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>地点卡</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChange({ ...draft, domainMode: 'classic' })}
                className={`py-1.5 px-2 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  draft.domainMode === 'classic'
                    ? 'bg-white dark:bg-slate-700 text-[#1D4ED8] dark:text-blue-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>古籍</span>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...draft, domainMode: 'fiction' })}
                className={`py-1.5 px-2 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  draft.domainMode === 'fiction'
                    ? 'bg-white dark:bg-slate-700 text-amber-700 dark:text-amber-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <Feather className="w-3.5 h-3.5 shrink-0" />
                <span>小说</span>
              </button>
            </div>
          </div>

          {/* Name + AI Fill */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {isPlace
                  ? isFiction
                    ? '地点 / 场景名称 *'
                    : '地名 *'
                  : isFiction
                    ? '角色名称 *'
                    : '人名 / 职官 *'}
              </label>
              <button
                type="button"
                disabled={aiLoading || !draft.name.trim()}
                onClick={handleAiFill}
                className="px-2 py-0.5 rounded-md bg-[#EEF4FF] dark:bg-blue-950/60 hover:bg-blue-100 disabled:opacity-50 text-[#1D4ED8] dark:text-blue-300 text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                {aiLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                <span>{aiLoading ? '补全中…' : 'AI 补全'}</span>
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={80}
              value={draft.name}
              onChange={(e) => onChange({ ...draft, name: e.target.value })}
              placeholder={
                isPlace
                  ? isFiction
                    ? '如：布耶纳村、阿斯拉王国'
                    : '如：晋阳、长安、垓下'
                  : isFiction
                    ? '如：鲁迪乌斯、保罗'
                    : '如：魏斯、司马光'
              }
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={draft.applyToBook}
                  onChange={(e) => onChange({ ...draft, applyToBook: e.target.checked })}
                  className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500/30"
                />
                <span className="font-medium">标记到全文（自动匹配本书所有同名出现）</span>
              </label>
              <span className="text-[10.5px] text-slate-400 shrink-0">
                {draft.applyToBook ? '全书生效' : '仅当前段落'}
              </span>
            </div>
            {aiError && (
              <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">{aiError}</p>
            )}
          </div>

          {/* Core 2-Column Attribute Fields */}
          {isPlace ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {isFiction ? '所属界域（选填）' : '古今地望（选填）'}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.subLabel}
                  onChange={(e) => onChange({ ...draft, subLabel: e.target.value })}
                  placeholder={isFiction ? '如：菲托亚领' : '如：今山西太原'}
                  className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {isFiction ? '场景 / 势力（选填）' : '地理定位（选填）'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.role}
                  onChange={(e) => onChange({ ...draft, role: e.target.value })}
                  placeholder={isFiction ? '如：边境村落' : '如：战国赵地重镇'}
                  className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    {isFiction ? '身份 / 势力（选填）' : '身份 / 职官（选填）'}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={draft.role}
                    onChange={(e) => onChange({ ...draft, role: e.target.value })}
                    placeholder={isFiction ? '如：格雷家 · 女仆' : '如：战国魏国国君'}
                    className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    状态 / 简注（选填）
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={draft.subLabel}
                    onChange={(e) => onChange({ ...draft, subLabel: e.target.value })}
                    placeholder={isFiction ? '如：成年 / 存活' : '如：在位 / 归隐'}
                    className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    {isFiction ? '称号 / 别名（选填）' : '字号 / 别称（选填）'}
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={draft.courtesyName}
                    onChange={(e) => onChange({ ...draft, courtesyName: e.target.value })}
                    placeholder={isFiction ? '如：剑王、小名鲁迪' : '如：字君实、号迂叟'}
                    className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>

              {/* Collapsible Optional Section: Calendar & Life Dates */}
              {!showMoreDetails ? (
                <button
                  type="button"
                  onClick={() => setShowMoreDetails(true)}
                  className="w-full py-2 px-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-300 text-xs text-slate-500 dark:text-slate-400 hover:text-blue-600 flex items-center justify-between transition-colors"
                >
                  <span>
                    {isFiction ? '补充生卒历法（选填）' : '补充生卒纪年与历法（选填）'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/35 p-3 space-y-2.5 overflow-hidden">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMoreDetails(false)}
                      className="text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:text-blue-600"
                    >
                      <span>{isFiction ? '生卒历法' : '生卒纪年与历法'}</span>
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="text-[11px] text-slate-500 dark:text-slate-400">
                        历法
                      </label>
                      <select
                        value={draft.calendar}
                        onChange={(e) => handleCalendarChange(e.target.value as EntityCalendar)}
                        className="h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      >
                        {ENTITY_CALENDARS.map((cal) => (
                          <option key={cal.value || 'unset'} value={cal.value}>
                            {cal.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {draft.calendar === '其他' && (
                    <input
                      type="text"
                      maxLength={40}
                      value={draft.calendarDetail}
                      onChange={(e) => onChange({ ...draft, calendarDetail: e.target.value })}
                      placeholder={
                        isFiction
                          ? '自定义历法名称（如：甲龙历、帝国历）'
                          : '自定义历法名称（如：佛历、民国纪年）'
                      }
                      className="w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  )}

                  {renderDateRow('birth')}
                  {renderDateRow('death')}

                  <datalist id="suxin-lunar-months">
                    {['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月', '闰二月', '闰四月', '闰五月'].map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>

                  {(calPreview || birthPreview || deathPreview) && (
                    <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums font-mono-num flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {calPreview && <span>{calPreview}</span>}
                      {birthPreview && (
                        <>
                          {calPreview && <span aria-hidden="true">·</span>}
                          <span>生于 {birthPreview}</span>
                        </>
                      )}
                      {deathPreview && (
                        <>
                          {(calPreview || birthPreview) && <span aria-hidden="true">·</span>}
                          <span>逝于 {deathPreview}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                备注详情（选填 · 支持 Markdown）
              </label>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => setBioPreview(false)}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    !bioPreview
                      ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => setBioPreview(true)}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    bioPreview
                      ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  预览
                </button>
              </div>
            </div>
            {bioPreview ? (
              <div className="min-h-[88px] max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2">
                {draft.bio.trim() ? (
                  <MarkdownContent
                    content={draft.bio}
                    size="sm"
                    className="text-slate-700 dark:text-slate-200"
                  />
                ) : (
                  <p className="text-xs text-slate-400">暂无内容，切回「编辑」输入文本或 Markdown 语法（如 **加粗**、- 列表、&gt; 引用）。</p>
                )}
              </div>
            ) : (
              <textarea
                rows={4}
                maxLength={3000}
                value={draft.bio}
                onChange={(e) => onChange({ ...draft, bio: e.target.value })}
                placeholder={
                  isPlace
                    ? isFiction
                      ? '记下场景特点、剧情事件或势力格局…（支持 **加粗**、- 列表、> 引用等 Markdown）'
                      : '写下古今位置变迁或相关事件…（支持 **加粗**、- 列表、> 引用等 Markdown）'
                    : isFiction
                      ? '记下角色性格、人际关系或关键剧情…（支持 **加粗**、- 列表、> 引用等 Markdown）'
                      : '写下人物生平背景或读史考辨…（支持 **加粗**、- 列表、> 引用等 Markdown）'
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 leading-relaxed"
              />
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-slate-50/50 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className={`px-4 py-1.5 rounded-lg text-white text-xs font-medium shadow-xs transition-colors disabled:opacity-60 ${
              isPlace
                ? 'bg-orange-600 hover:bg-orange-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {saving ? '保存中…' : draft.mode === 'edit' ? '保存修改' : '保存卡片'}
          </button>
        </div>
      </form>
    </div>
  );
};
