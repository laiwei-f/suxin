import JSZip from 'jszip';
import { BookFormat, ParagraphImage } from '../types/reader';

export interface ParsedParagraphBlock {
  original: string;
  translation: string;
  tags: string[];
  scholarNote?: string;
  images?: ParagraphImage[];
}

export interface ParsedChapter {
  volumeTitle: string;
  chapterTitle: string;
  eraLabel: string;
  paragraphs: ParsedParagraphBlock[];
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
  /^(第[零一二三四五六七八九十百千万0-9]+[章回卷节篇幕集](?:[\s　:：—\-].*)?|Chapter\s+[0-9IVXLC]+.*|#{1,3}\s+.+|序章.*|尾声.*|番外.*)$/i;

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
    const single = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return single ? [single] : [];
  }

  const lines: string[] = [];
  let buf = '';

  const flush = () => {
    const clean = buf.replace(/\s+/g, ' ').trim();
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
} {
  const doc = parseHtmlOrXhtml(html);

  doc.querySelectorAll('script, style, nav').forEach((el) => el.remove());

  const hEl = doc.querySelector('h1, h2, h3, title');
  const heading = hEl?.textContent?.trim().replace(/\s+/g, ' ') || null;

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

  const pushLeafElement = (el: Element, isHeading = false) => {
    const refs = collectImageRefs(el);
    const lines = extractLinesWithBr(el);
    if (lines.length === 0) {
      if (refs.length > 0) {
        blocks.push({ text: '', imageRefs: refs, isHeading });
      }
      return;
    }
    lines.forEach((line, idx) => {
      blocks.push({
        text: line,
        imageRefs: idx === 0 ? refs : [],
        isHeading: isHeading && idx === 0,
      });
    });
  };

  const walk = (el: Element) => {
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

    if (['H1', 'H2', 'H3'].includes(tag)) {
      pushLeafElement(el, true);
      return;
    }

    if (['P', 'BLOCKQUOTE', 'LI', 'H4', 'H5', 'H6', 'FIGCAPTION'].includes(tag)) {
      pushLeafElement(el, false);
      return;
    }

    if (tag === 'FIGURE') {
      const refs = collectImageRefs(el);
      const caption = el.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim() || '';
      if (refs.length > 0 || caption) {
        blocks.push({ text: caption, imageRefs: refs });
      }
      return;
    }

    const hasBlockChildren = Array.from(el.children).some((c) =>
      [
        'P',
        'DIV',
        'SECTION',
        'ARTICLE',
        'BLOCKQUOTE',
        'UL',
        'OL',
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
      ].includes(c.tagName.toUpperCase())
    );
    if (hasBlockChildren) {
      Array.from(el.children).forEach(walk);
    } else {
      pushLeafElement(el, false);
    }
  };

  const bodyEl = doc.body || doc.querySelector('body');
  if (bodyEl) {
    Array.from(bodyEl.children).forEach(walk);
  }

  return { heading, blocks };
}

function chunkParagraphBlocks(
  volumeTitle: string,
  chapterTitle: string,
  eraLabel: string,
  rawBlocks: ParsedParagraphBlock[],
  maxPerChapter = MAX_PARAS_PER_CHAPTER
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
          const label = np.querySelector('navLabel > text, text')?.textContent?.trim();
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
          const label = a.textContent?.replace(/\s+/g, ' ').trim();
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
    const { heading, blocks } = extractBlocksFromHtml(html, chapterDir);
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

      const isSplitMarker =
        txt.length > 0 &&
        txt.length <= 60 &&
        (Boolean(b.isHeading) || CHAPTER_HEADING_RE.test(txt));

      const textParts = txt ? splitLongParagraph(txt, 2200) : [''];
      textParts.forEach((partText, pIdx) => {
        expandedBlocks.push({
          isChapterSplit: pIdx === 0 && isSplitMarker,
          block: {
            original: partText,
            translation: '',
            tags: ['EPUB'],
            images: pIdx === 0 && resolvedImages.length > 0 ? resolvedImages : undefined,
          },
        });
      });
    }

    if (expandedBlocks.length === 0) continue;

    const baseTitle =
      tocTitleByHref.get(item.href) ||
      tocTitleByHrefLower.get(item.href.toLowerCase()) ||
      (heading && heading.length <= 60 ? heading : `第 ${seq} 节`);

    // If a single spine XHTML is an omnibus containing multiple chapters (>= 2 headings & > 40 blocks), split cleanly at headings
    const splitIndices = expandedBlocks
      .map((item, idx) => (item.isChapterSplit ? idx : -1))
      .filter((idx) => idx !== -1);

    if (expandedBlocks.length > 40 && splitIndices.length >= 2) {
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
          MAX_PARAS_PER_CHAPTER
        );
        chapters.push(...chunked);
      }
    } else {
      const chunked = chunkParagraphBlocks(
        '正文卷',
        baseTitle,
        'EPUB 电子书',
        expandedBlocks.map((x) => x.block),
        MAX_PARAS_PER_CHAPTER
      );
      chapters.push(...chunked);
    }
    seq++;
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
      .flatMap((b) =>
        splitLongParagraph(b.text, 2200).map((part) => ({
          original: part,
          translation: '',
          tags: ['HTML'],
        }))
      );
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
