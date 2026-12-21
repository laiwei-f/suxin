import { AnnotationItem, ParagraphData } from '../types/reader';

export type AiAnnotationKind = 'define' | 'note' | null;

const AI_QUOTE_PREFIX_RE =
  /^(?:\[?(?:词句释义|精读解析|训诂词义与名物考据|训诂词典|思辨推演)\]?[：:\s]*)+/;

export function getAiAnnotationKind(
  ann: Pick<AnnotationItem, 'tags' | 'quote'>
): AiAnnotationKind {
  const tags = ann.tags || [];
  if (tags.includes('AI释义')) return 'define';
  if (tags.includes('AI札记')) return 'note';
  const q = (ann.quote || '').trim();
  if (/^\[?词句释义/.test(q)) return 'define';
  if (/^(?:\[?(?:精读解析|训诂词义与名物考据|训诂词典|思辨推演)\]?|推演《)/.test(q)) {
    return 'note';
  }
  return null;
}

export function stripAiQuotePrefix(raw: string): {
  text: string;
  hadDefinePrefix: boolean;
  hadPrefix: boolean;
} {
  const trimmed = raw.trim();
  const prefixMatch = trimmed.match(AI_QUOTE_PREFIX_RE);
  if (!prefixMatch) {
    return { text: trimmed, hadDefinePrefix: false, hadPrefix: false };
  }
  const prefix = prefixMatch[0];
  const hadDefinePrefix = prefix.includes('词句释义');
  const cleaned = trimmed
    .slice(prefix.length)
    .replace(/[…]+$/g, '')
    .replace(/\.{3,}$/g, '')
    .trim();
  return { text: cleaned, hadDefinePrefix, hadPrefix: true };
}

export function resolveAiAnnotationAnchor(
  questionOrQuote: string,
  answer: string,
  paragraphs: ParagraphData[]
): { paragraphId: string; quote: string; tag: string } | null {
  const stripped = stripAiQuotePrefix(questionOrQuote);
  const tag = stripped.hadDefinePrefix ? 'AI释义' : 'AI札记';

  // 1. Exact phrase match in paragraph text
  if (stripped.text.length >= 2 && stripped.text.length <= 200) {
    const exactMatch = paragraphs.find((p) =>
      (p.originalText || '').includes(stripped.text)
    );
    if (exactMatch) {
      return {
        paragraphId: exactMatch.id,
        quote: stripped.text,
        tag,
      };
    }
  }

  // 2. Fallback: look for cited [indexLabel] (e.g. [9.4]) inside AI answer
  if (answer) {
    const indexMatch = answer.match(/\[(\d+\.\d+)\]/);
    if (indexMatch) {
      const targetLabel = indexMatch[1];
      const byLabel = paragraphs.find((p) => p.indexLabel === targetLabel);
      if (byLabel) {
        return {
          paragraphId: byLabel.id,
          quote: stripped.text || questionOrQuote.trim(),
          tag,
        };
      }
    }
  }

  return null;
}

export function resolveDisplayAnnotation(
  ann: AnnotationItem,
  paragraphs: ParagraphData[]
): AnnotationItem {
  const stripped = stripAiQuotePrefix(ann.quote || '');
  if (!stripped.hadPrefix) return ann;

  const currentPara = paragraphs.find((p) => p.id === ann.paragraphId);
  const currentHasQuote =
    stripped.text.length >= 2 &&
    Boolean(currentPara && (currentPara.originalText || '').includes(stripped.text));

  if (currentHasQuote) {
    return stripped.text !== ann.quote ? { ...ann, quote: stripped.text } : ann;
  }

  const resolved = resolveAiAnnotationAnchor(ann.quote || '', ann.note || '', paragraphs);
  if (!resolved) return ann;

  return {
    ...ann,
    paragraphId: resolved.paragraphId,
    quote: resolved.quote,
  };
}
