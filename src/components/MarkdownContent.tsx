import React from 'react';

interface MarkdownContentProps {
  content: string;
  className?: string;
  size?: 'xs' | 'sm';
}

export function stripMarkdownPreview(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^(?:-{3,}|\*{3,}|_{3,})\s*$/gm, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*\*|\*\*|__|~~|`)/g, '')
    .replace(/(^|\s)[*_](?=\S)|(?<=\S)[*_](?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const INLINE_TOKEN_RE =
  /(\*\*\*[^*\n]+?\*\*\*|\*\*[^*\n]+?\*\*|__[^_\n]+?__|~~[^~\n]+?~~|`[^`\n]+?`|\*[^*\s][^*\n]*?\*|_[^_\s][^_\n]*?_)/g;

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;

  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith('***') && token.endsWith('***')) {
      nodes.push(
        <strong key={key} className="font-semibold italic text-slate-900 dark:text-white">
          {token.slice(3, -3)}
        </strong>
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900 dark:text-slate-50">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={key} className="line-through text-slate-400">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-[11px] font-mono-num text-slate-800 dark:text-slate-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  className = '',
  size = 'xs',
}) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`code-${blockKey++}`}
          className="p-2.5 rounded-xl bg-slate-900 dark:bg-slate-950 text-slate-100 text-[11px] font-mono-num overflow-x-auto leading-relaxed"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${blockKey++}`}
          className="my-2.5 border-slate-300/60 dark:border-slate-700/80"
        />
      );
      i++;
      continue;
    }

    // Headings (accepts optional space after # because Chinese LLM output often writes ###一、标题)
    const headingMatch = trimmed.match(/^(#{1,4})\s*(.+)$/);
    if (headingMatch && !headingMatch[2].startsWith('#')) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      const key = `h-${blockKey++}`;
      const styleClass =
        size === 'sm'
          ? level === 1
            ? 'text-[15px] font-bold text-slate-950 dark:text-white pt-1.5 pb-0.5'
            : level === 2
              ? 'text-[14px] font-bold text-slate-900 dark:text-slate-50 pt-1.5 pb-0.5'
              : 'text-[13px] font-semibold text-[#1E3A8A] dark:text-blue-300 pt-1'
          : level === 1
            ? 'text-[14px] font-bold text-slate-950 dark:text-white pt-1.5 pb-0.5'
            : level === 2
              ? 'text-[13px] font-bold text-slate-900 dark:text-slate-50 pt-1.5 pb-0.5'
              : 'text-[12.5px] font-semibold text-[#1E3A8A] dark:text-blue-300 pt-1';
      blocks.push(
        <div key={key} className={styleClass}>
          {renderInline(text, key)}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const key = `bq-${blockKey++}`;
      blocks.push(
        <blockquote
          key={key}
          className="pl-2.5 py-0.5 border-l-2 border-blue-400/80 dark:border-blue-500/70 text-slate-600 dark:text-slate-300 space-y-1"
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx} className="leading-relaxed">
              {renderInline(ql, `${key}-${qIdx}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      const key = `ul-${blockKey++}`;
      blocks.push(
        <ul key={key} className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-200">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item, `${key}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+[.)）]\s*/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)）]\s*/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)）]\s*/, ''));
        i++;
      }
      const key = `ol-${blockKey++}`;
      blocks.push(
        <ol key={key} className="list-decimal pl-4 space-y-1 text-slate-700 dark:text-slate-200">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item, `${key}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph (group contiguous plain lines until blank or block starter)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const nextTrim = lines[i].trim();
      if (
        !nextTrim ||
        nextTrim.startsWith('```') ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(nextTrim) ||
        /^#{1,4}\s*[^#]/.test(nextTrim) ||
        nextTrim.startsWith('>') ||
        /^[-*•]\s+/.test(nextTrim) ||
        /^\d+[.)）]\s*/.test(nextTrim)
      ) {
        break;
      }
      paraLines.push(nextTrim);
      i++;
    }
    const key = `p-${blockKey++}`;
    blocks.push(
      <p key={key} className="leading-relaxed text-slate-700 dark:text-slate-200">
        {paraLines.map((pl, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pl, `${key}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  const textSizeClass = size === 'sm' ? 'text-[13px]' : 'text-xs';
  return <div className={`space-y-2 ${textSizeClass} ${className}`}>{blocks}</div>;
};
