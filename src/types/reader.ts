export type HighlightColor = 'amber' | 'blue' | 'emerald' | 'rose';
export type FontSizeOption = 'sm' | 'md' | 'lg';
export type PaperTheme = 'clean' | 'paper' | 'dark';
export type ActiveTab = 'reader' | 'bookshelf' | 'mindmap' | 'entities' | 'chronicle';
export type AiMode = 'assistant' | 'council';
export type BookFormat = 'classic' | 'epub' | 'txt' | 'md' | 'custom';

export type EntityCategory = 'person' | 'place' | 'term' | 'period';
export type EntityDomainMode = 'classic' | 'fiction';
export type EntityCalendar = '' | '公历' | '农历' | '年号纪年' | '干支纪年' | '其他';

export interface EntityInfo {
  id: string;
  name: string;
  eraOrDates?: string;
  role: string;
  bio: string;
  category?: EntityCategory;
}

export interface EntityExperienceItem {
  time: string;
  place?: string;
  event: string;
}

export interface EntityRelationItem {
  target: string;
  type: string;
  note?: string;
}

export interface EntityPlaceChangeItem {
  time: string;
  nameOrStatus?: string;
  event: string;
}

export interface EntityPlaceAffiliationItem {
  parent: string;
  period?: string;
  note?: string;
}

export interface UserEntityMark {
  id: string;
  ownerId: string;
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
  createdAtMs: number;
  updatedAtMs: number;
}

export interface InlineComment {
  id: string;
  author: string;
  content: string;
}

export interface TextSegment {
  type: 'text' | 'entity' | 'comment';
  text: string;
  entityId?: string;
  subLabel?: string;
  commentId?: string;
}

export interface ScholarNote {
  id: string;
  source: string;
  author: string;
  title: string;
  content: string;
}

export interface ParagraphImage {
  src: string;
  alt?: string;
  assetId?: string;
}

export interface ParagraphData {
  id: string;
  indexLabel: string;
  originalText: string;
  segments?: TextSegment[];
  translation: string;
  editionLabel?: string;
  topicTags: string[];
  themeTitle?: string;
  isHeading?: boolean;
  tocLevel?: 1 | 2 | 3;
  linkTarget?: {
    chapterId: string;
    paragraphId?: string;
  };
  scholarNotes?: ScholarNote[];
  images?: ParagraphImage[];
}

export interface ChapterData {
  id: string;
  bookId: string;
  volumeId: string;
  volumeTitle: string;
  sectionTitle: string;
  chapterTitle: string;
  eraLabel: string;
  paragraphs: ParagraphData[];
  suggestedQuestions: string[];
  isCustom?: boolean;
  isContentsPage?: boolean;
}

export interface BookData {
  id: string;
  title: string;
  authorLine: string;
  era: string;
  description: string;
  chapters: ChapterData[];
  entities: Record<string, EntityInfo>;
  inlineComments: Record<string, InlineComment>;
  isCustom?: boolean;
  format?: BookFormat;
  coverTone?: 'cobalt' | 'sage' | 'amber' | 'plum' | 'teal';
  coverImage?: string;
  coverAssetId?: string;
}

export interface AnnotationItem {
  id: string;
  ownerId: string;
  bookId: string;
  chapterId: string;
  paragraphId: string;
  quote: string;
  note: string;
  color: HighlightColor;
  tags: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface BookmarkItem {
  id: string;
  ownerId: string;
  bookId: string;
  chapterId: string;
  paragraphId: string;
  isStarred: boolean;
  customTags: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserParagraphTranslation {
  id: string;
  ownerId: string;
  bookId: string;
  chapterId: string;
  paragraphId: string;
  content: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AiHistoryEntry {
  id: string;
  ownerId: string;
  bookId: string;
  chapterId: string;
  mode: AiMode;
  question: string;
  answer: string;
  createdAtMs: number;
}

export interface ReaderPreferences {
  fontSize: FontSizeOption;
  showTranslation: boolean;
  showInlineNotes: boolean;
  paperTheme: PaperTheme;
  autoCleanCache?: boolean;
}
