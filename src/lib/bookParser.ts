import JSZip from 'jszip';
import { BookFormat, ParagraphImage } from '../types/reader';

export interface ParsedParagraphBlock {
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
  images?: ParagraphImage[];
}

export interface ParsedChapter {
  volumeTitle: string;
  chapterTitle: string;
  eraLabel: string;
  paragraphs: ParsedParagraphBlock[];
  isContentsPage?: boolean;
}

export interface ParsedBookResult {
  title: string;
  author: string;
  era: string;
  description: string;
  format: BookFormat;
  coverImage?: string;
  coverAssetId?: string;
  assetBlobs?: Record<string, Blob>;
  totalImageRefs?: number;
  chapters: ParsedChapter[];
}

export interface ParseProgressInfo {
  current: number;
  total: number;
  stage: string;
}

const MAX_BOOK_CHAPTERS = 3000;
const MAX_PARAS_PER_CHAPTER = 500;

const CHAPTER_HEADING_RE =
  /^(第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[章回卷节篇话幕集部](?:[\s　:：—\-].*)?|Chapter\s+[0-9IVXLC]+.*|#{1,3}\s+.+|(?:序章|序言|引言|引子|楔子|间章|幕间|终章|尾声|番外|外传|后记|附录)(?:[\s　:：—\-].*)?)$/i;

const STANDALONE_CHAPTER_MARKER_RE =
  /^(?:第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[章回卷节篇话幕集部](?:\s*[:：、.\-—])?|卷\s*[零一二三四五六七八九十百千万0-9]+(?:\s*[:：、.\-—])?|(?:序章|序言|引言|引子|楔子|间章|幕间|终章|尾声|番外(?:\s*[一二三四五六七八九十0-9]+)?|外传|后记|附录)(?:\s*[:：、.\-—])?|(?:Chapter|Part|Book|Volume|Section)\s+[0-9IVXLC]+(?:\s*[:：.\-—])?|(?:Prologue|Epilogue|Interlude)\s*[:：.\-—]?)$/i;

const CONTENTS_TITLE_RE =
  /^(?:contents|table\s+of\s+contents|目\s*录|总\s*目|篇\s*目)$/i;

const MAJOR_TOC_ENTRY_RE =
  /^(?:第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[部卷篇章]|卷\s*[零一二三四五六七八九十百千万0-9]+|外传|番外|后记|附录|尾声|终章|(?:Part|Book|Volume|Chapter|Appendix|Afterword)\b)/i;

const MINOR_TOC_ENTRY_RE =
  /^(?:第\s*[零一二三四五六七八九十百千万两〇0-9]+\s*[话节回幕]|序章|序言|引子|楔子|间章|幕间|Prologue\b|Interlude\b)/i;

function cleanTextPreserveFormat(raw: string): string {
  return raw
    .replace(/[ \t\r\n]+/g, ' ')
    .replace(/^[ \t\r\n\u3000\u00A0]+|[ \t\r\n\u3000\u00A0]+$/g, '');
}

function joinHeadingParts(parts: string[]): string {
  const clean = parts.map((p) => cleanTextPreserveFormat(p)).filter(Boolean);
  if (clean.length === 0) return '';
  let out = clean[0];
  for (let i = 1; i < clean.length; i++) {
    const next = clean[i];
    if (/[：:\u3000\s]$/.test(out)) {
      out += next;
    } else if (/^[:：]/.test(next)) {
      out += next;
    } else {
      out += ` ${next}`;
    }
  }
  return out;
}

function isLikelyChapterSubtitle(text: string, isHeading = false): boolean {
  const t = cleanTextPreserveFormat(text);
  if (!t) return false;
  if (STANDALONE_CHAPTER_MARKER_RE.test(t) || CHAPTER_HEADING_RE.test(t)) return false;
  if (/^(?:作者|译者|校对|整理|出品|排版)\s*[:：]/.test(t)) return false;
  if (isHeading && t.length <= 60) return true;
  if (t.length > 45) return false;
  if (/[。]/.test(t)) return false;
  if (/^[“"「『]/.test(t) && /[。！？…]$/.test(t)) return false;
  const commaCount = (t.match(/[，,；;]/g) || []).length;
  if (commaCount >= 2 && t.length > 22) return false;
  return true;
}

function safeDecode(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

function resolvePath(baseDir: string, relative: string): string {
  const cleanRel = safeDecode(relative.split('#')[0].split('?')[0]).trim();
  if (!cleanRel) return '';
  if (cleanRel.startsWith('/')) {
    return cleanRel.replace(/^\/+/, '');
  }
  if (!baseDir) return cleanRel;
  const parts = (baseDir + '/' + cleanRel).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

interface ZipEntryIndex {
  lowerMap: Map<string, JSZip.JSZipObject>;
  lowerEntries: { lowerName: string; entry: JSZip.JSZipObject }[];
  baseMap: Map<string, JSZip.JSZipObject[]>;
}

function buildZipIndex(zip: JSZip): ZipEntryIndex {
  const lowerMap = new Map<string, JSZip.JSZipObject>();
  const lowerEntries: { lowerName: string; entry: JSZip.JSZipObject }[] = [];
  const baseMap = new Map<string, JSZip.JSZipObject[]>();

  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const lowerName = entry.name.toLowerCase();
    lowerMap.set(lowerName, entry);
    lowerEntries.push({ lowerName, entry });
    const base = lowerName.split('/').pop();
    if (base) {
      const list = baseMap.get(base);
      if (list) list.push(entry);
      else baseMap.set(base, [entry]);
    }
  }
  return { lowerMap, lowerEntries, baseMap };
}

function findZipEntry(
  zip: JSZip,
  targetPath: string,
  opfDir = '',
  rawFallback = '',
  index?: ZipEntryIndex
): JSZip.JSZipObject | undefined {
  const normalized = targetPath.replace(/^\/+/, '');
  const strippedRaw = safeDecode(rawFallback.split('#')[0].split('?')[0])
    .replace(/^(\.\.\/)+/, '')
    .replace(/^\/+/, '');

  const candidates = [
    normalized,
    safeDecode(normalized),
    opfDir && !normalized.startsWith(opfDir + '/') ? `${opfDir}/${normalized}` : '',
    strippedRaw,
    opfDir && strippedRaw ? `${opfDir}/${strippedRaw}` : '',
  ].filter(Boolean);

  for (const cand of candidates) {
    const exact = zip.file(cand);
    if (exact) return exact;
  }

  const lowerTargets = candidates.map((c) => c.toLowerCase());

  if (index) {
    for (const lowerCand of lowerTargets) {
      const hit = index.lowerMap.get(lowerCand);
      if (hit) return hit;
    }
    for (const lowerCand of lowerTargets) {
      const suffix = '/' + lowerCand;
      const match = index.lowerEntries.find(
        (item) => item.lowerName.endsWith(suffix) || item.lowerName === lowerCand
      );
      if (match) return match.entry;
    }
    const baseName = (strippedRaw || normalized).split('/').pop()?.toLowerCase();
    if (baseName && baseName.includes('.')) {
      const baseMatches = index.baseMap.get(baseName) || [];
      if (baseMatches.length === 1) return baseMatches[0];
      if (baseMatches.length > 1 && opfDir) {
        const prefix = opfDir.toLowerCase() + '/';
        const inOpf = baseMatches.find((f) => f.name.toLowerCase().startsWith(prefix));
        if (inOpf) return inOpf;
        return baseMatches[0];
      }
    }
    return undefined;
  }

  const allEntries = Object.values(zip.files).filter((f) => !f.dir);
  for (const f of allEntries) {
    const lowerName = f.name.toLowerCase();
    if (lowerTargets.includes(lowerName)) return f;
  }
  for (const cand of lowerTargets) {
    const match = allEntries.find(
      (f) => f.name.toLowerCase().endsWith('/' + cand) || f.name.toLowerCase() === cand
    );
    if (match) return match;
  }
  return undefined;
}

function getMimeFromPath(path: string, fallback = 'image/jpeg'): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'bmp') return 'image/bmp';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return fallback;
}

function hashBytesFnv1a(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function dataUrlToBlob(dataUrl: string): Blob | undefined {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return undefined;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch?.[1] || 'image/png';
  if (header.includes(';base64')) {
    try {
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    } catch {
      return undefined;
    }
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

interface RawImageRef {
  zipPath: string;
  rawSrc: string;
  alt?: string;
}

interface RawExtractedBlock {
  text: string;
  imageRefs: RawImageRef[];
  isHeading?: boolean;
  anchorIds?: string[];
  linkHref?: string;
  linkFragment?: string;
  tocLevel?: 1 | 2 | 3;
}

interface RichExtractedLine {
  text: string;
  linkHref?: string;
  linkFragment?: string;
  anchorIds: string[];
}

function parseInternalHref(
  rawHref: string | null | undefined,
  chapterDir: string
): { zipPath: string; fragment: string } | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  if (
    !trimmed ||
    /^(?:https?:|mailto:|tel:|javascript:|data:|file:)/i.test(trimmed)
  ) {
    return null;
  }
  const hashIdx = trimmed.indexOf('#');
  const beforeHash = hashIdx === -1 ? trimmed : trimmed.slice(0, hashIdx);
  const rawFragment = hashIdx === -1 ? '' : trimmed.slice(hashIdx + 1);
  const fragment = safeDecode(rawFragment).trim();
  const cleanFile = beforeHash.split('?')[0].trim();
  const zipPath = cleanFile ? resolvePath(chapterDir, cleanFile) : '';
  if (!zipPath && !fragment) return null;
  return { zipPath, fragment };
}

function collectAnchorIds(el: Element, skipBlocks = true): string[] {
  const ids = new Set<string>();
  const addId = (node: Element) => {
    const id = node.getAttribute('id')?.trim();
    if (id) ids.add(id);
    if (node.tagName.toUpperCase() === 'A') {
      const name = node.getAttribute('name')?.trim();
      if (name) ids.add(name);
    }
  };
  addId(el);
  const walk = (node: Element) => {
    Array.from(node.children).forEach((child) => {
      const t = child.tagName.toUpperCase();
      if (
        skipBlocks &&
        ['P', 'DIV', 'SECTION', 'ARTICLE', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(t)
      ) {
        return;
      }
      addId(child);
      walk(child);
    });
  };
  walk(el);
  return Array.from(ids);
}

function inferTocLevelFromElement(
  el: Element,
  listDepth: number,
  isHeading: boolean
): 1 | 2 | 3 {
  if (listDepth > 0) {
    return Math.min(3, listDepth + 1) as 1 | 2 | 3;
  }
  const tag = el.tagName.toUpperCase();
  if (tag === 'H1' || tag === 'H2' || isHeading) return 1;
  const cls = `${el.getAttribute('class') || ''} ${el.parentElement?.getAttribute('class') || ''}`.toLowerCase();
  const levelMatch = cls.match(/(?:toc[-_]?level[-_]?|sgc-toc-level-|level[-_]?|toc[-_]?)([1-4])/);
  if (levelMatch) {
    const n = Number(levelMatch[1]);
    if (n <= 1) return 1;
    if (n === 2) return 2;
    return 3;
  }
  if (/(?:part|volume|book|chap|major)/.test(cls)) return 1;
  if (/(?:sub|indent|minor|episode|sec)/.test(cls)) return 2;
  const style = (el.getAttribute('style') || '').toLowerCase();
  const marginMatch = style.match(/(?:margin-left|padding-left|text-indent)\s*:\s*([0-9.]+)\s*(em|rem|px)/);
  if (marginMatch) {
    const val = Number(marginMatch[1]);
    const unit = marginMatch[2];
    if ((unit === 'em' || unit === 'rem') && val >= 2.5) return 3;
    if ((unit === 'em' || unit === 'rem') && val >= 0.8) return 2;
    if (unit === 'px' && val >= 36) return 3;
    if (unit === 'px' && val >= 12) return 2;
  }
  return 2;
}

function extractRichLinesWithBr(el: Element, chapterDir: string): RichExtractedLine[] {
  const lines: RichExtractedLine[] = [];
  let buf = '';
  let currentLink: { zipPath: string; fragment: string } | null = null;
  let currentAnchors = new Set<string>();
  let lineHasLink = false;
  let lineFirstLink: { zipPath: string; fragment: string } | null = null;
  let lineLinkTextLen = 0;

  const flush = () => {
    const clean = cleanTextPreserveFormat(buf);
    if (clean) {
      const targetLink =
        lineHasLink && lineFirstLink && lineLinkTextLen >= Math.max(1, Math.floor(clean.length * 0.5))
          ? lineFirstLink
          : null;
      lines.push({
        text: clean,
        linkHref: targetLink ? targetLink.zipPath : undefined,
        linkFragment: targetLink ? targetLink.fragment : undefined,
        anchorIds: Array.from(currentAnchors),
      });
    }
    buf = '';
    currentAnchors = new Set<string>();
    lineHasLink = false;
    lineFirstLink = null;
    lineLinkTextLen = 0;
  };

  const traverse = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const val = node.textContent || '';
      buf += val;
      if (currentLink) {
        lineLinkTextLen += cleanTextPreserveFormat(val).length;
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const childEl = node as Element;
    const id = childEl.getAttribute('id')?.trim();
    if (id) currentAnchors.add(id);
    const t = childEl.tagName.toUpperCase();
    if (t === 'A') {
      const name = childEl.getAttribute('name')?.trim();
      if (name) currentAnchors.add(name);
    }
    if (t === 'BR') {
      flush();
      return;
    }
    if (t === 'A') {
      const parsed = parseInternalHref(childEl.getAttribute('href'), chapterDir);
      if (parsed) {
        const prevLink = currentLink;
        currentLink = parsed;
        if (!lineFirstLink) lineFirstLink = parsed;
        lineHasLink = true;
        childEl.childNodes.forEach(traverse);
        currentLink = prevLink;
        return;
      }
    }
    childEl.childNodes.forEach(traverse);
  };

  el.childNodes.forEach(traverse);
  flush();
  return lines;
}

function getImageSrcAttr(el: Element): string {
  return (
    el.getAttribute('src') ||
    el.getAttribute('data-src') ||
    el.getAttribute('xlink:href') ||
    el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
    el.getAttribute('href') ||
    ''
  ).trim();
}

function parseHtmlOrXhtml(html: string): Document {
  const parser = new DOMParser();
  if (html.includes('<?xml') || html.includes('xhtml')) {
    const xhtmlDoc = parser.parseFromString(html, 'application/xhtml+xml');
    if (!xhtmlDoc.querySelector('parsererror') && xhtmlDoc.querySelector('body')) {
      return xhtmlDoc;
    }
  }
  const sanitized = html
    .replace(/<(title|script|style)([^>]*?)\s*\/>/gi, '<$1$2></$1>')
    .replace(/<(div|span|p|a|section|h[1-6])([^>]*?)\s*\/>/gi, '<$1$2></$1>');
  return parser.parseFromString(sanitized, 'text/html');
}

function extractLinesWithBr(el: Element): string[] {
  if (!el.querySelector('br')) {
    const single = cleanTextPreserveFormat(el.textContent || '');
    return single ? [single] : [];
  }

  const lines: string[] = [];
  let buf = '';

  const flush = () => {
    const clean = cleanTextPreserveFormat(buf);
    if (clean) lines.push(clean);
    buf = '';
  };

  const traverse = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      buf += node.textContent || '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const childEl = node as Element;
    if (childEl.tagName.toUpperCase() === 'BR') {
      flush();
      return;
    }
    childEl.childNodes.forEach(traverse);
  };

  el.childNodes.forEach(traverse);
  flush();
  return lines;
}

function splitLongParagraph(text: string, maxLen = 2200): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const out: string[] = [];
  let start = 0;
  while (start < clean.length) {
    if (clean.length - start <= maxLen) {
      out.push(clean.slice(start).trim());
      break;
    }
    const windowEnd = start + maxLen;
    let cut = -1;
    for (let i = windowEnd; i > start + Math.floor(maxLen * 0.5); i--) {
      const ch = clean[i - 1];
      if (ch === '。' || ch === '！' || ch === '？' || ch === '.' || ch === '!' || ch === '?') {
        cut = i;
        break;
      }
    }
    if (cut === -1) cut = windowEnd;
    const part = clean.slice(start, cut).trim();
    if (part) out.push(part);
    start = cut;
  }
  return out;
}

function extractBlocksFromHtml(
  html: string,
  chapterDir: string
): {
  heading: string | null;
  blocks: RawExtractedBlock[];
  isContentsPage: boolean;
} {
  const doc = parseHtmlOrXhtml(html);

  doc.querySelectorAll('script, style').forEach((el) => el.remove());

  // Remove <nav> boilerplate ONLY when the page has meaningful body content outside <nav>
  const navEls = Array.from(doc.querySelectorAll('nav'));
  if (navEls.length > 0 && doc.body) {
    const clone = doc.body.cloneNode(true) as Element;
    clone.querySelectorAll('nav').forEach((n) => n.remove());
    const outsideTextLen = cleanTextPreserveFormat(clone.textContent || '').length;
    if (outsideTextLen > 40) {
      navEls.forEach((n) => n.remove());
    }
  }

  const hEl = doc.querySelector('h1, h2, h3, title');
  const fallbackDomHeading = hEl
    ? joinHeadingParts(extractLinesWithBr(hEl)) || null
    : null;

  const blocks: RawExtractedBlock[] = [];
  const seenImages = new Set<Element>();

  const pushRefFromRaw = (refs: RawImageRef[], rawSrc: string, alt: string) => {
    if (!rawSrc || rawSrc.startsWith('http://') || rawSrc.startsWith('https://')) {
      if (rawSrc.startsWith('data:image/')) {
        refs.push({ zipPath: rawSrc, rawSrc, alt });
      }
      return;
    }
    refs.push({
      zipPath: resolvePath(chapterDir, rawSrc),
      rawSrc,
      alt,
    });
  };

  const collectImageRefs = (root: Element): RawImageRef[] => {
    const refs: RawImageRef[] = [];
    root.querySelectorAll('img, image').forEach((imgEl) => {
      if (seenImages.has(imgEl)) return;
      seenImages.add(imgEl);
      const rawSrc = getImageSrcAttr(imgEl);
      pushRefFromRaw(refs, rawSrc, imgEl.getAttribute('alt') || imgEl.getAttribute('title') || '');
    });

    const checkBg = (node: Element) => {
      const style = node.getAttribute('style') || '';
      const bgMatch = style.match(/background(?:-image)?\s*:\s*url\(['"]?([^'")]+)['"]?\)/i);
      if (bgMatch?.[1]) {
        pushRefFromRaw(refs, bgMatch[1].trim(), '');
      }
    };
    checkBg(root);
    root.querySelectorAll('[style]').forEach(checkBg);

    return refs;
  };

  const pushLeafElement = (el: Element, isHeading = false, listDepth = 0) => {
    const refs = collectImageRefs(el);
    const elAnchors = collectAnchorIds(el, true);
    const richLines = extractRichLinesWithBr(el, chapterDir);
    if (richLines.length === 0) {
      if (refs.length > 0) {
        blocks.push({ text: '', imageRefs: refs, isHeading, anchorIds: elAnchors });
      }
      return;
    }

    const levelHint = inferTocLevelFromElement(el, listDepth, isHeading);
    const anyLineHasLink = richLines.some((l) => l.linkHref !== undefined || l.linkFragment !== undefined);

    // Keep heading elements with <br/> on one single line (unless it contains multiple links)
    if (isHeading && !anyLineHasLink && richLines.length >= 2) {
      const lineTexts = richLines.map((l) => l.text);
      const combined = joinHeadingParts(lineTexts);
      if (
        combined.length <= 80 &&
        lineTexts.length <= 3 &&
        !lineTexts.slice(1).some((l) => CHAPTER_HEADING_RE.test(l))
      ) {
        const mergedAnchors = Array.from(
          new Set([...elAnchors, ...richLines.flatMap((l) => l.anchorIds)])
        );
        blocks.push({
          text: combined,
          imageRefs: refs,
          isHeading: true,
          anchorIds: mergedAnchors.length > 0 ? mergedAnchors : undefined,
        });
        return;
      }
    }

    // Even inside <p>/<div>, if <br/> splits a standalone chapter marker and its title (non-linked), keep them on one line
    let i = 0;
    while (i < richLines.length) {
      const cur = richLines[i];
      const next = i + 1 < richLines.length ? richLines[i + 1] : undefined;
      const curHasLink = cur.linkHref !== undefined || cur.linkFragment !== undefined;
      const nextHasLink = next ? next.linkHref !== undefined || next.linkFragment !== undefined : false;

      if (
        next &&
        !curHasLink &&
        !nextHasLink &&
        STANDALONE_CHAPTER_MARKER_RE.test(cur.text) &&
        isLikelyChapterSubtitle(next.text, isHeading)
      ) {
        const mergedAnchors = Array.from(
          new Set([...(i === 0 ? elAnchors : []), ...cur.anchorIds, ...next.anchorIds])
        );
        blocks.push({
          text: joinHeadingParts([cur.text, next.text]),
          imageRefs: i === 0 ? refs : [],
          isHeading: true,
          anchorIds: mergedAnchors.length > 0 ? mergedAnchors : undefined,
        });
        i += 2;
        continue;
      }

      const anchors = Array.from(
        new Set([...(i === 0 ? elAnchors : []), ...cur.anchorIds])
      );
      blocks.push({
        text: cur.text,
        imageRefs: i === 0 ? refs : [],
        isHeading: isHeading && i === 0 && !curHasLink,
        anchorIds: anchors.length > 0 ? anchors : undefined,
        linkHref: curHasLink ? cur.linkHref : undefined,
        linkFragment: curHasLink ? cur.linkFragment : undefined,
        tocLevel: curHasLink ? levelHint : undefined,
      });
      i++;
    }
  };

  const BLOCK_CHILD_TAGS = [
    'P',
    'DIV',
    'SECTION',
    'ARTICLE',
    'NAV',
    'BLOCKQUOTE',
    'UL',
    'OL',
    'LI',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'FIGURE',
    'SVG',
    'IMG',
    'IMAGE',
  ];

  const walk = (el: Element, listDepth = 0) => {
    const tag = el.tagName.toUpperCase();

    if (tag === 'IMG' || tag === 'IMAGE') {
      if (seenImages.has(el)) return;
      seenImages.add(el);
      const rawSrc = getImageSrcAttr(el);
      const refs: RawImageRef[] = [];
      pushRefFromRaw(refs, rawSrc, el.getAttribute('alt') || el.getAttribute('title') || '');
      if (refs.length > 0) {
        blocks.push({ text: '', imageRefs: refs });
      }
      return;
    }

    if (tag === 'SVG') {
      const refs = collectImageRefs(el);
      if (refs.length > 0) {
        blocks.push({ text: '', imageRefs: refs });
      }
      return;
    }

    if (tag === 'UL' || tag === 'OL') {
      Array.from(el.children).forEach((child) => walk(child, listDepth));
      return;
    }

    if (tag === 'LI') {
      const nestedListChildren = Array.from(el.children).filter((c) => {
        const ct = c.tagName.toUpperCase();
        return ct === 'UL' || ct === 'OL';
      });
      if (nestedListChildren.length > 0) {
        const ownClone = el.cloneNode(true) as Element;
        ownClone.querySelectorAll('ul, ol').forEach((n) => n.remove());
        pushLeafElement(ownClone, false, listDepth);
        nestedListChildren.forEach((nl) => walk(nl, listDepth + 1));
      } else {
        pushLeafElement(el, false, listDepth);
      }
      return;
    }

    if (['H1', 'H2', 'H3'].includes(tag)) {
      pushLeafElement(el, true, listDepth);
      return;
    }

    if (['P', 'BLOCKQUOTE', 'H4', 'H5', 'H6', 'FIGCAPTION'].includes(tag)) {
      pushLeafElement(el, false, listDepth);
      return;
    }

    if (tag === 'FIGURE') {
      const refs = collectImageRefs(el);
      const caption = cleanTextPreserveFormat(
        el.querySelector('figcaption')?.textContent || ''
      );
      if (refs.length > 0 || caption) {
        blocks.push({ text: caption, imageRefs: refs });
      }
      return;
    }

    const hasBlockChildren = Array.from(el.children).some((c) =>
      BLOCK_CHILD_TAGS.includes(c.tagName.toUpperCase())
    );
    if (hasBlockChildren) {
      const containerId = el.getAttribute('id')?.trim();
      const beforeIdx = blocks.length;
      Array.from(el.children).forEach((child) => walk(child, listDepth));
      if (containerId && blocks.length > beforeIdx) {
        const firstBlock = blocks[beforeIdx];
        const existing = firstBlock.anchorIds || [];
        if (!existing.includes(containerId)) {
          firstBlock.anchorIds = [containerId, ...existing];
        }
      }
    } else {
      pushLeafElement(el, false, listDepth);
    }
  };

  const bodyEl = doc.body || doc.querySelector('body');
  if (bodyEl) {
    Array.from(bodyEl.children).forEach((child) => walk(child, 0));
  }

  // Detect whether this XHTML is an in-book CONTENTS / Table of Contents page
  const textBlocks = blocks.filter((b) => b.text.length > 0);
  const linkedBlocks = textBlocks.filter(
    (b) => b.linkHref !== undefined || b.linkFragment !== undefined
  );
  const firstText = textBlocks[0]?.text || '';
  const hasContentsTitle =
    CONTENTS_TITLE_RE.test(fallbackDomHeading || '') ||
    CONTENTS_TITLE_RE.test(firstText);
  const shortNonSentenceCount = textBlocks.filter(
    (b) => b.text.length <= 60 && !/[。]/.test(b.text)
  ).length;
  const isContentsPage =
    (linkedBlocks.length >= 3 && linkedBlocks.length / Math.max(1, textBlocks.length) >= 0.5) ||
    (hasContentsTitle && textBlocks.length >= 3 && shortNonSentenceCount / textBlocks.length >= 0.75);

  if (isContentsPage) {
    // Never merge linked TOC items together; refine hierarchy levels cleanly
    const distinctLevels = new Set(linkedBlocks.map((b) => b.tocLevel || 2));
    const hasMajorPattern = textBlocks.some((b) => MAJOR_TOC_ENTRY_RE.test(b.text));
    const hasMinorPattern = textBlocks.some((b) => MINOR_TOC_ENTRY_RE.test(b.text));
    const shouldInferLevels =
      (distinctLevels.size <= 1 && hasMajorPattern && hasMinorPattern) ||
      (linkedBlocks.length === 0 && hasMajorPattern && hasMinorPattern);

    const normalizedBlocks: RawExtractedBlock[] = blocks.map((b) => {
      const isTitleLine = CONTENTS_TITLE_RE.test(b.text);
      if (isTitleLine) {
        return { ...b, isHeading: true, tocLevel: undefined };
      }
      if (!b.text) return b;
      let tocLevel: 1 | 2 | 3 = b.tocLevel || 2;
      if (shouldInferLevels) {
        if (MAJOR_TOC_ENTRY_RE.test(b.text)) {
          tocLevel = 1;
        } else if (MINOR_TOC_ENTRY_RE.test(b.text)) {
          tocLevel = 2;
        }
      }
      return {
        ...b,
        isHeading: false,
        tocLevel,
      };
    });

    const heading =
      (hasContentsTitle ? (CONTENTS_TITLE_RE.test(firstText) ? firstText : fallbackDomHeading) : fallbackDomHeading) ||
      '目录';
    return { heading, blocks: normalizedBlocks, isContentsPage: true };
  }

  // Merge adjacent standalone chapter ordinal block + subtitle block into a single heading line
  const mergedBlocks: RawExtractedBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const cur = blocks[i];
    const next = i + 1 < blocks.length ? blocks[i + 1] : undefined;
    const curLinked = cur.linkHref !== undefined || cur.linkFragment !== undefined;
    const nextLinked = next ? next.linkHref !== undefined || next.linkFragment !== undefined : false;

    if (
      cur.text &&
      next &&
      next.text &&
      !curLinked &&
      !nextLinked &&
      STANDALONE_CHAPTER_MARKER_RE.test(cur.text) &&
      isLikelyChapterSubtitle(next.text, next.isHeading)
    ) {
      mergedBlocks.push({
        text: joinHeadingParts([cur.text, next.text]),
        imageRefs: [...cur.imageRefs, ...next.imageRefs],
        isHeading: true,
        anchorIds: Array.from(new Set([...(cur.anchorIds || []), ...(next.anchorIds || [])])),
      });
      i++;
      continue;
    }

    // Handle case where a divider image sits between standalone chapter marker and its title
    const afterNext = i + 2 < blocks.length ? blocks[i + 2] : undefined;
    const afterLinked = afterNext
      ? afterNext.linkHref !== undefined || afterNext.linkFragment !== undefined
      : false;
    if (
      cur.text &&
      next &&
      !next.text &&
      next.imageRefs.length > 0 &&
      afterNext &&
      afterNext.text &&
      !curLinked &&
      !afterLinked &&
      STANDALONE_CHAPTER_MARKER_RE.test(cur.text) &&
      isLikelyChapterSubtitle(afterNext.text, afterNext.isHeading)
    ) {
      mergedBlocks.push({
        text: joinHeadingParts([cur.text, afterNext.text]),
        imageRefs: [...cur.imageRefs, ...next.imageRefs, ...afterNext.imageRefs],
        isHeading: true,
        anchorIds: Array.from(
          new Set([...(cur.anchorIds || []), ...(afterNext.anchorIds || [])])
        ),
      });
      i += 2;
      continue;
    }

    mergedBlocks.push(cur);
  }

  const firstHeadingBlock = mergedBlocks.find(
    (b) => b.isHeading && b.text && b.text.length <= 60
  );
  const heading = firstHeadingBlock?.text || fallbackDomHeading;

  return { heading, blocks: mergedBlocks, isContentsPage: false };
}

function chunkParagraphBlocks(
  volumeTitle: string,
  chapterTitle: string,
  eraLabel: string,
  rawBlocks: ParsedParagraphBlock[],
  maxPerChapter = MAX_PARAS_PER_CHAPTER,
  isContentsPage = false
): ParsedChapter[] {
  const clean = rawBlocks.filter(
    (b) => b.original.trim().length > 0 || (b.images && b.images.length > 0)
  );
  if (clean.length === 0) return [];

  if (clean.length <= maxPerChapter) {
    return [
      {
        volumeTitle,
        chapterTitle,
        eraLabel,
        paragraphs: clean,
        isContentsPage: isContentsPage || undefined,
      },
    ];
  }

  const parts: ParsedChapter[] = [];
  const totalParts = Math.ceil(clean.length / maxPerChapter);
  for (let i = 0; i < clean.length; i += maxPerChapter) {
    const partIdx = Math.floor(i / maxPerChapter) + 1;
    parts.push({
      volumeTitle,
      chapterTitle: `${chapterTitle}（${partIdx}/${totalParts}）`,
      eraLabel,
      paragraphs: clean.slice(i, i + maxPerChapter),
      isContentsPage: isContentsPage || undefined,
    });
  }
  return parts;
}

function queryAllNs(doc: Document, tagName: string): Element[] {
  const direct = Array.from(doc.querySelectorAll(tagName));
  if (direct.length > 0) return direct;
  return Array.from(doc.getElementsByTagNameNS('*', tagName));
}

function queryFirstNs(doc: Document, tagNames: string[]): Element | null {
  for (const name of tagNames) {
    const bySel = doc.querySelector(name);
    if (bySel) return bySel;
    const local = name.includes(':') ? name.split(':')[1] : name;
    const nsList = doc.getElementsByTagNameNS('*', local);
    if (nsList.length > 0) return nsList[0];
  }
  return null;
}

export async function parseEpubFile(
  file: File,
  onProgress?: (progress: ParseProgressInfo) => void
): Promise<ParsedBookResult> {
  onProgress?.({ current: 0, total: 100, stage: '正在读取 EPUB 压缩包' });
  const buf = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const zipIndex = buildZipIndex(zip);

  const containerEntry = zip.file('META-INF/container.xml');
  if (!containerEntry) {
    throw new Error('无效的 EPUB 文件：缺少 META-INF/container.xml');
  }
  const containerXml = await containerEntry.async('text');
  const parser = new DOMParser();
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const rootfileEl = queryFirstNs(containerDoc, ['rootfile']);
  const opfPath = rootfileEl?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('无法定位 EPUB 书籍目录清单 (.opf)');
  }

  const opfEntry = findZipEntry(zip, opfPath, '', '', zipIndex);
  if (!opfEntry) {
    throw new Error(`找不到 OPF 文件：${opfPath}`);
  }
  const opfXml = await opfEntry.async('text');
  const opfDoc = parser.parseFromString(opfXml, 'application/xml');
  const opfDir = opfEntry.name.includes('/')
    ? opfEntry.name.slice(0, opfEntry.name.lastIndexOf('/'))
    : '';

  const fallbackTitle = file.name.replace(/\.epub$/i, '');
  const title =
    queryFirstNs(opfDoc, ['title', 'dc\\:title'])?.textContent?.trim() || fallbackTitle;
  const author =
    queryFirstNs(opfDoc, ['creator', 'dc\\:creator'])?.textContent?.trim() || '未知作者';
  const description =
    queryFirstNs(opfDoc, ['description', 'dc\\:description'])
      ?.textContent?.replace(/<[^>]+>/g, '')
      .trim()
      .slice(0, 480) || `从 EPUB 电子书《${title}》导入`;

  // Manifest lookup & cover detection (supports namespaced <opf:item>)
  const manifestMap = new Map<string, { href: string; mediaType: string; properties: string }>();
  const manifestLowerMap = new Map<
    string,
    { href: string; mediaType: string; properties: string }
  >();

  queryAllNs(opfDoc, 'item').forEach((item) => {
    const id = item.getAttribute('id')?.trim();
    const href = item.getAttribute('href')?.trim();
    const mediaType = item.getAttribute('media-type') || '';
    const properties = item.getAttribute('properties') || '';
    if (id && href) {
      const record = {
        href: resolvePath(opfDir, href),
        mediaType,
        properties,
      };
      manifestMap.set(id, record);
      manifestLowerMap.set(id.toLowerCase(), record);
    }
  });

  // Deduplicated binary Blob asset registry (by zip entry path AND binary content hash)
  const assetBlobs: Record<string, Blob> = {};
  const pathToAsset = new Map<string, { assetId: string; url: string }>();
  const contentHashToAsset = new Map<string, { assetId: string; url: string }>();
  let assetSeq = 0;

  const registerBlobAsset = (
    blob: Blob,
    contentKey: string,
    pathKeys: string[]
  ): { assetId: string; url: string } => {
    const existingByHash = contentHashToAsset.get(contentKey);
    if (existingByHash) {
      for (const pk of pathKeys) pathToAsset.set(pk, existingByHash);
      return existingByHash;
    }
    assetSeq++;
    const assetId = `img_${assetSeq}`;
    const url = URL.createObjectURL(blob);
    const rec = { assetId, url };
    assetBlobs[assetId] = blob;
    contentHashToAsset.set(contentKey, rec);
    for (const pk of pathKeys) pathToAsset.set(pk, rec);
    return rec;
  };

  const resolveImageAsset = async (
    zipPath: string,
    mimeHint?: string,
    rawSrc = ''
  ): Promise<{ assetId: string; url: string } | undefined> => {
    if (!zipPath) return undefined;
    if (zipPath.startsWith('data:image/')) {
      const cached = pathToAsset.get(zipPath);
      if (cached) return cached;
      const blob = dataUrlToBlob(zipPath);
      if (!blob) return undefined;
      return registerBlobAsset(blob, `data:${blob.type}|${blob.size}|${zipPath.slice(0, 64)}`, [
        zipPath,
      ]);
    }

    const cacheKey = zipPath.toLowerCase();
    const cachedByPath = pathToAsset.get(cacheKey);
    if (cachedByPath) return cachedByPath;

    const entry = findZipEntry(zip, zipPath, opfDir, rawSrc, zipIndex);
    if (!entry) return undefined;

    const entryKey = entry.name.toLowerCase();
    const cachedByEntry = pathToAsset.get(entryKey);
    if (cachedByEntry) {
      pathToAsset.set(cacheKey, cachedByEntry);
      return cachedByEntry;
    }

    try {
      const u8 = await entry.async('uint8array');
      const mime =
        mimeHint && mimeHint.startsWith('image/') ? mimeHint : getMimeFromPath(entry.name);
      const contentKey = `${mime}|${u8.byteLength}|${hashBytesFnv1a(u8)}`;
      const blobBytes = new Uint8Array(u8.byteLength);
      blobBytes.set(u8);
      const blob = new Blob([blobBytes], { type: mime });
      return registerBlobAsset(blob, contentKey, [cacheKey, entryKey]);
    } catch {
      return undefined;
    }
  };

  // Extract cover image if declared in metadata or manifest
  let coverImage: string | undefined;
  let coverAssetId: string | undefined;
  const coverMetaId = opfDoc.querySelector('meta[name="cover"]')?.getAttribute('content');
  if (coverMetaId && manifestMap.has(coverMetaId)) {
    const item = manifestMap.get(coverMetaId)!;
    const coverAsset = await resolveImageAsset(item.href, item.mediaType);
    if (coverAsset) {
      coverImage = coverAsset.url;
      coverAssetId = coverAsset.assetId;
    }
  }
  if (!coverImage) {
    for (const [id, item] of manifestMap.entries()) {
      if (
        item.mediaType.startsWith('image/') &&
        (item.properties.includes('cover-image') || id.toLowerCase().includes('cover'))
      ) {
        const coverAsset = await resolveImageAsset(item.href, item.mediaType);
        if (coverAsset) {
          coverImage = coverAsset.url;
          coverAssetId = coverAsset.assetId;
          break;
        }
      }
    }
  }

  // NCX & EPUB 3 Nav TOC labels
  const tocTitleByHref = new Map<string, string>();
  const tocTitleByHrefLower = new Map<string, string>();
  const recordTocLabel = (resolvedHref: string, label: string) => {
    if (!resolvedHref || !label) return;
    if (!tocTitleByHref.has(resolvedHref)) {
      tocTitleByHref.set(resolvedHref, label);
    }
    const lower = resolvedHref.toLowerCase();
    if (!tocTitleByHrefLower.has(lower)) {
      tocTitleByHrefLower.set(lower, label);
    }
  };

  for (const item of manifestMap.values()) {
    if (item.mediaType.includes('ncx') || item.href.toLowerCase().endsWith('.ncx')) {
      const ncxFile = findZipEntry(zip, item.href, opfDir, '', zipIndex);
      if (ncxFile) {
        const ncxText = await ncxFile.async('text');
        const ncxDoc = parser.parseFromString(ncxText, 'application/xml');
        const ncxDir = ncxFile.name.includes('/')
          ? ncxFile.name.slice(0, ncxFile.name.lastIndexOf('/'))
          : '';
        queryAllNs(ncxDoc, 'navPoint').forEach((np) => {
          const label = cleanTextPreserveFormat(
            np.querySelector('navLabel > text, text')?.textContent || ''
          );
          const src = np.querySelector('content')?.getAttribute('src');
          if (label && src) {
            recordTocLabel(resolvePath(ncxDir, src), label);
          }
        });
      }
    } else if (
      item.properties.split(/\s+/).includes('nav') ||
      /(?:^|\/)nav\.x?html?$/i.test(item.href)
    ) {
      const navFile = findZipEntry(zip, item.href, opfDir, '', zipIndex);
      if (navFile) {
        const navText = await navFile.async('text');
        const navDoc = parseHtmlOrXhtml(navText);
        const navDir = navFile.name.includes('/')
          ? navFile.name.slice(0, navFile.name.lastIndexOf('/'))
          : '';
        const tocNav =
          navDoc.querySelector('nav[epub\\:type="toc"], nav[role="doc-toc"], nav') || navDoc;
        tocNav.querySelectorAll('a[href]').forEach((a) => {
          const label = joinHeadingParts(extractLinesWithBr(a));
          const href = a.getAttribute('href');
          if (label && href) {
            recordTocLabel(resolvePath(navDir, href), label);
          }
        });
      }
    }
  }

  const spineIds = queryAllNs(opfDoc, 'itemref')
    .map((el) => el.getAttribute('idref')?.trim())
    .filter((id): id is string => Boolean(id));

  const chapters: ParsedChapter[] = [];
  const chapterSourceHref: string[] = [];
  const blockAnchorsMap = new Map<ParsedParagraphBlock, { sourceHref: string; anchorIds: string[] }>();
  const pendingLinksMap = new Map<
    ParsedParagraphBlock,
    { zipPath: string; fragment: string; currentFileHref: string }
  >();
  let seq = 1;
  let totalImageRefs = 0;
  let lastYieldAt = performance.now();

  for (let sIdx = 0; sIdx < spineIds.length; sIdx++) {
    if (chapters.length >= MAX_BOOK_CHAPTERS) break;
    const idref = spineIds[sIdx];

    if (sIdx === 0 || performance.now() - lastYieldAt > 30) {
      onProgress?.({
        current: sIdx + 1,
        total: spineIds.length,
        stage: `正在解析章节 (${sIdx + 1}/${spineIds.length})`,
      });
      await yieldToMain();
      lastYieldAt = performance.now();
    }

    const item = manifestMap.get(idref) || manifestLowerMap.get(idref.toLowerCase());
    if (!item || (!item.mediaType.includes('html') && !/\.(x?html?|xml)$/i.test(item.href))) {
      continue;
    }
    const entry = findZipEntry(zip, item.href, opfDir, '', zipIndex);
    if (!entry) continue;

    const html = await entry.async('text');
    const chapterDir = entry.name.includes('/')
      ? entry.name.slice(0, entry.name.lastIndexOf('/'))
      : '';
    const entryHrefLower = resolvePath('', entry.name).toLowerCase();
    const manifestHrefLower = resolvePath('', item.href).toLowerCase();
    const { heading, blocks, isContentsPage } = extractBlocksFromHtml(html, chapterDir);
    if (blocks.length === 0) continue;

    const expandedBlocks: { block: ParsedParagraphBlock; isChapterSplit: boolean }[] = [];
    for (const b of blocks) {
      const resolvedImages: ParagraphImage[] = [];
      for (const ref of b.imageRefs) {
        const asset = await resolveImageAsset(ref.zipPath, undefined, ref.rawSrc);
        if (asset) {
          resolvedImages.push({ src: asset.url, assetId: asset.assetId, alt: ref.alt });
          totalImageRefs++;
          if (!coverImage) {
            coverImage = asset.url;
            coverAssetId = asset.assetId;
          }
        }
      }
      const txt = b.text.trim();
      if (!txt && resolvedImages.length === 0) continue;

      const hasLink = b.linkHref !== undefined || b.linkFragment !== undefined;
      const isHeadingBlock =
        !isContentsPage &&
        !hasLink &&
        (Boolean(b.isHeading) ||
          (txt.length > 0 && txt.length <= 60 && !/[。]/.test(txt) && CHAPTER_HEADING_RE.test(txt)));

      const isSplitMarker =
        !isContentsPage &&
        txt.length > 0 &&
        txt.length <= 60 &&
        isHeadingBlock;

      const textParts = txt ? splitLongParagraph(txt, 2200) : [''];
      textParts.forEach((partText, pIdx) => {
        const blockObj: ParsedParagraphBlock = {
          original: partText,
          translation: '',
          tags: ['EPUB'],
          isHeading: pIdx === 0 ? (isHeadingBlock || (isContentsPage && b.isHeading)) : undefined,
          tocLevel: pIdx === 0 ? b.tocLevel : undefined,
          images: pIdx === 0 && resolvedImages.length > 0 ? resolvedImages : undefined,
        };
        if (pIdx === 0 && b.anchorIds && b.anchorIds.length > 0) {
          blockAnchorsMap.set(blockObj, {
            sourceHref: entryHrefLower,
            anchorIds: b.anchorIds,
          });
        }
        if (pIdx === 0 && hasLink) {
          pendingLinksMap.set(blockObj, {
            zipPath: (b.linkHref || '').toLowerCase(),
            fragment: (b.linkFragment || '').toLowerCase(),
            currentFileHref: entryHrefLower,
          });
        }
        expandedBlocks.push({
          isChapterSplit: pIdx === 0 && isSplitMarker,
          block: blockObj,
        });
      });
    }

    if (expandedBlocks.length === 0) continue;

    const rawTocTitle =
      tocTitleByHref.get(item.href) || tocTitleByHrefLower.get(item.href.toLowerCase());
    const baseTitle =
      rawTocTitle &&
      heading &&
      heading.length <= 60 &&
      STANDALONE_CHAPTER_MARKER_RE.test(rawTocTitle) &&
      heading.startsWith(rawTocTitle.replace(/[:：\s]+$/, ''))
        ? heading
        : rawTocTitle || (heading && heading.length <= 60 ? heading : `第 ${seq} 节`);

    // If a single spine XHTML is an omnibus containing multiple chapters (>= 2 headings & > 40 blocks), split cleanly at headings
    // Never split CONTENTS / Table of Contents pages
    const splitIndices = isContentsPage
      ? []
      : expandedBlocks
          .map((item, idx) => (item.isChapterSplit ? idx : -1))
          .filter((idx) => idx !== -1);

    if (!isContentsPage && expandedBlocks.length > 40 && splitIndices.length >= 2) {
      const sections: { title: string; blocks: ParsedParagraphBlock[] }[] = [];
      if (splitIndices[0] > 0) {
        sections.push({
          title: baseTitle,
          blocks: expandedBlocks.slice(0, splitIndices[0]).map((x) => x.block),
        });
      }
      for (let i = 0; i < splitIndices.length; i++) {
        const start = splitIndices[i];
        const end = i + 1 < splitIndices.length ? splitIndices[i + 1] : expandedBlocks.length;
        const secTitle = expandedBlocks[start].block.original.replace(/^#+\s*/, '').trim();
        const bodyBlocks = expandedBlocks.slice(start + 1, end).map((x) => x.block);
        if (bodyBlocks.length > 0) {
          sections.push({
            title: secTitle || `${baseTitle} · ${i + 1}`,
            blocks: bodyBlocks,
          });
        } else {
          sections.push({
            title: secTitle || `${baseTitle} · ${i + 1}`,
            blocks: [expandedBlocks[start].block],
          });
        }
      }

      for (const sec of sections) {
        if (chapters.length >= MAX_BOOK_CHAPTERS) break;
        const chunked = chunkParagraphBlocks(
          '正文卷',
          sec.title,
          'EPUB 电子书',
          sec.blocks,
          MAX_PARAS_PER_CHAPTER,
          false
        );
        for (const c of chunked) {
          chapters.push(c);
          chapterSourceHref.push(entryHrefLower || manifestHrefLower);
        }
      }
    } else {
      const chunked = chunkParagraphBlocks(
        '正文卷',
        baseTitle,
        'EPUB 电子书',
        expandedBlocks.map((x) => x.block),
        MAX_PARAS_PER_CHAPTER,
        isContentsPage
      );
      for (const c of chunked) {
        chapters.push(c);
        chapterSourceHref.push(entryHrefLower || manifestHrefLower);
      }
    }
    seq++;
  }

  // Resolve internal EPUB hyperlinks (CONTENTS links, anchor jumps) to exact chapter/paragraph indices
  if (pendingLinksMap.size > 0 && chapters.length > 0) {
    const fileToChapterIdx = new Map<string, number>();
    const fileBaseToChapterIdx = new Map<string, number>();
    const anchorToTarget = new Map<string, { chapterIndex: number; paragraphIndex: number }>();

    for (let cIdx = 0; cIdx < chapters.length; cIdx++) {
      const src = chapterSourceHref[cIdx];
      if (src) {
        if (!fileToChapterIdx.has(src)) fileToChapterIdx.set(src, cIdx);
        const base = src.split('/').pop();
        if (base && !fileBaseToChapterIdx.has(base)) fileBaseToChapterIdx.set(base, cIdx);
      }
      const paras = chapters[cIdx].paragraphs;
      for (let pIdx = 0; pIdx < paras.length; pIdx++) {
        const meta = blockAnchorsMap.get(paras[pIdx]);
        if (!meta) continue;
        for (const aid of meta.anchorIds) {
          const aidLower = aid.toLowerCase();
          const key = `${meta.sourceHref}#${aidLower}`;
          if (!anchorToTarget.has(key)) {
            anchorToTarget.set(key, { chapterIndex: cIdx, paragraphIndex: pIdx });
          }
          const base = meta.sourceHref.split('/').pop();
          if (base) {
            const bKey = `${base}#${aidLower}`;
            if (!anchorToTarget.has(bKey)) {
              anchorToTarget.set(bKey, { chapterIndex: cIdx, paragraphIndex: pIdx });
            }
          }
        }
      }
    }

    for (const [blockObj, link] of pendingLinksMap.entries()) {
      const targetFile = link.zipPath || link.currentFileHref;
      const targetBase = targetFile.split('/').pop() || '';
      if (link.fragment) {
        const exact =
          anchorToTarget.get(`${targetFile}#${link.fragment}`) ||
          (targetBase ? anchorToTarget.get(`${targetBase}#${link.fragment}`) : undefined);
        if (exact) {
          blockObj.linkTargetIdx = exact;
          continue;
        }
      }
      const chIdx =
        fileToChapterIdx.get(targetFile) ??
        (targetBase ? fileBaseToChapterIdx.get(targetBase) : undefined);
      if (chIdx !== undefined) {
        blockObj.linkTargetIdx = { chapterIndex: chIdx, paragraphIndex: 0 };
      }
    }
  }

  onProgress?.({
    current: spineIds.length,
    total: spineIds.length,
    stage: '解析完成',
  });

  if (chapters.length === 0) {
    throw new Error('未能从该 EPUB 文件中提取到有效正文段落或插图');
  }

  return {
    title: title.slice(0, 120),
    author: author.slice(0, 100),
    era: 'EPUB 电子书',
    description,
    format: 'epub',
    coverImage,
    coverAssetId,
    assetBlobs,
    totalImageRefs,
    chapters: chapters.slice(0, MAX_BOOK_CHAPTERS),
  };
}

export async function parseTextOrMarkdownFile(file: File): Promise<ParsedBookResult> {
  const buf = await file.arrayBuffer();
  let text = '';
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    text = new TextDecoder('gb18030').decode(buf);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'txt';
  const format: BookFormat = ext === 'md' || ext === 'markdown' ? 'md' : 'txt';
  const title = file.name.replace(/\.(txt|md|markdown|html?)$/i, '');

  if (ext === 'html' || ext === 'htm') {
    const { heading, blocks } = extractBlocksFromHtml(text, '');
    const parsedBlocks: ParsedParagraphBlock[] = blocks
      .filter((b) => b.text.trim().length > 0)
      .flatMap((b) => {
        const cleanTxt = b.text.trim();
        const isHeadingBlock =
          Boolean(b.isHeading) ||
          (cleanTxt.length <= 60 && !/[。]/.test(cleanTxt) && CHAPTER_HEADING_RE.test(cleanTxt));
        return splitLongParagraph(b.text, 2200).map((part, pIdx) => ({
          original: part,
          translation: '',
          tags: ['HTML'],
          isHeading: pIdx === 0 ? isHeadingBlock : undefined,
        }));
      });
    const chapters = chunkParagraphBlocks(
      '正文卷',
      heading || title,
      'HTML 导入',
      parsedBlocks,
      MAX_PARAS_PER_CHAPTER
    );
    return {
      title: title.slice(0, 120),
      author: '本地导入',
      era: 'HTML 文档',
      description: `从本地 HTML 文档《${title}》导入，共 ${chapters.length} 节`,
      format: 'custom',
      chapters: chapters.slice(0, MAX_BOOK_CHAPTERS),
    };
  }

  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const rawChapters: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } = { title: '引子 / 第一部分', lines: [] };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.length <= 60 && CHAPTER_HEADING_RE.test(line)) {
      if (current.lines.length > 0) {
        rawChapters.push(current);
      }
      current = { title: line.replace(/^#+\s*/, ''), lines: [] };
    } else if (
      current.lines.length === 0 &&
      STANDALONE_CHAPTER_MARKER_RE.test(current.title) &&
      isLikelyChapterSubtitle(line)
    ) {
      current.title = joinHeadingParts([current.title, line]);
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.length > 0) {
    rawChapters.push(current);
  }

  const chapters: ParsedChapter[] = [];
  for (const rc of rawChapters) {
    if (chapters.length >= MAX_BOOK_CHAPTERS) break;
    const parsedBlocks: ParsedParagraphBlock[] = rc.lines.flatMap((line) =>
      splitLongParagraph(line, 2200).map((part) => ({
        original: part,
        translation: '',
        tags: [format.toUpperCase()],
      }))
    );
    const chunked = chunkParagraphBlocks(
      '正文卷',
      rc.title,
      format === 'md' ? 'Markdown 导入' : 'TXT 导入',
      parsedBlocks,
      MAX_PARAS_PER_CHAPTER
    );
    chapters.push(...chunked);
  }

  if (chapters.length === 0) {
    throw new Error('文件内容为空，无法导入');
  }

  return {
    title: title.slice(0, 120),
    author: '本地导入',
    era: format === 'md' ? 'Markdown 文档' : 'TXT 文本',
    description: `从本地 ${format.toUpperCase()} 文件导入，共 ${chapters.length} 节`,
    format,
    chapters: chapters.slice(0, MAX_BOOK_CHAPTERS),
  };
}
