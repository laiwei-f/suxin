import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Star,
  UnfoldHorizontal,
  FoldHorizontal,
  Download,
} from 'lucide-react';
import { MarkdownContent, stripMarkdownPreview } from './MarkdownContent';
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
  color?: HighlightColor;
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
  { border: string; bg: string; bar: string; label: string }
> = {
  amber: {
    border: 'border-amber-200 dark:border-amber-800/70',
    bg: 'bg-amber-50/70 dark:bg-amber-950/30',
    bar: 'bg-amber-400',
    label: 'text-amber-700 dark:text-amber-300',
  },
  blue: {
    border: 'border-blue-200 dark:border-blue-800/70',
    bg: 'bg-blue-50/70 dark:bg-blue-950/30',
    bar: 'bg-blue-500',
    label: 'text-blue-700 dark:text-blue-300',
  },
  emerald: {
    border: 'border-emerald-200 dark:border-emerald-800/70',
    bg: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    bar: 'bg-emerald-500',
    label: 'text-emerald-700 dark:text-emerald-300',
  },
  rose: {
    border: 'border-rose-200 dark:border-rose-800/70',
    bg: 'bg-rose-50/70 dark:bg-rose-950/30',
    bar: 'bg-rose-500',
    label: 'text-rose-700 dark:text-rose-300',
  },
};

function getNodeSize(node: MindNode, memoryMode: boolean): { width: number; height: number } {
  if (node.kind === 'root') return { width: 210, height: 68 };
  if (node.kind === 'chapter') return { width: 210, height: 60 };
  if (node.kind === 'paragraph') return { width: 220, height: 64 };
  if (node.kind === 'bookmark') return { width: 250, height: 82 };
  // Annotation leaf
  if (memoryMode) return { width: 270, height: 112 };
  const hasNote = Boolean(node.note && node.note.trim().length > 0);
  return { width: 280, height: hasNote ? 128 : 88 };
}

function layoutMindTree(
  root: MindNode,
  collapsed: Record<string, boolean>,
  memoryMode: boolean
): {
  nodes: PositionedNode[];
  edges: { id: string; fromX: number; fromY: number; toX: number; toY: number; color?: HighlightColor }[];
  totalWidth: number;
  totalHeight: number;
} {
  const X_GAP = 72;
  const Y_GAP = 22;

  const visibleChildren = (n: MindNode) =>
    collapsed[n.id] ? [] : n.children;

  // Measure subtree heights bottom-up
  const subtreeHeight = new Map<string, number>();
  function measure(n: MindNode): number {
    const { height } = getNodeSize(n, memoryMode);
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

  const totalHeight = Math.max(360, measure(root) + 80);

  const nodes: PositionedNode[] = [];
  const edges: {
    id: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    color?: HighlightColor;
  }[] = [];

  let maxRight = 0;

  function place(
    n: MindNode,
    x: number,
    topY: number,
    parentAnchor?: { id: string; x: number; y: number }
  ) {
    const { width, height } = getNodeSize(n, memoryMode);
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
      });
    }

    const kids = visibleChildren(n);
    if (kids.length > 0) {
      let curY = topY;
      // Center children block if shorter than node height
      const childrenTotalH = kids.reduce(
        (acc, k, idx) => acc + (subtreeHeight.get(k.id) || 60) + (idx > 0 ? Y_GAP : 0),
        0
      );
      if (childrenTotalH < subH) {
        curY += (subH - childrenTotalH) / 2;
      }

      const childX = x + width + X_GAP;
      const myAnchor = { id: n.id, x: x + width, y: nodeY + height / 2 };

      for (const k of kids) {
        const kH = subtreeHeight.get(k.id) || 60;
        place(k, childX, curY, myAnchor);
        curY += kH + Y_GAP;
      }
    }
  }

  place(root, 48, 40);

  return {
    nodes,
    edges,
    totalWidth: maxRight + 120,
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

  const [scope, setScope] = useState<'book' | 'all'>('book');
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [memoryMode, setMemoryMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>({});
  const [activeLeaf, setActiveLeaf] = useState<MindNode | null>(null);

  // Pan & Zoom state
  const [zoom, setZoom] = useState(0.95);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; origX: number; origY: number }>({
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

  // Build hierarchical tree from Book -> Chapter -> Paragraph -> Annotations & Bookmarks
  const { rootNode, leafCount } = useMemo(() => {
    const targetBooks = scope === 'all' ? books : activeBook ? [activeBook] : [];
    let totalLeaves = 0;

    const buildBookChildren = (book: BookData): MindNode[] => {
      const chNodes: MindNode[] = [];
      for (const ch of book.chapters) {
        const paraNodes: MindNode[] = [];
        for (const p of ch.paragraphs) {
          const pAnns = annotations.filter(
            (a) =>
              a.bookId === book.id &&
              a.chapterId === ch.id &&
              a.paragraphId === p.id &&
              (colorFilter === 'all' || a.color === colorFilter)
          );
          const pBm = bookmarks.find(
            (bm) =>
              bm.bookId === book.id &&
              bm.chapterId === ch.id &&
              bm.paragraphId === p.id &&
              bm.isStarred
          );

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
            leaves.push({
              id: `ann_${ann.id}`,
              kind: 'annotation',
              title: ann.tags.length > 0 ? ann.tags.join(' · ') : '读书批注',
              quote: ann.quote,
              note: ann.note,
              color: ann.color,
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
            title: `${p.indexLabel} ${p.themeTitle || p.originalText.slice(0, 14) + '…'}`,
            subtitle: `${leaves.length} 条记录`,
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
            subtitle: `${ch.volumeTitle} · ${paraNodes.length} 段`,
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
          subtitle: `${chChildren.length} 章节有批注书签`,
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
          subtitle: `${chChildren.length} 个有批注章节`,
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
        subtitle: `${allBookNodes.length} 部书 · ${totalLeaves} 条书签注解`,
        bookId: activeBook?.id || '',
        children: allBookNodes,
      },
      leafCount: totalLeaves,
    };
  }, [activeBook, annotations, bookmarks, books, colorFilter, scope]);

  const layout = useMemo(
    () => layoutMindTree(rootNode, collapsed, memoryMode),
    [rootNode, collapsed, memoryMode]
  );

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
          lines.push(`${indent}- **[批注]** 「${n.quote || ''}」 — ${n.note || '（划线）'}`);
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
      {/* Top Floating Control Strip */}
      <div className="px-5 py-3 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#EEF4FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center">
              <Brain className="w-4 h-4" />
            </span>
            <div>
              <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                书签注解 · 导图回顾画板
              </h1>
              <p className="text-[11px] text-slate-400">
                拖拽平移画布 · 按层次折叠章节 · 点击注解卡片跳转原文
              </p>
            </div>
          </div>

          <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

          {/* Scope & Book Picker */}
          <div className="flex items-center gap-1.5">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setScope('book')}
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
                onClick={() => setScope('all')}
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
                onChange={(e) => onChangeBookId(e.target.value)}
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
          {/* Color Filter */}
          <div className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-slate-100/80 dark:bg-slate-800">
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

          {/* Memory Review Toggle */}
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
            <span>{memoryMode ? `记忆回顾中 (${masteredCount}/${leafCount})` : '记忆回顾模式'}</span>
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
            </div>
          </div>
        ) : (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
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
                const strokeColor =
                  edge.color === 'amber'
                    ? '#F59E0B'
                    : edge.color === 'blue'
                      ? '#3B82F6'
                      : edge.color === 'emerald'
                        ? '#10B981'
                        : edge.color === 'rose'
                          ? '#F43F5E'
                          : '#CBD5E1';
                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity={edge.color ? 0.55 : 0.85}
                    strokeWidth={2}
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
                    className="absolute rounded-2xl bg-[#1E3A8A] dark:bg-blue-900 text-white p-3.5 shadow-md flex flex-col justify-center"
                  >
                    <div className="text-sm font-bold font-classical truncate">
                      {node.title}
                    </div>
                    <div className="text-[11px] text-blue-200 truncate mt-0.5">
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
                    className={`absolute rounded-2xl bg-white dark:bg-slate-900 border px-3.5 py-2.5 shadow-xs flex items-center justify-between gap-2 transition-colors ${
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
                      className="min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                        {node.title}
                      </div>
                      {node.subtitle && (
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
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
                        className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors"
                      >
                        {isCollapsed ? (
                          <Plus className="w-3.5 h-3.5" />
                        ) : (
                          <Minus className="w-3.5 h-3.5" />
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
                    onClick={() => setActiveLeaf(node)}
                    style={{ left: x, top: y, width, height }}
                    className="absolute rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 p-3 shadow-xs cursor-pointer hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      <span className="flex items-center gap-1">
                        <Star className="w-3 h-3 fill-current" />
                        <span>星标书签</span>
                      </span>
                      {node.tags && node.tags.length > 0 && (
                        <span className="text-amber-600/80 truncate max-w-[110px]">
                          {node.tags.join(' · ')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-classical text-slate-700 dark:text-slate-200 line-clamp-2">
                      {node.quote}
                    </p>
                  </div>
                );
              }

              // Annotation Leaf Node
              const style = LEAF_COLOR_STYLE[node.color || 'blue'];
              const isRevealed = !memoryMode || Boolean(revealedIds[node.id]);
              const isMastered = Boolean(masteredIds[node.id]);

              return (
                <div
                  key={node.id}
                  data-node-interactive
                  onClick={() => {
                    if (memoryMode && !isRevealed) {
                      setRevealedIds((prev) => ({ ...prev, [node.id]: true }));
                    } else {
                      setActiveLeaf(node);
                    }
                  }}
                  style={{ left: x, top: y, width, height }}
                  className={`absolute rounded-2xl border p-3 shadow-xs cursor-pointer hover:shadow-md transition-all flex flex-col justify-between overflow-hidden ${style.bg} ${style.border} ${
                    isMastered ? 'ring-2 ring-emerald-500/60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={`font-semibold truncate flex items-center gap-1.5 ${style.label}`}>
                      <span className={`w-2 h-2 rounded-full ${style.bar}`} />
                      <span className="truncate">{node.title}</span>
                    </span>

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
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium flex items-center gap-0.5 transition-colors ${
                          isMastered
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white/80 dark:bg-slate-800 text-slate-500 hover:text-emerald-600'
                        }`}
                      >
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        <span>{isMastered ? '已记' : '记住了'}</span>
                      </button>
                    )}
                  </div>

                  {node.quote && (
                    <div className="text-xs font-classical text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug">
                      “{node.quote}”
                    </div>
                  )}

                  {isRevealed ? (
                    node.note ? (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
                        {stripMarkdownPreview(node.note)}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400 italic">重点划线摘录</div>
                    )
                  ) : (
                    <div className="rounded-lg bg-white/80 dark:bg-slate-800/80 px-2.5 py-1.5 text-[11px] text-indigo-600 dark:text-indigo-300 font-medium text-center">
                      回忆你的批注要点 · 点击揭晓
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
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {activeLeaf.title}
              </span>
              <button
                type="button"
                onClick={() => setActiveLeaf(null)}
                className="text-xs text-slate-400 hover:text-slate-700"
              >
                关闭
              </button>
            </div>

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
