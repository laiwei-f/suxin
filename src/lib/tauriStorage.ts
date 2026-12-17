import { BookData, ChapterData, ParagraphData } from '../types/reader';
import { isTauriRuntime } from './apiClient';

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getInvoke(): TauriInternals['invoke'] | null {
  if (!isTauriRuntime()) return null;
  const w = window as unknown as {
    __TAURI_INTERNALS__?: TauriInternals;
    __TAURI__?: { core?: TauriInternals };
  };
  return w.__TAURI_INTERNALS__?.invoke || w.__TAURI__?.core?.invoke || null;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const invoke = getInvoke();
  if (!invoke) throw new Error('当前非 Tauri 桌面环境');
  return invoke<T>(cmd, args);
}

interface DesktopBookMeta {
  id: string;
  title: string;
  authorLine: string;
  era: string;
  description: string;
  entities: BookData['entities'];
  inlineComments: BookData['inlineComments'];
  isCustom?: boolean;
  format?: BookData['format'];
  coverTone?: BookData['coverTone'];
  coverImage?: string;
  coverAssetId?: string;
  assetFiles?: Record<string, { fileName: string; mime: string }>;
  updatedAt: number;
}

const CHAPTER_CHUNK_SIZE = 100;
const desktopSessionUrls = new Map<string, string>();

function extFromMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('gif')) return 'gif';
  if (m.includes('webp')) return 'webp';
  if (m.includes('svg')) return 'svg';
  if (m.includes('bmp')) return 'bmp';
  return 'jpg';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('读取图片 Blob 失败'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(b64: string, mime: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime || 'image/jpeg' });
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
      return base64ToBlob(body, mime);
    } catch {
      return undefined;
    }
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

function revokeDesktopBookUrls(bookId: string) {
  const prefix = `${bookId}::`;
  for (const [k, url] of desktopSessionUrls.entries()) {
    if (k.startsWith(prefix)) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
      desktopSessionUrls.delete(k);
    }
  }
}

function stripChapterForDesktop(
  ch: ChapterData,
  inlineDataUrlPool: Map<string, string>,
  extraBlobs: Record<string, Blob>
): ChapterData {
  let changed = false;
  const nextParagraphs: ParagraphData[] = ch.paragraphs.map((p) => {
    if (!p.images || p.images.length === 0) return p;
    changed = true;
    const strippedImgs = p.images.map((img) => {
      if (img.assetId) {
        return { assetId: img.assetId, alt: img.alt, src: '' };
      }
      if (img.src.startsWith('data:image/')) {
        let assetId = inlineDataUrlPool.get(img.src);
        if (!assetId) {
          const blob = dataUrlToBlob(img.src);
          if (blob) {
            assetId = `legacy_${inlineDataUrlPool.size + 1}`;
            inlineDataUrlPool.set(img.src, assetId);
            extraBlobs[assetId] = blob;
          }
        }
        if (assetId) {
          return { assetId, alt: img.alt, src: '' };
        }
      }
      return img;
    });
    return { ...p, images: strippedImgs };
  });
  return changed ? { ...ch, paragraphs: nextParagraphs } : ch;
}

function hydrateChapterAssets(
  ch: ChapterData,
  assetUrlMap: Record<string, string>
): ChapterData {
  let changed = false;
  const nextParagraphs = ch.paragraphs.map((p) => {
    if (!p.images || p.images.length === 0) return p;
    if (!p.images.some((img) => Boolean(img.assetId))) return p;
    changed = true;
    return {
      ...p,
      images: p.images.map((img) =>
        img.assetId && assetUrlMap[img.assetId]
          ? { ...img, src: assetUrlMap[img.assetId] }
          : img
      ),
    };
  });
  return changed ? { ...ch, paragraphs: nextParagraphs } : ch;
}

export async function getDesktopDataDir(): Promise<string | null> {
  if (!getInvoke()) return null;
  try {
    return await tauriInvoke<string>('get_data_dir');
  } catch {
    return null;
  }
}

export async function readDesktopJsonOptional<T>(relPath: string): Promise<T | null> {
  if (!getInvoke()) return null;
  try {
    const raw = await tauriInvoke<string | null>('read_json_file', { relPath });
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function writeDesktopJson(relPath: string, data: unknown): Promise<void> {
  if (!getInvoke()) return;
  await tauriInvoke('write_json_file', {
    relPath,
    content: JSON.stringify(data),
  });
}

export async function saveDesktopBook(
  book: BookData,
  assetBlobs?: Record<string, Blob>
): Promise<void> {
  if (!getInvoke()) return;

  await tauriInvoke('delete_book_dir', { bookId: book.id });

  const mergedBlobs: Record<string, Blob> = { ...(assetBlobs || {}) };
  const inlineDataUrlPool = new Map<string, string>();
  const strippedChapters = book.chapters.map((ch) =>
    stripChapterForDesktop(ch, inlineDataUrlPool, mergedBlobs)
  );

  let coverAssetId = book.coverAssetId;
  let metaCoverImage = book.coverImage;
  if (!coverAssetId && metaCoverImage?.startsWith('data:image/')) {
    const existing = inlineDataUrlPool.get(metaCoverImage);
    if (existing) {
      coverAssetId = existing;
      metaCoverImage = undefined;
    } else {
      const coverBlob = dataUrlToBlob(metaCoverImage);
      if (coverBlob) {
        coverAssetId = 'cover_img';
        mergedBlobs[coverAssetId] = coverBlob;
        metaCoverImage = undefined;
      }
    }
  } else if (coverAssetId) {
    metaCoverImage = undefined;
  }

  // Write deduplicated binary image files into data/books/<bookId>/assets/
  const assetFiles: Record<string, { fileName: string; mime: string }> = {};
  for (const [assetId, blob] of Object.entries(mergedBlobs)) {
    const mime = blob.type || 'image/jpeg';
    const fileName = `${assetId}.${extFromMime(mime)}`;
    const b64 = await blobToBase64(blob);
    await tauriInvoke('write_binary_base64', {
      relPath: `books/${book.id}/assets/${fileName}`,
      b64,
    });
    assetFiles[assetId] = { fileName, mime };

    const cacheKey = `${book.id}::${assetId}`;
    if (!desktopSessionUrls.has(cacheKey)) {
      let reused: string | undefined;
      if (coverAssetId === assetId && book.coverImage?.startsWith('blob:')) {
        reused = book.coverImage;
      } else {
        for (const ch of book.chapters) {
          for (const p of ch.paragraphs) {
            const match = p.images?.find((i) => i.assetId === assetId && i.src.startsWith('blob:'));
            if (match) {
              reused = match.src;
              break;
            }
          }
          if (reused) break;
        }
      }
      desktopSessionUrls.set(cacheKey, reused || URL.createObjectURL(blob));
    }
  }

  // Write chapters in chunks of 100 chapters per JSON file
  for (let i = 0; i < strippedChapters.length; i += CHAPTER_CHUNK_SIZE) {
    const chunkIdx = Math.floor(i / CHAPTER_CHUNK_SIZE);
    const slice = strippedChapters.slice(i, i + CHAPTER_CHUNK_SIZE);
    await writeDesktopJson(
      `books/${book.id}/chapters/chunk_${String(chunkIdx).padStart(4, '0')}.json`,
      slice
    );
  }

  // Write meta.json last as commit marker
  const meta: DesktopBookMeta = {
    id: book.id,
    title: book.title,
    authorLine: book.authorLine,
    era: book.era,
    description: book.description,
    entities: book.entities,
    inlineComments: book.inlineComments,
    isCustom: true,
    format: book.format,
    coverTone: book.coverTone,
    coverImage: metaCoverImage,
    coverAssetId,
    assetFiles,
    updatedAt: Date.now(),
  };
  await writeDesktopJson(`books/${book.id}/meta.json`, meta);
}

export async function loadDesktopBooks(): Promise<BookData[]> {
  if (!getInvoke()) return [];
  try {
    const bookIds = await tauriInvoke<string[]>('list_book_ids');
    const loaded: { meta: DesktopBookMeta; book: BookData }[] = [];

    for (const bookId of bookIds) {
      const meta = await readDesktopJsonOptional<DesktopBookMeta>(`books/${bookId}/meta.json`);
      if (!meta) continue;

      const assetUrlMap: Record<string, string> = {};
      if (meta.assetFiles) {
        for (const [assetId, info] of Object.entries(meta.assetFiles)) {
          const cacheKey = `${bookId}::${assetId}`;
          const cached = desktopSessionUrls.get(cacheKey);
          if (cached) {
            assetUrlMap[assetId] = cached;
            continue;
          }
          const b64 = await tauriInvoke<string | null>('read_binary_base64', {
            relPath: `books/${bookId}/assets/${info.fileName}`,
          });
          if (b64) {
            const blob = base64ToBlob(b64, info.mime);
            const url = URL.createObjectURL(blob);
            desktopSessionUrls.set(cacheKey, url);
            assetUrlMap[assetId] = url;
          }
        }
      }

      const chunkFiles = await tauriInvoke<string[]>('list_dir_files', {
        relDir: `books/${bookId}/chapters`,
      });
      const chapters: ChapterData[] = [];
      for (const fileName of chunkFiles) {
        const chunk = await readDesktopJsonOptional<ChapterData[]>(
          `books/${bookId}/chapters/${fileName}`
        );
        if (Array.isArray(chunk)) {
          for (const ch of chunk) {
            chapters.push(hydrateChapterAssets(ch, assetUrlMap));
          }
        }
      }

      loaded.push({
        meta,
        book: {
          id: meta.id,
          title: meta.title,
          authorLine: meta.authorLine,
          era: meta.era,
          description: meta.description,
          entities: meta.entities || {},
          inlineComments: meta.inlineComments || {},
          isCustom: true,
          format: meta.format,
          coverTone: meta.coverTone,
          coverAssetId: meta.coverAssetId,
          coverImage: (meta.coverAssetId && assetUrlMap[meta.coverAssetId]) || meta.coverImage,
          chapters,
        },
      });
    }

    loaded.sort((a, b) => (b.meta.updatedAt || 0) - (a.meta.updatedAt || 0));
    return loaded.map((x) => x.book);
  } catch {
    return [];
  }
}

export async function deleteDesktopBook(bookId: string): Promise<void> {
  if (!getInvoke()) return;
  revokeDesktopBookUrls(bookId);
  await tauriInvoke('delete_book_dir', { bookId });
}

export interface DesktopCacheCleanupResult {
  freedBytes: number;
  remainingBytes: number;
}

export async function getDesktopCacheSizeBytes(): Promise<number> {
  if (!getInvoke()) return 0;
  try {
    return await tauriInvoke<number>('get_cache_size_bytes');
  } catch {
    return 0;
  }
}

export async function clearDesktopCache(): Promise<DesktopCacheCleanupResult | null> {
  if (!getInvoke()) return null;
  try {
    return await tauriInvoke<DesktopCacheCleanupResult>('clear_app_cache');
  } catch {
    return null;
  }
}
