import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Hourglass,
  Feather,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  ENTITY_CALENDARS,
  formatCalendarLabel,
  formatLifeDate,
  getPersonStatusNote,
  hasAnyLifeDate,
  isEntityAppliedToBook,
  MAX_ENTITY_EXPERIENCES,
  MAX_ENTITY_PLACE_AFFILIATIONS,
  MAX_ENTITY_PLACE_CHANGES,
  MAX_ENTITY_RELATIONS,
  normalizeCalendar,
  normalizeDomainMode,
  normalizeExperiences,
  normalizePlaceAffiliations,
  normalizePlaceChanges,
  normalizeRelations,
  PERSON_RELATION_PRESETS,
} from '../lib/entityUtils';
import { postAiJson } from '../lib/apiClient';
import { MarkdownContent } from './MarkdownContent';
import {
  EntityCalendar,
  EntityCategory,
  EntityDomainMode,
  EntityExperienceItem,
  EntityPlaceAffiliationItem,
  EntityPlaceChangeItem,
  EntityRelationItem,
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
  experiences: EntityExperienceItem[];
  relations: EntityRelationItem[];
  placeChanges: EntityPlaceChangeItem[];
  placeAffiliations: EntityPlaceAffiliationItem[];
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
    experiences: [],
    relations: [],
    placeChanges: [],
    placeAffiliations: [],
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
    experiences: normalizeExperiences(mark.experiences),
    relations: normalizeRelations(mark.relations),
    placeChanges: normalizePlaceChanges(mark.placeChanges),
    placeAffiliations: normalizePlaceAffiliations(mark.placeAffiliations),
  };
}

const MAX_COMBO_RENDER_ITEMS = 60;

interface SearchableComboInputProps {
  value: string;
  options: string[];
  placeholder: string;
  maxLength: number;
  className?: string;
  focusRingClass?: string;
  onChange: (nextVal: string) => void;
}

const SearchableComboInput: React.FC<SearchableComboInputProps> = React.memo(({
  value,
  options,
  placeholder,
  maxLength,
  className = '',
  focusRingClass = 'focus:ring-indigo-500/30',
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUp: boolean;
    arrowLeft: number;
  } | null>(null);

  const { filteredOptions, totalMatched } = useMemo(() => {
    if (!open) return { filteredOptions: [] as string[], totalMatched: 0 };
    const q = value.trim().toLowerCase();
    const matched = !isFiltering || !q
      ? options
      : options.filter((opt) => opt.toLowerCase().includes(q));
    return {
      filteredOptions: matched.slice(0, MAX_COMBO_RENDER_ITEMS),
      totalMatched: matched.length,
    };
  }, [open, options, value, isFiltering]);

  const updatePosition = () => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 7;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const spaceBelow = viewportH - rect.bottom - gap - 10;
    const spaceAbove = rect.top - gap - 10;
    const openUp = spaceBelow < 150 && spaceAbove > spaceBelow;
    const desiredWidth = Math.min(Math.max(rect.width, 132), Math.min(rect.width + 24, 220), viewportW - 16);
    const left = Math.max(8, Math.min(rect.left, viewportW - desiredWidth - 8));
    const maxHeight = Math.max(96, Math.min(200, openUp ? spaceAbove : spaceBelow));
    const arrowLeft = Math.max(16, Math.min(desiredWidth - 16, rect.left + Math.min(rect.width / 2, 48) - left));

    setMenuStyle({
      top: openUp ? rect.top - gap : rect.bottom + gap,
      left,
      width: desiredWidth,
      maxHeight,
      openUp,
      arrowLeft,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setIsFiltering(false);
    };

    const handleScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  const handleSelect = (opt: string) => {
    onChange(opt);
    setOpen(false);
    setIsFiltering(false);
    setActiveIndex(-1);
  };

  const trimmed = value.trim();
  const hasExactMatch = options.some((opt) => opt === trimmed);

  return (
    <div ref={containerRef} className={`relative min-w-0 ${className}`}>
      <input
        ref={inputRef}
        type="text"
        maxLength={maxLength}
        value={value}
        onFocus={() => {
          setIsFiltering(false);
          setActiveIndex(-1);
          setOpen(true);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setIsFiltering(true);
          setActiveIndex(-1);
          if (!open) setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            setIsFiltering(false);
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) {
              setOpen(true);
              setIsFiltering(false);
              setActiveIndex(0);
              return;
            }
            if (filteredOptions.length > 0) {
              setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
            }
            return;
          }
          if (e.key === 'ArrowUp') {
            if (!open || filteredOptions.length === 0) return;
            e.preventDefault();
            setActiveIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1));
            return;
          }
          if (e.key === 'Enter' && open && activeIndex >= 0 && filteredOptions[activeIndex]) {
            e.preventDefault();
            handleSelect(filteredOptions[activeIndex]);
          }
        }}
        placeholder={placeholder}
        className={`w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-2 pr-6 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 ${focusRingClass}`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="展开候选项"
        onMouseDown={(e) => {
          e.preventDefault();
          if (open && !isFiltering) {
            setOpen(false);
          } else {
            setIsFiltering(false);
            setActiveIndex(-1);
            setOpen(true);
            inputRef.current?.focus();
          }
        }}
        className="absolute right-0.5 top-1/2 -translate-y-1/2 w-5 h-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
      >
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        menuStyle &&
        (filteredOptions.length > 0 || (trimmed !== '' && !hasExactMatch)) &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: menuStyle.openUp ? undefined : menuStyle.top,
              bottom: menuStyle.openUp ? window.innerHeight - menuStyle.top : undefined,
              left: menuStyle.left,
              width: menuStyle.width,
              zIndex: 80,
            }}
            className="rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-[0_8px_24px_rgba(15,23,42,0.12)]"
          >
            {!menuStyle.openUp && (
              <span
                aria-hidden="true"
                style={{ left: menuStyle.arrowLeft }}
                className="pointer-events-none absolute -top-[5px] -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-white dark:bg-slate-900 border-l border-t border-slate-200/90 dark:border-slate-700"
              />
            )}
            <div
              style={{ maxHeight: menuStyle.maxHeight }}
              className="overflow-y-auto py-1 relative z-10"
            >
              {filteredOptions.map((opt, i) => {
                const isSelected = opt === trimmed;
                const isActive = i === activeIndex;
                return (
                  <button
                    key={opt}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(opt);
                    }}
                    onMouseEnter={() => setActiveIndex(i)}
                    className={`w-full px-2.5 py-1.5 text-left text-xs leading-snug truncate transition-colors ${
                      isActive
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200'
                        : isSelected
                          ? 'bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 font-medium'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
              {totalMatched > MAX_COMBO_RENDER_ITEMS && (
                <div className="px-2.5 py-1 text-[10.5px] text-slate-400 border-t border-slate-100 dark:border-slate-800">
                  共 {totalMatched} 项，输入关键词可筛选
                </div>
              )}
              {trimmed !== '' && !hasExactMatch && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(trimmed);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left text-[11px] leading-snug truncate text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 ${
                    filteredOptions.length > 0
                      ? 'border-t border-slate-100 dark:border-slate-800 mt-0.5 pt-1.5'
                      : ''
                  }`}
                >
                  使用自定义：<span className="font-medium text-slate-800 dark:text-slate-100">{trimmed}</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});

SearchableComboInput.displayName = 'SearchableComboInput';

interface ExperienceRowProps {
  index: number;
  row: EntityExperienceItem;
  periodOptions: string[];
  placeOptions: string[];
  onPatch: (index: number, patch: Partial<EntityExperienceItem>) => void;
  onRemove: (index: number) => void;
}

const ExperienceRow: React.FC<ExperienceRowProps> = React.memo(({
  index,
  row,
  periodOptions,
  placeOptions,
  onPatch,
  onRemove,
}) => {
  const handleTimeChange = useCallback(
    (nextTime: string) => onPatch(index, { time: nextTime }),
    [index, onPatch]
  );
  const handlePlaceChange = useCallback(
    (nextPlace: string) => onPatch(index, { place: nextPlace }),
    [index, onPatch]
  );

  return (
    <div className="grid grid-cols-12 gap-1.5 items-center">
      <SearchableComboInput
        value={row.time}
        options={periodOptions}
        placeholder="输入或选择时段"
        maxLength={40}
        className="col-span-5 sm:col-span-3"
        focusRingClass="focus:ring-sky-500/30"
        onChange={handleTimeChange}
      />
      <SearchableComboInput
        value={row.place || ''}
        options={placeOptions}
        placeholder="输入或选择地点"
        maxLength={60}
        className="col-span-6 sm:col-span-3"
        onChange={handlePlaceChange}
      />
      <button
        type="button"
        title="删除该条经历"
        onClick={() => onRemove(index)}
        className="col-span-1 sm:order-last h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      <input
        type="text"
        maxLength={240}
        value={row.event}
        onChange={(e) => onPatch(index, { event: e.target.value })}
        placeholder="事件、任职或转折…"
        className="col-span-12 sm:col-span-5 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
      />
    </div>
  );
});

ExperienceRow.displayName = 'ExperienceRow';

interface RelationRowProps {
  index: number;
  row: EntityRelationItem;
  personOptions: string[];
  relationTypeOptions: string[];
  onPatch: (index: number, patch: Partial<EntityRelationItem>) => void;
  onRemove: (index: number) => void;
}

const RelationRow: React.FC<RelationRowProps> = React.memo(({
  index,
  row,
  personOptions,
  relationTypeOptions,
  onPatch,
  onRemove,
}) => {
  const handleTargetChange = useCallback(
    (nextTarget: string) => onPatch(index, { target: nextTarget }),
    [index, onPatch]
  );
  const handleTypeChange = useCallback(
    (nextType: string) => onPatch(index, { type: nextType }),
    [index, onPatch]
  );

  return (
    <div className="grid grid-cols-12 gap-1.5 items-center">
      <SearchableComboInput
        value={row.target}
        options={personOptions}
        placeholder="输入或选择人物"
        maxLength={60}
        className="col-span-6 sm:col-span-4"
        onChange={handleTargetChange}
      />
      <SearchableComboInput
        value={row.type}
        options={relationTypeOptions}
        placeholder="输入或选择关系"
        maxLength={40}
        className="col-span-5 sm:col-span-3"
        onChange={handleTypeChange}
      />
      <button
        type="button"
        title="删除该条关系"
        onClick={() => onRemove(index)}
        className="col-span-1 sm:order-last h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      <input
        type="text"
        maxLength={160}
        value={row.note || ''}
        onChange={(e) => onPatch(index, { note: e.target.value })}
        placeholder="关系备注或阶段变化…"
        className="col-span-12 sm:col-span-4 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
      />
    </div>
  );
});

RelationRow.displayName = 'RelationRow';

interface PlaceChangeRowProps {
  index: number;
  row: EntityPlaceChangeItem;
  periodOptions: string[];
  placeOptions: string[];
  onPatch: (index: number, patch: Partial<EntityPlaceChangeItem>) => void;
  onRemove: (index: number) => void;
}

const PlaceChangeRow: React.FC<PlaceChangeRowProps> = React.memo(({
  index,
  row,
  periodOptions,
  placeOptions,
  onPatch,
  onRemove,
}) => {
  const handleTimeChange = useCallback(
    (nextVal: string) => onPatch(index, { time: nextVal }),
    [index, onPatch]
  );
  const handleNameOrStatusChange = useCallback(
    (nextVal: string) => onPatch(index, { nameOrStatus: nextVal }),
    [index, onPatch]
  );

  return (
    <div className="grid grid-cols-12 gap-1.5 items-center">
      <SearchableComboInput
        value={row.time}
        options={periodOptions}
        placeholder="输入或选择时段"
        maxLength={40}
        className="col-span-5 sm:col-span-3"
        focusRingClass="focus:ring-sky-500/30"
        onChange={handleTimeChange}
      />
      <SearchableComboInput
        value={row.nameOrStatus || ''}
        options={placeOptions}
        placeholder="输入或选择名称"
        maxLength={60}
        className="col-span-6 sm:col-span-3"
        focusRingClass="focus:ring-orange-500/30"
        onChange={handleNameOrStatusChange}
      />
      <button
        type="button"
        title="删除该条变迁"
        onClick={() => onRemove(index)}
        className="col-span-1 sm:order-last h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      <input
        type="text"
        maxLength={240}
        value={row.event}
        onChange={(e) => onPatch(index, { event: e.target.value })}
        placeholder="易名、归属更迭或重大事件…"
        className="col-span-12 sm:col-span-5 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
      />
    </div>
  );
});

PlaceChangeRow.displayName = 'PlaceChangeRow';

interface PlaceAffiliationRowProps {
  index: number;
  row: EntityPlaceAffiliationItem;
  isFiction: boolean;
  placeOptions: string[];
  onPatch: (index: number, patch: Partial<EntityPlaceAffiliationItem>) => void;
  onRemove: (index: number) => void;
}

const PlaceAffiliationRow: React.FC<PlaceAffiliationRowProps> = React.memo(({
  index,
  row,
  isFiction,
  placeOptions,
  onPatch,
  onRemove,
}) => {
  const handleParentChange = useCallback(
    (nextParent: string) => onPatch(index, { parent: nextParent }),
    [index, onPatch]
  );

  return (
    <div className="grid grid-cols-12 gap-1.5 items-center">
      <SearchableComboInput
        value={row.parent}
        options={placeOptions}
        placeholder={isFiction ? '如：菲托亚领 / 阿斯拉王国' : '如：晋国 / 河东道'}
        maxLength={60}
        className="col-span-6 sm:col-span-4"
        focusRingClass="focus:ring-orange-500/30"
        onChange={handleParentChange}
      />
      <input
        type="text"
        maxLength={40}
        value={row.period || ''}
        onChange={(e) => onPatch(index, { period: e.target.value })}
        placeholder={isFiction ? '如：第一卷' : '如：春秋时期'}
        className="col-span-5 sm:col-span-3 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
      />
      <button
        type="button"
        title="删除该条隶属"
        onClick={() => onRemove(index)}
        className="col-span-1 sm:order-last h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      <input
        type="text"
        maxLength={160}
        value={row.note || ''}
        onChange={(e) => onPatch(index, { note: e.target.value })}
        placeholder="辖治或从属说明…"
        className="col-span-12 sm:col-span-4 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
      />
    </div>
  );
});

PlaceAffiliationRow.displayName = 'PlaceAffiliationRow';

interface EntityComposerModalProps {
  draft: EntityComposerDraft | null;
  onChange: React.Dispatch<React.SetStateAction<EntityComposerDraft | null>>;
  onClose: () => void;
  onSave: (draft: EntityComposerDraft) => Promise<void>;
  bookTitle?: string;
  chapterTitle?: string;
  contextText?: string;
  personSuggestions?: string[];
  placeSuggestions?: string[];
  periodSuggestions?: string[];
  relationTypeSuggestions?: string[];
}

export const EntityComposerModal: React.FC<EntityComposerModalProps> = ({
  draft,
  onChange,
  onClose,
  onSave,
  bookTitle = '',
  chapterTitle = '',
  contextText = '',
  personSuggestions = [],
  placeSuggestions = [],
  periodSuggestions = [],
  relationTypeSuggestions = [],
}) => {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [showExperiences, setShowExperiences] = useState(false);
  const [showRelations, setShowRelations] = useState(false);
  const [showPlaceChanges, setShowPlaceChanges] = useState(false);
  const [showPlaceAffiliations, setShowPlaceAffiliations] = useState(false);
  const [bioPreview, setBioPreview] = useState(false);

  useEffect(() => {
    if (!draft) return;
    const hasDates =
      Boolean(draft.calendar) ||
      Boolean(draft.calendarDetail.trim()) ||
      hasAnyLifeDate(draft);
    setShowMoreDetails(hasDates);
    setShowExperiences(draft.experiences.length > 0);
    setShowRelations(draft.relations.length > 0);
    setShowPlaceChanges(draft.placeChanges.length > 0);
    setShowPlaceAffiliations(draft.placeAffiliations.length > 0);
    setBioPreview(false);
    setAiError(null);
  }, [draft?.markId, draft?.mode, draft?.paragraphId, draft?.name]);

  const draftNameTrimmed = draft?.name.trim() || '';
  const availablePersons = useMemo(
    () =>
      Array.from(new Set(personSuggestions.map((s) => s.trim()).filter(Boolean))).filter(
        (n) => n !== draftNameTrimmed
      ),
    [personSuggestions, draftNameTrimmed]
  );

  const availablePlaces = useMemo(
    () =>
      Array.from(new Set(placeSuggestions.map((s) => s.trim()).filter(Boolean))).filter(
        (n) => n !== draftNameTrimmed
      ),
    [placeSuggestions, draftNameTrimmed]
  );

  const availablePeriods = useMemo(
    () => Array.from(new Set(periodSuggestions.map((s) => s.trim()).filter(Boolean))),
    [periodSuggestions]
  );

  const availableRelationTypes = useMemo(
    () =>
      Array.from(
        new Set([
          ...PERSON_RELATION_PRESETS,
          ...relationTypeSuggestions.map((s) => s.trim()).filter(Boolean),
        ])
      ),
    [relationTypeSuggestions]
  );

  const handlePatchExperience = useCallback(
    (index: number, patch: Partial<EntityExperienceItem>) => {
      onChange((prev) => {
        if (!prev) return prev;
        const next = prev.experiences.slice();
        next[index] = { ...next[index], ...patch };
        return { ...prev, experiences: next };
      });
    },
    [onChange]
  );

  const handleRemoveExperience = useCallback(
    (index: number) => {
      onChange((prev) =>
        prev
          ? { ...prev, experiences: prev.experiences.filter((_, i) => i !== index) }
          : prev
      );
    },
    [onChange]
  );

  const handlePatchRelation = useCallback(
    (index: number, patch: Partial<EntityRelationItem>) => {
      onChange((prev) => {
        if (!prev) return prev;
        const next = prev.relations.slice();
        next[index] = { ...next[index], ...patch };
        return { ...prev, relations: next };
      });
    },
    [onChange]
  );

  const handleRemoveRelation = useCallback(
    (index: number) => {
      onChange((prev) =>
        prev ? { ...prev, relations: prev.relations.filter((_, i) => i !== index) } : prev
      );
    },
    [onChange]
  );

  const handlePatchPlaceChange = useCallback(
    (index: number, patch: Partial<EntityPlaceChangeItem>) => {
      onChange((prev) => {
        if (!prev) return prev;
        const next = prev.placeChanges.slice();
        next[index] = { ...next[index], ...patch };
        return { ...prev, placeChanges: next };
      });
    },
    [onChange]
  );

  const handleRemovePlaceChange = useCallback(
    (index: number) => {
      onChange((prev) =>
        prev
          ? { ...prev, placeChanges: prev.placeChanges.filter((_, i) => i !== index) }
          : prev
      );
    },
    [onChange]
  );

  const handlePatchPlaceAffiliation = useCallback(
    (index: number, patch: Partial<EntityPlaceAffiliationItem>) => {
      onChange((prev) => {
        if (!prev) return prev;
        const next = prev.placeAffiliations.slice();
        next[index] = { ...next[index], ...patch };
        return { ...prev, placeAffiliations: next };
      });
    },
    [onChange]
  );

  const handleRemovePlaceAffiliation = useCallback(
    (index: number) => {
      onChange((prev) =>
        prev
          ? {
              ...prev,
              placeAffiliations: prev.placeAffiliations.filter((_, i) => i !== index),
            }
          : prev
      );
    },
    [onChange]
  );

  if (!draft) return null;

  const isPlace = draft.category === 'place';
  const isTerm = draft.category === 'term';
  const isPeriod = draft.category === 'period';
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
        className="max-w-2xl w-full max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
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
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-8 grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChange({ ...draft, category: 'person' })}
                className={`py-1.5 px-1 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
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
                className={`py-1.5 px-1 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  draft.category === 'place'
                    ? 'bg-white dark:bg-slate-700 text-orange-600 dark:text-orange-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>地点卡</span>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...draft, category: 'term' })}
                className={`py-1.5 px-1 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  draft.category === 'term'
                    ? 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <Tag className="w-3.5 h-3.5 shrink-0" />
                <span>名词卡</span>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...draft, category: 'period' })}
                className={`py-1.5 px-1 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  draft.category === 'period'
                    ? 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-300 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <Hourglass className="w-3.5 h-3.5 shrink-0" />
                <span>时段卡</span>
              </button>
            </div>

            <div className="sm:col-span-4 grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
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
                  : isTerm
                    ? isFiction
                      ? '专有名词 / 设定词条 *'
                      : '专有名词 / 典章名物 *'
                    : isPeriod
                      ? isFiction
                        ? '时段 / 纪年 / 篇章名称 *'
                        : '时段 / 年号 / 纪年名称 *'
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
                  : isTerm
                    ? isFiction
                      ? '如：米里斯教团、无咏唱魔术、魔石'
                      : '如：九品中正制、郡县制、太史公'
                    : isPeriod
                      ? isFiction
                        ? '如：甲龙历407年、转移事件前、学院篇'
                        : '如：贞观之治、春秋末年、永和九年'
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
          {isPlace || isTerm || isPeriod ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {isPlace
                    ? isFiction
                      ? '所属界域（选填）'
                      : '古今地望（选填）'
                    : isPeriod
                      ? isFiction
                        ? '起止跨度 / 卷数（选填）'
                        : '起止年份 / 跨度（选填）'
                      : isFiction
                        ? '词条类别（选填）'
                        : '名物类别（选填）'}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.subLabel}
                  onChange={(e) => onChange({ ...draft, subLabel: e.target.value })}
                  placeholder={
                    isPlace
                      ? isFiction
                        ? '如：菲托亚领'
                        : '如：今山西太原'
                      : isPeriod
                        ? isFiction
                          ? '如：甲龙历407-410 / 第1-3卷'
                          : '如：627-649 / 前453-前403'
                        : isFiction
                          ? '如：魔术体系 / 组织势力 / 神器'
                          : '如：官职制度 / 礼制器物 / 事件'
                  }
                  className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {isPlace
                    ? isFiction
                      ? '场景 / 势力（选填）'
                      : '地理定位（选填）'
                    : isPeriod
                      ? isFiction
                        ? '所属纪元 / 阶段（选填）'
                        : '所属朝代 / 阶段（选填）'
                      : isFiction
                        ? '所属体系 / 势力（选填）'
                        : '所属朝代 / 领域（选填）'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.role}
                  onChange={(e) => onChange({ ...draft, role: e.target.value })}
                  placeholder={
                    isPlace
                      ? isFiction
                        ? '如：边境村落'
                        : '如：战国赵地重镇'
                      : isPeriod
                        ? isFiction
                          ? '如：少年成长篇 · 转移前'
                          : '如：唐初 · 太宗朝'
                        : isFiction
                          ? '如：米里斯教团 · 核心教义'
                          : '如：秦汉中央官制'
                  }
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

          {/* Person Structured Tables: Experiences & Relations */}
          {!isPlace && !isTerm && !isPeriod && (
            <div className="space-y-2.5">
              {/* 1. 人物经历表 */}
              {!showExperiences ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowExperiences(true);
                    if (draft.experiences.length === 0) {
                      onChange({
                        ...draft,
                        experiences: [{ time: '', place: '', event: '' }],
                      });
                    }
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 hover:border-indigo-300 text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 flex items-center justify-between transition-colors"
                >
                  <span>
                    {draft.experiences.length > 0
                      ? `人物经历表（${draft.experiences.length} 条）`
                      : '添加人物经历表（选填）'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowExperiences(false)}
                      className="text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:text-indigo-600"
                    >
                      <span>人物经历表（{draft.experiences.length}/{MAX_ENTITY_EXPERIENCES}）</span>
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      disabled={draft.experiences.length >= MAX_ENTITY_EXPERIENCES}
                      onClick={() =>
                        onChange({
                          ...draft,
                          experiences: [...draft.experiences, { time: '', place: '', event: '' }],
                        })
                      }
                      className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                      <span>添加经历</span>
                    </button>
                  </div>

                  {draft.experiences.length === 0 ? (
                    <p className="text-[11px] text-slate-400">点击右上角“添加经历”记录生平或剧情节点。</p>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="hidden sm:grid grid-cols-12 gap-1.5 px-1 text-[10.5px] font-medium text-slate-400">
                        <span className="col-span-3">时间 / 时期</span>
                        <span className="col-span-3">地点（选填）</span>
                        <span className="col-span-5">经历 / 事迹</span>
                        <span className="col-span-1" />
                      </div>
                      <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-1">
                        {draft.experiences.map((row, idx) => (
                          <ExperienceRow
                            key={idx}
                            index={idx}
                            row={row}
                            periodOptions={availablePeriods}
                            placeOptions={availablePlaces}
                            onPatch={handlePatchExperience}
                            onRemove={handleRemoveExperience}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 2. 人物关系 */}
              {!showRelations ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowRelations(true);
                    if (draft.relations.length === 0) {
                      onChange({
                        ...draft,
                        relations: [{ target: '', type: '', note: '' }],
                      });
                    }
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 hover:border-indigo-300 text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 flex items-center justify-between transition-colors"
                >
                  <span>
                    {draft.relations.length > 0
                      ? `人物关系（${draft.relations.length} 条）`
                      : '添加人物关系（选填）'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRelations(false)}
                      className="text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:text-indigo-600"
                    >
                      <span>人物关系（{draft.relations.length}/{MAX_ENTITY_RELATIONS}）</span>
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      disabled={draft.relations.length >= MAX_ENTITY_RELATIONS}
                      onClick={() =>
                        onChange({
                          ...draft,
                          relations: [...draft.relations, { target: '', type: '', note: '' }],
                        })
                      }
                      className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-300 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 flex items-center gap-0.5 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                      <span>添加关系</span>
                    </button>
                  </div>

                  {draft.relations.length === 0 ? (
                    <p className="text-[11px] text-slate-400">点击右上角“添加关系”关联其他人物。</p>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="hidden sm:grid grid-cols-12 gap-1.5 px-1 text-[10.5px] font-medium text-slate-400">
                        <span className="col-span-4">相关人物</span>
                        <span className="col-span-3">关系类型</span>
                        <span className="col-span-4">说明（选填）</span>
                        <span className="col-span-1" />
                      </div>
                      <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-1">
                        {draft.relations.map((row, idx) => (
                          <RelationRow
                            key={idx}
                            index={idx}
                            row={row}
                            personOptions={availablePersons}
                            relationTypeOptions={availableRelationTypes}
                            onPatch={handlePatchRelation}
                            onRemove={handleRemoveRelation}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Place Structured Tables: Changes & Affiliations */}
          {isPlace && (
            <div className="space-y-2.5">
              {/* 1. 地点变迁表 */}
              {!showPlaceChanges ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowPlaceChanges(true);
                    if (draft.placeChanges.length === 0) {
                      onChange({
                        ...draft,
                        placeChanges: [{ time: '', nameOrStatus: '', event: '' }],
                      });
                    }
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 hover:border-orange-300 text-xs text-slate-500 dark:text-slate-400 hover:text-orange-600 flex items-center justify-between transition-colors"
                >
                  <span>
                    {draft.placeChanges.length > 0
                      ? `地点变迁表（${draft.placeChanges.length} 条）`
                      : '添加地点变迁表（选填）'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPlaceChanges(false)}
                      className="text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:text-orange-600"
                    >
                      <span>地点变迁表（{draft.placeChanges.length}/{MAX_ENTITY_PLACE_CHANGES}）</span>
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      disabled={draft.placeChanges.length >= MAX_ENTITY_PLACE_CHANGES}
                      onClick={() =>
                        onChange({
                          ...draft,
                          placeChanges: [
                            ...draft.placeChanges,
                            { time: '', nameOrStatus: '', event: '' },
                          ],
                        })
                      }
                      className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-300 text-[11px] font-medium text-orange-600 dark:text-orange-400 flex items-center gap-0.5 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                      <span>添加变迁</span>
                    </button>
                  </div>

                  {draft.placeChanges.length === 0 ? (
                    <p className="text-[11px] text-slate-400">点击右上角“添加变迁”记录古今沿革、易名或剧情变化。</p>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="hidden sm:grid grid-cols-12 gap-1.5 px-1 text-[10.5px] font-medium text-slate-400">
                        <span className="col-span-3">时期 / 年代</span>
                        <span className="col-span-3">名称 / 建制（选填）</span>
                        <span className="col-span-5">变迁说明</span>
                        <span className="col-span-1" />
                      </div>
                      <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-1">
                        {draft.placeChanges.map((row, idx) => (
                          <PlaceChangeRow
                            key={idx}
                            index={idx}
                            row={row}
                            periodOptions={availablePeriods}
                            placeOptions={availablePlaces}
                            onPatch={handlePatchPlaceChange}
                            onRemove={handleRemovePlaceChange}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 2. 地点隶属关系 */}
              {!showPlaceAffiliations ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowPlaceAffiliations(true);
                    if (draft.placeAffiliations.length === 0) {
                      onChange({
                        ...draft,
                        placeAffiliations: [{ parent: '', period: '', note: '' }],
                      });
                    }
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 hover:border-orange-300 text-xs text-slate-500 dark:text-slate-400 hover:text-orange-600 flex items-center justify-between transition-colors"
                >
                  <span>
                    {draft.placeAffiliations.length > 0
                      ? `地点隶属关系（${draft.placeAffiliations.length} 条）`
                      : '添加地点隶属关系（选填）'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPlaceAffiliations(false)}
                      className="text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:text-orange-600"
                    >
                      <span>
                        地点隶属关系（{draft.placeAffiliations.length}/{MAX_ENTITY_PLACE_AFFILIATIONS}）
                      </span>
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      disabled={draft.placeAffiliations.length >= MAX_ENTITY_PLACE_AFFILIATIONS}
                      onClick={() =>
                        onChange({
                          ...draft,
                          placeAffiliations: [
                            ...draft.placeAffiliations,
                            { parent: '', period: '', note: '' },
                          ],
                        })
                      }
                      className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-orange-300 text-[11px] font-medium text-orange-600 dark:text-orange-400 flex items-center gap-0.5 disabled:opacity-40"
                    >
                      <Plus className="w-3 h-3" />
                      <span>添加隶属</span>
                    </button>
                  </div>

                  {draft.placeAffiliations.length === 0 ? (
                    <p className="text-[11px] text-slate-400">点击右上角“添加隶属”记录所属上级地区、政权或势力。</p>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="hidden sm:grid grid-cols-12 gap-1.5 px-1 text-[10.5px] font-medium text-slate-400">
                        <span className="col-span-4">隶属于（上级地点 / 势力）</span>
                        <span className="col-span-3">时期（选填）</span>
                        <span className="col-span-4">备注（选填）</span>
                        <span className="col-span-1" />
                      </div>
                      <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-1">
                        {draft.placeAffiliations.map((row, idx) => (
                          <PlaceAffiliationRow
                            key={idx}
                            index={idx}
                            row={row}
                            isFiction={isFiction}
                            placeOptions={availablePlaces}
                            onPatch={handlePatchPlaceAffiliation}
                            onRemove={handleRemovePlaceAffiliation}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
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
                    : isTerm
                      ? isFiction
                        ? '记下设定释义、运作规则或相关剧情…（支持 **加粗**、- 列表、> 引用等 Markdown）'
                        : '写下术语释义、渊源流变或典籍语境…（支持 **加粗**、- 列表、> 引用等 Markdown）'
                      : isPeriod
                        ? isFiction
                          ? '记下该时段背景格局、关键事件或人物走向…（支持 **加粗**、- 列表、> 引用等 Markdown）'
                          : '写下此时段的时代背景、重大事件或年表脉络…（支持 **加粗**、- 列表、> 引用等 Markdown）'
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
                : isTerm
                  ? 'bg-teal-600 hover:bg-teal-700'
                  : isPeriod
                    ? 'bg-sky-600 hover:bg-sky-700'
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
