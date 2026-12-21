import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Brain,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FoldHorizontal,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Tag,
  UnfoldHorizontal,
  X,
} from 'lucide-react';
import { MarkdownContent, stripMarkdownPreview } from './MarkdownContent';
import {
  AiAnnotationKind,
  getAiAnnotationKind,
  resolveDisplayAnnotation,
} from '../lib/annotationAnchor';
import {
  AnnotationItem,
  BookData,
  BookmarkItem,
  HighlightColor,
} from '../types/reader';

interface MindMapBoardProps {
  books: BookData[];
  annotations: AnnotationItem[];
  bookmarks: BookmarkItem[];
  selectedBookId: string;
  onChangeBookId: (bookId: string) => void;
  onJumpToParagraph: (
    bookId: string,
    chapterId: string,
    paragraphId: string,
    annotationId?: string
  ) => void;
}

type NodeKind = 'root' | 'chapter' | 'paragraph' | 'annotation' | 'bookmark';

interface MindNode {
  id: string;
  kind: NodeKind;
  title: string;
  subtitle?: string;
  quote?: string;
  note?: string;
  notePreview?: string;
  stackQuote?: boolean;
  color?: HighlightColor;
  aiKind?: AiAnnotationKind;
  tags?: string[];
  bookId: string;
  chapterId?: string;
  paragraphId?: string;
  annotationId?: string;
  children: MindNode[];
}

interface PositionedNode {
  node: MindNode;
  x: number;
  y: number;
  width: number;
  height: number;
  parentId?: string;
}

const LEAF_COLOR_STYLE: Record<
  HighlightColor,
  { border: string; bg: string; bar: string; label: string; stroke: string }
> = {
  amber: {
    border: 'border-amber-200 dark:border-amber-800/70',
    bg: 'bg-amber-50/85 dark:bg-amber-950/35',
    bar: 'bg-amber-400',
    label: 'text-amber-700 dark:text-amber-300',
    stroke: '#F59E0B',
  },
  blue: {
    border: 'border-blue-200 dark:border-blue-800/70',
    bg: 'bg-blue-50/85 dark:bg-blue-950/35',
    bar: 'bg-blue-500',
    label: 'text-blue-700 dark:text-blue-300',
    stroke: '#3B82F6',
  },
  emerald: {
    border: 'border-emerald-200 dark:border-emerald-800/70',
    bg: 'bg-emerald-50/85 dark:bg-emerald-950/35',
    bar: 'bg-emerald-500',
    label: 'text-emerald-700 dark:text-emerald-300',
    stroke: '#10B981',
  },
  rose: {
    border: 'border-rose-200 dark:border-rose-800/70',
    bg: 'bg-rose-50/85 dark:bg-rose-950/35',
    bar: 'bg-rose-500',
    label: 'text-rose-700 dark:text-rose-300',
    stroke: '#F43F5E',
  },
};

const AI_LEAF_STYLE = {
  border: 'border-violet-300/90 dark:border-violet-700/80 border-dashed',
  bg: 'bg-violet-50/90 dark:bg-violet-950/35',
  bar: 'bg-violet-500',
  label: 'text-violet-700 dark:text-violet-300',
  stroke: '#8B5CF6',
};

function getLeafStyle(node: Pick<MindNode, 'color' | 'aiKind'>) {
  if (node.aiKind) return AI_LEAF_STYLE;
  return LEAF_COLOR_STYLE[node.color || 'blue'];
}

function visualWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    w += code > 0x7f ? 1 : 0.56;
  }
  return w;
}

function shouldStackQuote(node: Pick<MindNode, 'title' | 'quote'>): boolean {
  const q = (node.quote || '').trim();
  if (!q) return false;
  return visualWidth(q) > 9 || visualWidth(node.title || '') + visualWidth(q) > 19;
}

function getNodeSize(
  node: MindNode,
  memoryMode: boolean,
  measuredHeights?: Record<string, number>
): { width: number; height: number } {
  if (node.kind === 'root') return { width: 184, height: 50 };
  if (node.kind === 'chapter') return { width: 188, height: 46 };
  if (node.kind === 'paragraph') return { width: 196, height: 44 };
  if (node.kind === 'bookmark') {
    const width = 276;
    const measured = measuredHeights?.[node.id];
    if (measured && measured > 0) return { width, height: measured };
    const qLines = Math.min(2, Math.max(1, Math.ceil(visualWidth(node.quote || '') / 22)));
    return { width, height: 12 + 15 + 4 + qLines * 16 };
  }
  // Annotation leaf — real DOM measurement removes all trailing blank space
  const width = 288;
  const measured = measuredHeights?.[node.id];
  if (measured && measured > 0) return { width, height: measured };
  if (memoryMode) {
    const useStackedQuote = node.stackQuote ?? shouldStackQuote(node);
    const qLines = useStackedQuote
      ? Math.min(2, Math.max(1, Math.ceil(visualWidth(node.quote || '') / 23)))
      : 0;
    return { width, height: 14 + 16 + (qLines ? 4 + qLines * 15 + 4 : 0) + 4 + 22 };
  }
  const preview =
    node.notePreview !== undefined
      ? node.notePreview
      : node.note
        ? stripMarkdownPreview(node.note)
        : '';
  const useStackedQuote = node.stackQuote ?? shouldStackQuote(node);
  const qLines = useStackedQuote
    ? Math.min(2, Math.max(1, Math.ceil(visualWidth(node.quote || '') / 23)))
    : 0;
  const noteLines = preview ? Math.min(4, Math.max(1, Math.ceil(visualWidth(preview) / 23.5))) : 0;
  const height =
    14 +
    16 +
    (qLines ? 4 + qLines * 15 + 4 : 0) +
    (noteLines ? 4 + noteLines * 16 : 0);
  return { width: preview || qLines ? width : 248, height };
}

function layoutMindTree(
  root: MindNode,
  collapsed: Record<string, boolean>,
  memoryMode: boolean,
  measuredHeights: Record<string, number>
): {
  nodes: PositionedNode[];
  edges: {
    id: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    color?: HighlightColor;
    aiKind?: AiAnnotationKind;
  }[];
  totalWidth: number;
  totalHeight: number;
} {
  const X_GAP = 56;
  const Y_GAP = 10;

  const visibleChildren = (n: MindNode) => (collapsed[n.id] ? [] : n.children);

  const subtreeHeight = new Map<string, number>();
  function measure(n: MindNode): number {
    const { height } = getNodeSize(n, memoryMode, measuredHeights);
    const kids = visibleChildren(n);
    if (kids.length === 0) {
      subtreeHeight.set(n.id, height);
      return height;
    }
    let sum = 0;
    kids.forEach((k, idx) => {
      sum += measure(k);
      if (idx > 0) sum += Y_GAP;
    });
    const finalH = Math.max(height, sum);
    subtreeHeight.set(n.id, finalH);
    return finalH;
  }

  const totalHeight = Math.max(320, measure(root) + 72);

  const nodes: PositionedNode[] = [];
  const edges: {
    id: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    color?: HighlightColor;
    aiKind?: AiAnnotationKind;
  }[] = [];

  let maxRight = 0;

  function place(
    n: MindNode,
    x: number,
    topY: number,
    parentAnchor?: { id: string; x: number; y: number }
  ) {
    const { width, height } = getNodeSize(n, memoryMode, measuredHeights);
    const subH = subtreeHeight.get(n.id) || height;
    const nodeY = topY + (subH - height) / 2;

    nodes.push({
      node: n,
      x,
      y: nodeY,
      width,
      height,
      parentId: parentAnchor?.id,
    });
    maxRight = Math.max(maxRight, x + width);

    if (parentAnchor) {
      edges.push({
        id: `${parentAnchor.id}->${n.id}`,
        fromX: parentAnchor.x,
        fromY: parentAnchor.y,
        toX: x,
        toY: nodeY + height / 2,
        color: n.color,
        aiKind: n.aiKind,
      });
    }

    const kids = visibleChildren(n);
    if (kids.length > 0) {
      let curY = topY;
      const childrenTotalH = kids.reduce(
        (acc, k, idx) => acc + (subtreeHeight.get(k.id) || 44) + (idx > 0 ? Y_GAP : 0),
        0
      );
      if (childrenTotalH < subH) {
        curY += (subH - childrenTotalH) / 2;
      }

      const childX = x + width + X_GAP;
      const myAnchor = { id: n.id, x: x + width, y: nodeY + height / 2 };

      for (const k of kids) {
        const kH = subtreeHeight.get(k.id) || 44;
        place(k, childX, curY, myAnchor);
        curY += kH + Y_GAP;
      }
    }
  }

  place(root, 40, 36);

  return {
    nodes,
    edges,
    totalWidth: maxRight + 100,
    totalHeight,
  };
}

export const MindMapBoard: React.FC<MindMapBoardProps> = ({
  books,
  annotations,
  bookmarks,
  selectedBookId,
  onChangeBookId,
  onJumpToParagraph,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, number>>({});

  const [scope, setScope] = useState<'book' | 'all'>('book');
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<'any' | 'all'>('any');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [memoryMode, setMemoryMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>({});
  const [activeLeaf, setActiveLeaf] = useState<MindNode | null>(null);

  // Pan & Zoom state
  const [zoom, setZoom] = useState(0.95);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    dragging: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const activeBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) || books[0],
    [books, selectedBookId]
  );

  const targetBooks = useMemo(
    () => (scope === 'all' ? books : activeBook ? [activeBook] : []),
    [scope, books, activeBook]
  );

  // Aggregate available tags + counts across the current scope (annotations + starred bookmarks)
  const { availableTags, totalUnfilteredCount } = useMemo(() => {
    const allowedIds = new Set(targetBooks.map((b) => b.id));
    const counts = new Map<string, number>();
    let total = 0;

    for (const ann of annotations) {
      if (!allowedIds.has(ann.bookId)) continue;
      total++;
      const unique = new Set((ann.tags || []).map((t) => t.trim()).filter(Boolean));
      unique.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1));
    }
    for (const bm of bookmarks) {
      if (!allowedIds.has(bm.bookId) || !bm.isStarred) continue;
      total++;
      const unique = new Set((bm.customTags || []).map((t) => t.trim()).filter(Boolean));
      unique.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1));
    }

    const sorted = Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));

    return { availableTags: sorted, totalUnfilteredCount: total };
  }, [targetBooks, annotations, bookmarks]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const clearAllFilters = () => {
    setColorFilter('all');
    setSelectedTags([]);
  };

  const matchesTagFilter = (itemTags: string[] = []) => {
    if (selectedTags.length === 0) return true;
    const normalized = itemTags.map((t) => t.trim()).filter(Boolean);
    if (tagMatchMode === 'all') {
      return selectedTags.every((t) => normalized.includes(t));
    }
    return selectedTags.some((t) => normalized.includes(t));
  };

  const hasActiveFilter = colorFilter !== 'all' || selectedTags.length > 0;

  // Build hierarchical tree from Book -> Chapter -> Paragraph -> Annotations & Bookmarks
  const { rootNode, leafCount } = useMemo(() => {
    let totalLeaves = 0;

    const buildBookChildren = (book: BookData): MindNode[] => {
      const chNodes: MindNode[] = [];
      for (const ch of book.chapters) {
        const resolvedChapterAnns = annotations
          .filter((a) => a.bookId === book.id && a.chapterId === ch.id)
          .map((a) => resolveDisplayAnnotation(a, ch.paragraphs));

        const paraNodes: MindNode[] = [];
        for (const p of ch.paragraphs) {
          const pAnns = resolvedChapterAnns.filter(
            (a) =>
              a.paragraphId === p.id &&
              (colorFilter === 'all' || a.color === colorFilter) &&
              matchesTagFilter(a.tags)
          );
          const pBm =
            colorFilter === 'all'
              ? bookmarks.find(
                  (bm) =>
                    bm.bookId === book.id &&
                    bm.chapterId === ch.id &&
                    bm.paragraphId === p.id &&
                    bm.isStarred &&
                    matchesTagFilter(bm.customTags)
                )
              : undefined;

          if (pAnns.length === 0 && !pBm) continue;

          const leaves: MindNode[] = [];
          if (pBm) {
            totalLeaves++;
            leaves.push({
              id: `bm_${book.id}_${ch.id}_${p.id}`,
              kind: 'bookmark',
              title: '星标书签',
              quote: p.originalText.slice(0, 68),
              tags: pBm.customTags,
              bookId: book.id,
              chapterId: ch.id,
              paragraphId: p.id,
              children: [],
            });
          }

          for (const ann of pAnns) {
            totalLeaves++;
            const aiKind = getAiAnnotationKind(ann);
            const displayTags = aiKind
              ? ann.tags.filter((t) => t !== 'AI释义' && t !== 'AI札记')
              : ann.tags;
            const title =
              aiKind === 'define'
                ? 'AI 释义'
                : aiKind === 'note'
                  ? 'AI 札记'
                  : displayTags.length > 0
                    ? displayTags.join(' · ')
                    : '批注';
            const notePreview = ann.note ? stripMarkdownPreview(ann.note) : '';
            const stackQuote = shouldStackQuote({ title, quote: ann.quote });
            leaves.push({
              id: `ann_${ann.id}`,
              kind: 'annotation',
              title,
              quote: ann.quote,
              note: ann.note,
              notePreview,
              stackQuote,
              color: ann.color,
              aiKind,
              tags: ann.tags,
              bookId: book.id,
              chapterId: ch.id,
              paragraphId: p.id,
              annotationId: ann.id,
              children: [],
            });
          }

          paraNodes.push({
            id: `para_${book.id}_${ch.id}_${p.id}`,
            kind: 'paragraph',
            title: `${p.indexLabel} ${p.themeTitle || p.originalText.slice(0, 12) + '…'}`,
            subtitle: `${leaves.length} 条`,
            bookId: book.id,
            chapterId: ch.id,
            paragraphId: p.id,
            children: leaves,
          });
        }

        if (paraNodes.length > 0) {
          chNodes.push({
            id: `ch_${book.id}_${ch.id}`,
            kind: 'chapter',
            title: ch.chapterTitle,
            subtitle: `${paraNodes.length} 段`,
            bookId: book.id,
            chapterId: ch.id,
            children: paraNodes,
          });
        }
      }
      return chNodes;
    };

    if (scope === 'book' && activeBook) {
      const chChildren = buildBookChildren(activeBook);
      return {
        rootNode: {
          id: `root_${activeBook.id}`,
          kind: 'root' as const,
          title: activeBook.title,
          subtitle: `${chChildren.length} 章 · ${totalLeaves} 条`,
          bookId: activeBook.id,
          children: chChildren,
        },
        leafCount: totalLeaves,
      };
    }

    const allBookNodes: MindNode[] = targetBooks
      .map((b) => {
        const chChildren = buildBookChildren(b);
        return {
          id: `book_${b.id}`,
          kind: 'chapter' as const,
          title: b.title,
          subtitle: `${chChildren.length} 章`,
          bookId: b.id,
          children: chChildren,
        };
      })
      .filter((bn) => bn.children.length > 0);

    return {
      rootNode: {
        id: 'root_all',
        kind: 'root' as const,
        title: '全部典籍批注图谱',
        subtitle: `${allBookNodes.length} 部 · ${totalLeaves} 条`,
        bookId: activeBook?.id || '',
        children: allBookNodes,
      },
      leafCount: totalLeaves,
    };
  }, [activeBook, annotations, bookmarks, colorFilter, scope, selectedTags, tagMatchMode, targetBooks]);

  // Reset cached DOM heights when switching scope or active book so cache stays bounded
  useEffect(() => {
    setMeasuredHeights({});
  }, [scope, activeBook?.id]);

  const layout = useMemo(
    () => layoutMindTree(rootNode, collapsed, memoryMode, measuredHeights),
    [rootNode, collapsed, memoryMode, measuredHeights]
  );

  const layoutMeasureSignature = useMemo(
    () =>
      layout.nodes
        .map(
          (n) =>
            `${n.node.id}:${n.width}:${(n.node.quote || '').length}:${(n.node.notePreview ?? n.node.note ?? '').length}`
        )
        .join('|'),
    [layout.nodes]
  );

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const els = Array.from(canvas.querySelectorAll('[data-mind-node]')) as HTMLElement[];
    if (els.length === 0) return;

    setMeasuredHeights((prev) => {
      let changed = false;
      const next: Record<string, number> = { ...prev };
      for (const el of els) {
        const id = el.dataset.mindNode;
        if (!id) continue;
        // offsetHeight is unscaled CSS pixels (immune to zoom transform)
        const h = Math.ceil(el.offsetHeight);
        if (h > 0 && (!next[id] || Math.abs(next[id] - h) > 1)) {
          next[id] = h;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [layoutMeasureSignature, memoryMode, revealedIds, masteredIds]);

  const masteredCount = useMemo(
    () => Object.values(masteredIds).filter(Boolean).length,
    [masteredIds]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, [data-node-interactive]')) return;
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.dragging) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.dragging = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      setZoom((z) => Math.min(1.6, Math.max(0.45, Number((z + delta).toFixed(2)))));
    }
  };

  const handleCollapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const c of rootNode.children) {
      next[c.id] = true;
    }
    setCollapsed(next);
  };

  const handleResetView = () => {
    setZoom(0.95);
    setPan({ x: 24, y: 24 });
  };

  const handleExportOutline = () => {
    const lines: string[] = [`# ${rootNode.title} · 思维导图大纲`, ''];
    const walk = (n: MindNode, depth: number) => {
      const indent = '  '.repeat(depth);
      if (depth > 0) {
        if (n.kind === 'annotation') {
          lines.push(
            `${indent}- **[${n.title}]** 「${n.quote || ''}」 — ${n.note || '（划线）'}`
          );
        } else if (n.kind === 'bookmark') {
          lines.push(`${indent}- **[星标]** ${n.quote || ''}`);
        } else {
          lines.push(`${indent}- **${n.title}**`);
        }
      }
      n.children.forEach((k) => walk(k, depth + 1));
    };
    walk(rootNode, 0);
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rootNode.title}_导图大纲.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col bg-[#F7F8FA] dark:bg-slate-950 overflow-hidden">
      {/* Top Control Strip */}
      <div className="px-5 py-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-[#EEF4FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center">
              <Brain className="w-4 h-4" />
            </span>
            <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              书签注解 · 导图回顾
            </h1>
          </div>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

          {/* Scope & Book Picker */}
          <div className="flex items-center gap-1.5">
            <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setScope('book');
                  setSelectedTags([]);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  scope === 'book'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                单书导图
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope('all');
                  setSelectedTags([]);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  scope === 'all'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                全书汇总
              </button>
            </div>

            {scope === 'book' && (
              <select
                value={activeBook?.id || ''}
                onChange={(e) => {
                  onChangeBookId(e.target.value);
                  setSelectedTags([]);
                }}
                className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    《{b.title}》
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Right Controls: Color Filter + Memory Review Mode + Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden lg:flex items-center gap-1 p-0.5 rounded-xl bg-slate-100/80 dark:bg-slate-800">
            {(['all', 'amber', 'blue', 'emerald', 'rose'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColorFilter(c)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  colorFilter === c
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {c !== 'all' && (
                  <span className={`w-2 h-2 rounded-full ${LEAF_COLOR_STYLE[c].bar}`} />
                )}
                <span>{c === 'all' ? '全色' : ''}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setMemoryMode((v) => !v);
              setRevealedIds({});
            }}
            className={`h-8 px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors ${
              memoryMode
                ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300'
            }`}
          >
            {memoryMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{memoryMode ? `记忆回顾 (${masteredCount}/${leafCount})` : '记忆回顾'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportOutline}
            className="h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">导出大纲</span>
          </button>
        </div>
      </div>

      {/* Multi-Tag Filter Bar */}
      {availableTags.length > 0 && (
        <div className="px-5 py-1.5 bg-white/80 dark:bg-slate-900/75 border-b border-slate-200/60 dark:border-slate-800/80 flex items-center gap-2 shrink-0 overflow-x-auto">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 shrink-0">
            <Tag className="w-3 h-3" />
            <span>标签多选</span>
          </span>

          <button
            type="button"
            onClick={() => setSelectedTags([])}
            className={`h-6 px-2.5 rounded-lg text-[11px] font-medium shrink-0 transition-colors ${
              selectedTags.length === 0
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            全部
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            {availableTags.map(({ tag, count }) => {
              const active = selectedTags.includes(tag);
              const isAiTag = tag === 'AI释义' || tag === 'AI札记';
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`h-6 px-2 rounded-lg text-[11px] font-medium shrink-0 inline-flex items-center gap-1 border transition-colors ${
                    active
                      ? isAiTag
                        ? 'bg-violet-600 border-violet-600 text-white shadow-xs'
                        : 'bg-blue-600 border-blue-600 text-white shadow-xs'
                      : isAiTag
                        ? 'bg-violet-50/70 dark:bg-violet-950/30 border-violet-200/80 dark:border-violet-800/70 text-violet-700 dark:text-violet-300 hover:border-violet-400'
                        : 'bg-white dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-300'
                  }`}
                >
                  {isAiTag && <Sparkles className="w-2.5 h-2.5 shrink-0" />}
                  <span>{tag}</span>
                  <span
                    className={`text-[10px] font-mono-num ${
                      active ? 'text-white/80' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedTags.length >= 2 && (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0 ml-1">
              <button
                type="button"
                onClick={() => setTagMatchMode('any')}
                title="显示包含任意一个所选标签的节点"
                className={`px-2 py-0.5 rounded text-[10.5px] font-medium transition-colors ${
                  tagMatchMode === 'any'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                任一
              </button>
              <button
                type="button"
                onClick={() => setTagMatchMode('all')}
                title="仅显示同时包含全部所选标签的节点"
                className={`px-2 py-0.5 rounded text-[10.5px] font-medium transition-colors ${
                  tagMatchMode === 'all'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                全部
              </button>
            </div>
          )}

          {hasActiveFilter && (
            <div className="flex items-center gap-2 shrink-0 ml-auto pl-2">
              <span className="text-[11px] text-slate-400 font-mono-num">
                匹配 {leafCount} 条
              </span>
              <button
                type="button"
                onClick={clearAllFilters}
                className="h-6 px-2 rounded-lg text-[11px] text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-0.5 transition-colors"
              >
                <X className="w-3 h-3" />
                <span>清空</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Interactive Pan/Zoom Board */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
        style={{
          backgroundImage:
            'radial-gradient(rgba(148, 163, 184, 0.28) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
        className="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing select-none"
      >
        {rootNode.children.length === 0 ? (
          <div className="h-full flex items-center justify-center p-6">
            <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
                <Brain className="w-6 h-6" />
              </div>
              {hasActiveFilter && totalUnfilteredCount > 0 ? (
                <>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    没有符合所选筛选条件的记录
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {selectedTags.length >= 2 && tagMatchMode === 'all'
                      ? '当前为“全部匹配（交集）”模式，可以切换为“任一”或清空标签重试。'
                      : '可以调整颜色或标签筛选条件，查看其余导图节点。'}
                  </p>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>清空筛选条件</span>
                  </button>
                </>
              ) : (
                <>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    当前书目暂无批注与星标书签
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    在“典籍精读”页面划选任意句子做高亮批注，或点击段首星标后，这里会自动按「书目 → 章节 → 段落 → 批注」生成层级思维导图。
                  </p>
                  {activeBook?.chapters[0] && (
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToParagraph(
                          activeBook.id,
                          activeBook.chapters[0].id,
                          activeBook.chapters[0].paragraphs[0]?.id || ''
                        )
                      }
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <span>前往《{activeBook.title}》精读批注</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          <div
            ref={canvasRef}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
              willChange: 'transform',
              width: layout.totalWidth,
              height: layout.totalHeight,
            }}
            className="relative"
          >
            {/* SVG Cubic Bezier Tree Connectors */}
            <svg
              width={layout.totalWidth}
              height={layout.totalHeight}
              className="absolute inset-0 pointer-events-none"
            >
              {layout.edges.map((edge) => {
                const midX = (edge.fromX + edge.toX) / 2;
                const d = `M ${edge.fromX} ${edge.fromY} C ${midX} ${edge.fromY}, ${midX} ${edge.toY}, ${edge.toX} ${edge.toY}`;
                const strokeColor = edge.aiKind
                  ? AI_LEAF_STYLE.stroke
                  : edge.color
                    ? LEAF_COLOR_STYLE[edge.color].stroke
                    : '#CBD5E1';
                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity={edge.aiKind || edge.color ? 0.58 : 0.85}
                    strokeDasharray={edge.aiKind ? '4 3' : undefined}
                    strokeWidth={1.75}
                  />
                );
              })}
            </svg>

            {/* Mind Map Nodes */}
            {layout.nodes.map(({ node, x, y, width, height }) => {
              const hasChildren = node.children.length > 0;
              const isCollapsed = Boolean(collapsed[node.id]);

              if (node.kind === 'root') {
                return (
                  <div
                    key={node.id}
                    data-node-interactive
                    style={{ left: x, top: y, width, height }}
                    className="absolute rounded-xl bg-[#1E3A8A] dark:bg-blue-900 text-white px-3 py-1.5 shadow-md flex flex-col justify-center"
                  >
                    <div className="text-[13px] font-bold font-classical truncate leading-tight">
                      {node.title}
                    </div>
                    <div className="text-[10.5px] text-blue-200 truncate mt-0.5 leading-tight">
                      {node.subtitle}
                    </div>
                  </div>
                );
              }

              if (node.kind === 'chapter' || node.kind === 'paragraph') {
                return (
                  <div
                    key={node.id}
                    data-node-interactive
                    style={{ left: x, top: y, width, height }}
                    className={`absolute rounded-xl bg-white dark:bg-slate-900 border px-2.5 py-1.5 shadow-xs flex items-center justify-between gap-1.5 transition-colors ${
                      node.kind === 'chapter'
                        ? 'border-blue-200 dark:border-blue-800'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div
                      onClick={() => {
                        if (node.chapterId) {
                          onJumpToParagraph(
                            node.bookId,
                            node.chapterId,
                            node.paragraphId || ''
                          );
                        }
                      }}
                      className="min-w-0 cursor-pointer flex-1"
                    >
                      <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100 truncate leading-tight">
                        {node.title}
                      </div>
                      {node.subtitle && (
                        <div className="text-[10px] text-slate-400 truncate mt-0.5 leading-tight">
                          {node.subtitle}
                        </div>
                      )}
                    </div>

                    {hasChildren && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsed((prev) => ({
                            ...prev,
                            [node.id]: !prev[node.id],
                          }))
                        }
                        title={isCollapsed ? '展开分支' : '收起分支'}
                        className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors"
                      >
                        {isCollapsed ? (
                          <Plus className="w-3 h-3" />
                        ) : (
                          <Minus className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                );
              }

              if (node.kind === 'bookmark') {
                return (
                  <div
                    key={node.id}
                    data-node-interactive
                    data-mind-node={node.id}
                    onClick={() => setActiveLeaf(node)}
                    style={{ left: x, top: y, width }}
                    className="absolute rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 px-2.5 py-1.5 shadow-xs cursor-pointer hover:shadow-md transition-shadow flex flex-col justify-start gap-1 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 leading-tight">
                      <span className="flex items-center gap-1 shrink-0">
                        <Star className="w-2.5 h-2.5 fill-current" />
                        <span>星标</span>
                      </span>
                      {node.tags && node.tags.length > 0 && (
                        <span className="text-[10px] font-normal text-amber-600/80 truncate">
                          {node.tags.join(' · ')}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-classical text-slate-700 dark:text-slate-200 line-clamp-2 leading-[1.45]">
                      {node.quote}
                    </p>
                  </div>
                );
              }

              // Annotation / AI Leaf Node — hugs real content height, 2-line quote when long
              const style = getLeafStyle(node);
              const isRevealed = !memoryMode || Boolean(revealedIds[node.id]);
              const isMastered = Boolean(masteredIds[node.id]);
              const notePreview =
                node.notePreview !== undefined
                  ? node.notePreview
                  : node.note
                    ? stripMarkdownPreview(node.note)
                    : '';
              const isSelectedLeaf = activeLeaf?.id === node.id;
              const stackQuote = node.stackQuote ?? shouldStackQuote(node);

              return (
                <div
                  key={node.id}
                  data-node-interactive
                  data-mind-node={node.id}
                  onClick={() => {
                    if (memoryMode && !isRevealed) {
                      setRevealedIds((prev) => ({ ...prev, [node.id]: true }));
                    } else {
                      setActiveLeaf(node);
                    }
                  }}
                  style={{ left: x, top: y, width }}
                  className={`absolute rounded-xl border px-2.5 py-1.5 shadow-xs cursor-pointer hover:shadow-md transition-shadow flex flex-col justify-start gap-1 overflow-hidden ${style.bg} ${style.border} ${
                    isMastered
                      ? 'ring-2 ring-emerald-500/60'
                      : isSelectedLeaf
                        ? 'ring-2 ring-blue-500/45 shadow-md'
                        : ''
                  }`}
                >
                  {/* Row 1: Type badge + optional inline short quote chip + memory check */}
                  <div className="flex items-center justify-between gap-1.5 min-w-0 leading-tight shrink-0">
                    <div className="flex items-center gap-1 min-w-0 flex-1 text-[10.5px]">
                      {node.aiKind ? (
                        <Sparkles className="w-2.5 h-2.5 text-violet-600 dark:text-violet-400 shrink-0" />
                      ) : (
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.bar}`} />
                      )}
                      <span className={`font-semibold truncate ${style.label}`}>
                        {node.title}
                      </span>
                      {node.quote && !stackQuote && (
                        <span className="min-w-0 truncate px-1 rounded bg-white/75 dark:bg-slate-900/50 text-[10.5px] font-classical text-slate-600 dark:text-slate-300">
                          “{node.quote}”
                        </span>
                      )}
                    </div>

                    {memoryMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMasteredIds((prev) => ({
                            ...prev,
                            [node.id]: !prev[node.id],
                          }));
                        }}
                        title="标记已掌握"
                        className={`px-1.5 py-0 rounded text-[9.5px] leading-[16px] font-medium flex items-center gap-0.5 shrink-0 transition-colors ${
                          isMastered
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white/80 dark:bg-slate-800 text-slate-500 hover:text-emerald-600'
                        }`}
                      >
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        <span>{isMastered ? '已记' : '记住'}</span>
                      </button>
                    )}
                  </div>

                  {/* Optional 2-line quote strip for longer original excerpts */}
                  {node.quote && stackQuote && (
                    <p
                      title={node.quote}
                      className="px-1.5 py-0.5 rounded bg-white/70 dark:bg-slate-900/45 text-[10.5px] font-classical text-slate-600 dark:text-slate-300 line-clamp-2 leading-[1.4]"
                    >
                      “{node.quote}”
                    </p>
                  )}

                  {/* Adaptive 1–4 line cleaned note preview (or compact memory reveal bar) */}
                  {isRevealed ? (
                    notePreview ? (
                      <p className="text-[11px] text-slate-700 dark:text-slate-200 line-clamp-4 leading-[1.45]">
                        {notePreview}
                      </p>
                    ) : null
                  ) : (
                    <div className="rounded bg-white/80 dark:bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-indigo-600 dark:text-indigo-300 font-medium text-center leading-tight">
                      点击揭晓批注要点
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom-Left Floating Zoom & Tree Toolbar */}
        <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-lg">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
            title="缩小"
            className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono-num text-slate-600 dark:text-slate-300 px-1.5 min-w-[46px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
            title="放大"
            className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
          >
            <Plus className="w-4 h-4" />
          </button>

          <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

          <button
            type="button"
            onClick={handleResetView}
            title="居中适配画布"
            className="h-8 px-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>重置视图</span>
          </button>

          <button
            type="button"
            onClick={() => setCollapsed({})}
            title="展开全部层级"
            className="h-8 px-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1"
          >
            <UnfoldHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">全部展开</span>
          </button>

          <button
            type="button"
            onClick={handleCollapseAll}
            title="收起至章节层级"
            className="h-8 px-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1"
          >
            <FoldHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">只看章节</span>
          </button>
        </div>

        {/* Bottom-Right Leaf Node Inspector Card */}
        {activeLeaf && (
          <div className="absolute bottom-4 right-4 z-20 max-w-sm w-full rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                  activeLeaf.kind === 'bookmark'
                    ? 'text-amber-700 dark:text-amber-300'
                    : getLeafStyle(activeLeaf).label
                }`}
              >
                {activeLeaf.aiKind && <Sparkles className="w-3.5 h-3.5" />}
                {activeLeaf.kind === 'bookmark' && <Star className="w-3.5 h-3.5 fill-current" />}
                <span>{activeLeaf.title}</span>
              </span>
              <button
                type="button"
                onClick={() => setActiveLeaf(null)}
                className="text-xs text-slate-400 hover:text-slate-700"
              >
                关闭
              </button>
            </div>

            {activeLeaf.tags && activeLeaf.tags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {activeLeaf.tags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleTag(t)}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium transition-colors ${
                      selectedTags.includes(t)
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-blue-600'
                    }`}
                  >
                    #{t}
                  </button>
                ))}
              </div>
            )}

            {activeLeaf.quote && (
              <blockquote className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs font-classical text-slate-800 dark:text-slate-100 leading-relaxed">
                “{activeLeaf.quote}”
              </blockquote>
            )}

            {activeLeaf.note && (
              <div className="max-h-56 overflow-y-auto pr-1">
                <MarkdownContent content={activeLeaf.note} />
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setRevealedIds({})}
                className="text-[11px] text-slate-400 hover:text-slate-600 flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>重温</span>
              </button>
              {activeLeaf.chapterId && activeLeaf.paragraphId && (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToParagraph(
                      activeLeaf.bookId,
                      activeLeaf.chapterId!,
                      activeLeaf.paragraphId!,
                      activeLeaf.annotationId
                    )
                  }
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1"
                >
                  <span>回溯原文</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
