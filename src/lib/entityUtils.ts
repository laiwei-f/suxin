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

export const ENTITY_CALENDARS: { value: EntityCalendar; label: string }[] = [
  { value: '', label: '未注明历法' },
  { value: '公历', label: '公历' },
  { value: '农历', label: '农历' },
  { value: '年号纪年', label: '年号纪年' },
  { value: '干支纪年', label: '干支纪年' },
  { value: '其他', label: '其他历法' },
];

export function normalizeCalendar(val: unknown): EntityCalendar {
  const s = String(val || '').trim();
  if (s === '公历' || s === '农历' || s === '年号纪年' || s === '干支纪年' || s === '其他') {
    return s;
  }
  return '';
}

export function normalizeDomainMode(val: unknown): EntityDomainMode {
  return val === 'fiction' ? 'fiction' : 'classic';
}

export function normalizeEntityCategory(val: unknown): EntityCategory {
  if (val === 'place') return 'place';
  if (val === 'term') return 'term';
  if (val === 'period') return 'period';
  return 'person';
}

export const MAX_ENTITY_EXPERIENCES = 60;
export const MAX_ENTITY_RELATIONS = 60;
export const MAX_ENTITY_PLACE_CHANGES = 60;
export const MAX_ENTITY_PLACE_AFFILIATIONS = 60;

export function normalizeExperiences(val: unknown): EntityExperienceItem[] {
  if (!Array.isArray(val)) return [];
  const out: EntityExperienceItem[] = [];
  for (const raw of val) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const time = String(item.time || '').trim().slice(0, 40);
    const place = String(item.place || '').trim().slice(0, 60);
    const event = String(item.event || '').trim().slice(0, 240);
    if (!time && !place && !event) continue;
    out.push(place ? { time, place, event } : { time, event });
    if (out.length >= MAX_ENTITY_EXPERIENCES) break;
  }
  return out;
}

export function normalizeRelations(val: unknown): EntityRelationItem[] {
  if (!Array.isArray(val)) return [];
  const out: EntityRelationItem[] = [];
  for (const raw of val) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const target = String(item.target || '').trim().slice(0, 60);
    const type = String(item.type || '').trim().slice(0, 40);
    const note = String(item.note || '').trim().slice(0, 160);
    if (!target && !type && !note) continue;
    out.push(note ? { target, type, note } : { target, type });
    if (out.length >= MAX_ENTITY_RELATIONS) break;
  }
  return out;
}

export function normalizePlaceChanges(val: unknown): EntityPlaceChangeItem[] {
  if (!Array.isArray(val)) return [];
  const out: EntityPlaceChangeItem[] = [];
  for (const raw of val) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const time = String(item.time || '').trim().slice(0, 40);
    const nameOrStatus = String(item.nameOrStatus || '').trim().slice(0, 60);
    const event = String(item.event || '').trim().slice(0, 240);
    if (!time && !nameOrStatus && !event) continue;
    out.push(nameOrStatus ? { time, nameOrStatus, event } : { time, event });
    if (out.length >= MAX_ENTITY_PLACE_CHANGES) break;
  }
  return out;
}

export function normalizePlaceAffiliations(val: unknown): EntityPlaceAffiliationItem[] {
  if (!Array.isArray(val)) return [];
  const out: EntityPlaceAffiliationItem[] = [];
  for (const raw of val) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const parent = String(item.parent || '').trim().slice(0, 60);
    const period = String(item.period || '').trim().slice(0, 40);
    const note = String(item.note || '').trim().slice(0, 160);
    if (!parent && !period && !note) continue;
    out.push({
      parent,
      ...(period ? { period } : {}),
      ...(note ? { note } : {}),
    });
    if (out.length >= MAX_ENTITY_PLACE_AFFILIATIONS) break;
  }
  return out;
}

export const PERSON_RELATION_PRESETS = [
  '父子',
  '母子',
  '夫妻',
  '兄弟',
  '姐妹',
  '家族成员',
  '师徒',
  '君臣',
  '上司',
  '下属',
  '同僚',
  '好友',
  '盟友',
  '恋人',
  '对手',
  '仇敌',
];

export function guessBookDomainMode(book?: BookData | null): EntityDomainMode {
  if (!book) return 'classic';
  if (!book.isCustom) return 'classic';
  const hay = `${book.title} ${book.era} ${book.authorLine} ${book.description}`;
  if (
    /先秦|秦汉|三国|魏晋|南北朝|隋唐|宋元|明清|文言|古籍|史记|资治通鉴|论语|诗经|春秋|左传/.test(
      hay
    )
  ) {
    return 'classic';
  }
  return 'fiction';
}

export function formatCalendarLabel(calendar?: EntityCalendar, calendarDetail?: string): string {
  const cal = normalizeCalendar(calendar);
  const detail = (calendarDetail || '').trim();
  if (cal === '其他') return detail || '其他历法';
  if (!cal) return detail || '';
  return detail ? `${cal}·${detail}` : cal;
}

function formatYearPart(raw?: string, era?: string, calendar?: EntityCalendar): string {
  const s = (raw || '').trim();
  const e = (era || '').trim();

  if (!s && !e) return '';
  if (s === '?' || s === '？') return e ? `${e}?` : '?';

  if (calendar === '公历') {
    const cleanNum = s.replace(/^公元前?\s*/, '');
    if (!cleanNum) return e;
    const prefix = e === '公元前' && !/^前|^-/.test(cleanNum) ? '公元前' : e === '公元' ? '' : '';
    const base = /年$/.test(cleanNum) ? cleanNum : `${cleanNum}年`;
    return `${prefix}${base}`;
  }

  if (calendar === '年号纪年') {
    const cleanEra = e === '公元' || e === '公元前' ? '' : e;
    const yr = !s ? '' : /年$/.test(s) ? s : `${s}年`;
    return `${cleanEra}${yr}`;
  }

  if (calendar === '干支纪年') {
    const cleanEra = e === '公元' || e === '公元前' ? '' : e;
    const yr = !s ? '' : /年$/.test(s) ? s : `${s}年`;
    if (cleanEra && yr) return `${yr}（${cleanEra}）`;
    return yr || cleanEra;
  }

  const yr = !s
    ? ''
    : /年$/.test(s)
      ? s
      : /^[\-−]?\d+$/.test(s) || /^前\d+$/.test(s) || /^公元前?\d+$/.test(s)
        ? `${s}年`
        : s;
  return [e, yr].filter(Boolean).join('');
}

function formatMonthPart(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/月$/.test(s)) return s;
  if (/^\d+$/.test(s)) return `${Number(s)}月`;
  return s;
}

function formatDayPart(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/[日号]$/.test(s)) return s;
  if (/^\d+$/.test(s)) return `${Number(s)}日`;
  return s;
}

export function formatLifeDate(
  year?: string,
  month?: string,
  day?: string,
  era?: string,
  calendar?: EntityCalendar
): string {
  const y = formatYearPart(year, era, calendar);
  const m = formatMonthPart(month);
  const d = formatDayPart(day);
  if (!y && !m && !d) return '';
  return [y, m, d].filter(Boolean).join('');
}

export function buildCompactYearToken(
  year?: string,
  month?: string,
  day?: string,
  era?: string,
  calendar?: EntityCalendar
): string {
  const y = (year || '').trim().replace(/年$/, '');
  const m = (month || '').trim().replace(/月$/, '');
  const d = (day || '').trim().replace(/[日号]$/, '');
  const e = (era || '').trim();

  if (y) {
    if (calendar === '公历' && e === '公元前' && !/^前|^-/.test(y)) {
      return `前${y}`;
    }
    if (calendar === '年号纪年' && e) {
      return `${e}${y}`.slice(0, 20);
    }
    if (m && d && /^\d+$/.test(y) && /^\d+$/.test(m) && /^\d+$/.test(d)) {
      return `${y}.${m}.${d}`;
    }
    return y;
  }
  if (e && (m || d)) {
    return `${e}${[formatMonthPart(m), formatDayPart(d)].filter(Boolean).join('')}`;
  }
  if (m || d) {
    return [formatMonthPart(m), formatDayPart(d)].filter(Boolean).join('');
  }
  return e;
}

export function buildInlineLifeSpanText(input: {
  calendar?: EntityCalendar;
  birthEra?: string;
  birthYear?: string;
  birthMonth?: string;
  birthDay?: string;
  deathEra?: string;
  deathYear?: string;
  deathMonth?: string;
  deathDay?: string;
}): string {
  const bToken = buildCompactYearToken(
    input.birthYear,
    input.birthMonth,
    input.birthDay,
    input.birthEra,
    input.calendar
  );
  const dToken = buildCompactYearToken(
    input.deathYear,
    input.deathMonth,
    input.deathDay,
    input.deathEra,
    input.calendar
  );

  if (bToken && dToken) {
    return `${bToken}-${dToken}`.slice(0, 60);
  }
  if (bToken) {
    return `生于${bToken}`.slice(0, 60);
  }
  if (dToken) {
    return `卒于${dToken}`.slice(0, 60);
  }
  return '';
}

export function getPersonStatusNote(
  mark: Pick<
    UserEntityMark,
    | 'category'
    | 'subLabel'
    | 'calendar'
    | 'birthEra'
    | 'birthYear'
    | 'birthMonth'
    | 'birthDay'
    | 'deathEra'
    | 'deathYear'
    | 'deathMonth'
    | 'deathDay'
  >
): string {
  const raw = (mark.subLabel || '').trim();
  if (!raw || mark.category !== 'person') return raw;
  if (hasAnyLifeDate(mark)) {
    const bToken = buildCompactYearToken(
      mark.birthYear,
      mark.birthMonth,
      mark.birthDay,
      mark.birthEra,
      mark.calendar
    );
    const dToken = buildCompactYearToken(
      mark.deathYear,
      mark.deathMonth,
      mark.deathDay,
      mark.deathEra,
      mark.calendar
    );
    const legacy = `${bToken || '?'} - ${dToken || '?'}`;
    const compact = bToken && dToken ? `${bToken}-${dToken}` : '';
    if (
      raw === legacy ||
      (compact && raw === compact) ||
      (bToken && (raw === bToken || raw === `生于${bToken}`)) ||
      (dToken && (raw === dToken || raw === `卒于${dToken}`))
    ) {
      return '';
    }
  }
  return raw;
}

export function getEntityInlineDisplayText(
  mark: Pick<
    UserEntityMark,
    | 'category'
    | 'domainMode'
    | 'subLabel'
    | 'courtesyName'
    | 'calendar'
    | 'birthEra'
    | 'birthYear'
    | 'birthMonth'
    | 'birthDay'
    | 'deathEra'
    | 'deathYear'
    | 'deathMonth'
    | 'deathDay'
  >
): string {
  if (mark.category === 'place' || mark.category === 'term' || mark.category === 'period') {
    return (mark.subLabel || '').trim();
  }

  const mode = normalizeDomainMode(mark.domainMode);
  const lifeSpan = buildInlineLifeSpanText(mark);
  const rawSub = (mark.subLabel || '').trim();
  const legacyYearFallback =
    !lifeSpan && rawSub && /^(?:公元)?前?\d{1,4}(?:\.\d{1,2}){0,2}(?:\s*[-–—~至]\s*(?:(?:公元)?前?\d{1,4}(?:\.\d{1,2}){0,2}|\?))?$/.test(rawSub)
      ? rawSub
      : '';

  if (mode === 'fiction') {
    return lifeSpan || legacyYearFallback;
  }

  const courtesy = (mark.courtesyName || '').trim();
  const resolvedLife = lifeSpan || legacyYearFallback;
  if (courtesy && resolvedLife) {
    return `${courtesy} · ${resolvedLife}`;
  }
  if (resolvedLife) return resolvedLife;
  if (courtesy) return courtesy;
  return '';
}

/**
 * Parse a year/era string (e.g. "前445", "公元前396年", "-202", "1881") into a signed integer for chronological sorting.
 */
export function parseNumericYear(raw?: string, era?: string): number | null {
  const s = (raw || '').trim();
  const e = (era || '').trim();

  if (e === '公元前' && /^\d+$/.test(s)) {
    return -Number(s);
  }
  if (e && /前\s*\d+/.test(e)) {
    const m = e.match(/前\s*(\d+)/);
    if (m) return -Number(m[1]);
  }

  if (!s || s === '?' || s === '？') return null;
  const bceMatch = s.match(/^(?:公元)?前\s*(\d+)/);
  if (bceMatch) return -Number(bceMatch[1]);
  const negMatch = s.match(/^[\-−]\s*(\d+)/);
  if (negMatch) return -Number(negMatch[1]);
  const ceMatch = s.match(/^(?:公元)?\s*(\d{1,4})/);
  if (ceMatch) return Number(ceMatch[1]);
  return null;
}

export function extractLifeSortYears(item: {
  birthEra?: string;
  birthYear?: string;
  deathEra?: string;
  deathYear?: string;
  subLabel?: string;
}): { birthSortYear: number | null; deathSortYear: number | null } {
  let birthSortYear = parseNumericYear(item.birthYear, item.birthEra);
  let deathSortYear = parseNumericYear(item.deathYear, item.deathEra);

  if (birthSortYear === null && deathSortYear === null && item.subLabel) {
    const sub = item.subLabel.trim();
    const pair = sub.split(/\s*[-–—~至]\s*/);
    if (pair.length >= 2) {
      birthSortYear = parseNumericYear(pair[0]);
      deathSortYear = parseNumericYear(pair[1]);
    } else {
      birthSortYear = parseNumericYear(sub);
    }
  }
  return { birthSortYear, deathSortYear };
}

export function hasAnyLifeDate(
  mark: Pick<
    UserEntityMark,
    | 'birthEra'
    | 'birthYear'
    | 'birthMonth'
    | 'birthDay'
    | 'deathEra'
    | 'deathYear'
    | 'deathMonth'
    | 'deathDay'
  >
): boolean {
  return Boolean(
    mark.birthEra?.trim() ||
      mark.birthYear?.trim() ||
      mark.birthMonth?.trim() ||
      mark.birthDay?.trim() ||
      mark.deathEra?.trim() ||
      mark.deathYear?.trim() ||
      mark.deathMonth?.trim() ||
      mark.deathDay?.trim()
  );
}

/**
 * Determines whether a user entity card highlights all matching occurrences across the entire book.
 * Legacy marks without an explicit flag default to book-wide matching for 2+ character names
 * to avoid accidentally highlighting single common characters everywhere.
 */
export function isEntityAppliedToBook(
  mark: Pick<UserEntityMark, 'applyToBook' | 'name'>
): boolean {
  if (typeof mark.applyToBook === 'boolean') return mark.applyToBook;
  return mark.name.trim().length >= 2;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

