import { BookData, ChapterData, ParagraphData } from '../types/reader';

const DB_NAME = 'suxin_reader_bookshelf_db';
const LEGACY_STORE = 'custom_books';
const META_STORE = 'book_meta';
const CHAPTER_STORE = 'book_chapters';
const ASSET_STORE = 'book_assets';
const DB_VERSION = 2;

const CHAPTER_BATCH_SIZE = 80;
const ASSET_BATCH_SIZE = 30;

interface BookMetaRecord {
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
  updatedAt: number;
}

interface BookChapterRecord {
  key: string;
  bookId: string;
  order: number;
  chapter: ChapterData;
}

interface BookAssetRecord {
  key: string;
  bookId: string;
  assetId: string;
  blob: Blob;
}

// Session-level ObjectURL registry keyed by `${bookId}::${assetId}` to avoid creating duplicate URLs or leaking memory
const sessionAssetUrls = new Map<string, string>();

function getOrCreateAssetUrl(bookId: string, assetId: string, blob: Blob): string {
  const key = `${bookId}::${assetId}`;
  const existing = sessionAssetUrls.get(key);
  if (existing) return existing;
  const url = URL.createObjectURL(blob);
  sessionAssetUrls.set(key, url);
  return url;
}

function revokeBookAssetUrls(bookId: string) {
  const prefix = `${bookId}::`;
  for (const [key, url] of sessionAssetUrls.entries()) {
    if (key.startsWith(prefix)) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
      sessionAssetUrls.delete(key);
    }
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LEGACY_STORE)) {
        db.createObjectStore(LEGACY_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CHAPTER_STORE)) {
        const chStore = db.createObjectStore(CHAPTER_STORE, { keyPath: 'key' });
        chStore.createIndex('by_bookId', 'bookId', { unique: false });
      }
      if (!db.objectStoreNames.contains(ASSET_STORE)) {
        const assetStore = db.createObjectStore(ASSET_STORE, { keyPath: 'key' });
        assetStore.createIndex('by_bookId', 'bookId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbTxDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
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

function stripChapterForStorage(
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
        return {
          assetId: img.assetId,
          alt: img.alt,
          src: '',
        };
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
          return {
            assetId,
            alt: img.alt,
            src: '',
          };
        }
      }
      return img;
    });
    return {
      ...p,
      images: strippedImgs,
    };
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
    const hasAssetRef = p.images.some((img) => Boolean(img.assetId));
    if (!hasAssetRef) return p;
    changed = true;
    return {
      ...p,
      images: p.images.map((img) => {
        if (img.assetId && assetUrlMap[img.assetId]) {
          return {
            ...img,
            src: assetUrlMap[img.assetId],
          };
        }
        return img;
      }),
    };
  });
  return changed ? { ...ch, paragraphs: nextParagraphs } : ch;
}

async function deleteByBookId(db: IDBDatabase, storeName: string, bookId: string): Promise<void> {
  const tx = db.transaction(storeName, 'readonly');
  const keys = await idbReq(tx.objectStore(storeName).index('by_bookId').getAllKeys(bookId));
  await idbTxDone(tx);

  for (let i = 0; i < keys.length; i += 200) {
    const delTx = db.transaction(storeName, 'readwrite');
    const store = delTx.objectStore(storeName);
    for (const k of keys.slice(i, i + 200)) {
      store.delete(k);
    }
    await idbTxDone(delTx);
  }
}

export async function saveLocalCustomBook(
  book: BookData,
  assetBlobs?: Record<string, Blob>
): Promise<void> {
  const db = await openDb();

  // Clear any prior v2 records for this bookId before writing fresh batches
  await deleteByBookId(db, CHAPTER_STORE, book.id);
  await deleteByBookId(db, ASSET_STORE, book.id);

  // Register incoming asset blobs & keep their ObjectURLs cached for this session
  const mergedBlobs: Record<string, Blob> = { ...(assetBlobs || {}) };
  const inlineDataUrlPool = new Map<string, string>();

  // Prepare stripped chapters (never duplicating image data strings across chapters)
  const strippedChapters = book.chapters.map((ch) =>
    stripChapterForStorage(ch, inlineDataUrlPool, mergedBlobs)
  );

  // Also ensure standalone coverImage data URL is moved into assets if not already tracked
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

  // Register existing blob URLs on sessionAssetUrls so they stay valid & deduplicated
  for (const [assetId, blob] of Object.entries(mergedBlobs)) {
    const cacheKey = `${book.id}::${assetId}`;
    if (!sessionAssetUrls.has(cacheKey)) {
      // Reuse URL from parsed book if already an object URL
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
      sessionAssetUrls.set(cacheKey, reused || URL.createObjectURL(blob));
    }
  }

  // 1. Write deduplicated binary Blobs in small batches
  const assetEntries = Object.entries(mergedBlobs);
  for (let i = 0; i < assetEntries.length; i += ASSET_BATCH_SIZE) {
    const tx = db.transaction(ASSET_STORE, 'readwrite');
    const store = tx.objectStore(ASSET_STORE);
    for (const [assetId, blob] of assetEntries.slice(i, i + ASSET_BATCH_SIZE)) {
      const rec: BookAssetRecord = {
        key: `${book.id}::${assetId}`,
        bookId: book.id,
        assetId,
        blob,
      };
      store.put(rec);
    }
    await idbTxDone(tx);
  }

  // 2. Write chapters in batches so structured-clone never hits memory limits
  for (let i = 0; i < strippedChapters.length; i += CHAPTER_BATCH_SIZE) {
    const tx = db.transaction(CHAPTER_STORE, 'readwrite');
    const store = tx.objectStore(CHAPTER_STORE);
    const slice = strippedChapters.slice(i, i + CHAPTER_BATCH_SIZE);
    for (let j = 0; j < slice.length; j++) {
      const order = i + j;
      const rec: BookChapterRecord = {
        key: `${book.id}::${String(order).padStart(6, '0')}`,
        bookId: book.id,
        order,
        chapter: slice[j],
      };
      store.put(rec);
    }
    await idbTxDone(tx);
  }

  // 3. Write tiny book metadata last (acts as commit marker)
  const meta: BookMetaRecord = {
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
    updatedAt: Date.now(),
  };
  const metaTx = db.transaction(META_STORE, 'readwrite');
  metaTx.objectStore(META_STORE).put(meta);
  await idbTxDone(metaTx);
}

export async function loadLocalCustomBooks(): Promise<BookData[]> {
  try {
    const db = await openDb();

    // Migrate any leftover v1 monolithic records into v2 chunked + deduplicated stores
    if (db.objectStoreNames.contains(LEGACY_STORE)) {
      const legacyTx = db.transaction(LEGACY_STORE, 'readonly');
      const legacyBooks = (await idbReq(legacyTx.objectStore(LEGACY_STORE).getAll())) as BookData[];
      await idbTxDone(legacyTx);

      for (const oldBook of legacyBooks) {
        await saveLocalCustomBook(oldBook);
        const delTx = db.transaction(LEGACY_STORE, 'readwrite');
        delTx.objectStore(LEGACY_STORE).delete(oldBook.id);
        await idbTxDone(delTx);
      }
    }

    const metaTx = db.transaction(META_STORE, 'readonly');
    const metas = (await idbReq(metaTx.objectStore(META_STORE).getAll())) as BookMetaRecord[];
    await idbTxDone(metaTx);

    metas.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const books: BookData[] = [];
    for (const meta of metas) {
      const assetTx = db.transaction(ASSET_STORE, 'readonly');
      const assetRecords = (await idbReq(
        assetTx.objectStore(ASSET_STORE).index('by_bookId').getAll(meta.id)
      )) as BookAssetRecord[];
      await idbTxDone(assetTx);

      const assetUrlMap: Record<string, string> = {};
      for (const aRec of assetRecords) {
        assetUrlMap[aRec.assetId] = getOrCreateAssetUrl(meta.id, aRec.assetId, aRec.blob);
      }

      const chTx = db.transaction(CHAPTER_STORE, 'readonly');
      const chRecords = (await idbReq(
        chTx.objectStore(CHAPTER_STORE).index('by_bookId').getAll(meta.id)
      )) as BookChapterRecord[];
      await idbTxDone(chTx);

      chRecords.sort((a, b) => a.order - b.order);
      const chapters = chRecords.map((r) => hydrateChapterAssets(r.chapter, assetUrlMap));

      books.push({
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
      });
    }

    return books;
  } catch {
    return [];
  }
}

export async function removeLocalCustomBook(bookId: string): Promise<void> {
  revokeBookAssetUrls(bookId);
  const db = await openDb();
  await deleteByBookId(db, CHAPTER_STORE, bookId);
  await deleteByBookId(db, ASSET_STORE, bookId);

  const metaTx = db.transaction(META_STORE, 'readwrite');
  metaTx.objectStore(META_STORE).delete(bookId);
  await idbTxDone(metaTx);

  if (db.objectStoreNames.contains(LEGACY_STORE)) {
    const legTx = db.transaction(LEGACY_STORE, 'readwrite');
    legTx.objectStore(LEGACY_STORE).delete(bookId);
    await idbTxDone(legTx);
  }
}
