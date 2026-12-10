/**
 * z3-n1 · 切块（chunking）：把文档切成能检索的最小单元
 *
 * RAG 效果差，一半原因在切块，不是模型。
 * 切太碎 → 一句话被切成两半，语义丢失；切太大 → 检索命中但塞不进上下文，或者把无关内容带进去。
 *
 * 交付物：chunkText(text, opts) → Chunk[]
 * 要求：
 *   - 优先按段落/句子边界切，不要从词中间截断
 *   - 支持 overlap（相邻块重叠），保证跨块的句子两边都能被检索到
 *   - 每块带 startIndex/endIndex，能溯源回原文
 *   - 中文要能正确按句号、问号、感叹号切
 */

export interface Chunk {
  id: string;
  text: string;
  startIndex: number;
  endIndex: number;
}

export interface ChunkOptions {
  /** 单块目标字符数上限 */
  maxChars?: number;
  /** 相邻块重叠字符数 */
  overlap?: number;
}

/** 中文句末标点也算句子边界 —— 只按 \n\n 切会切出超长块。 */
const SENTENCE_END = /[。！？!?；;…\n]/;

interface Sentence {
  text: string;
  start: number;
}

/** 切成句子，并记下每句在原文里的起始偏移。 */
function splitSentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  let buf = "";
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (buf.length === 0) start = i;
    buf += ch;
    if (SENTENCE_END.test(ch)) {
      out.push({ text: buf, start });
      buf = "";
    }
  }
  if (buf) out.push({ text: buf, start });
  return out;
}

export function chunkText(text: string, opts: ChunkOptions = {}): Chunk[] {
  const maxChars = opts.maxChars ?? 240;
  const overlap = Math.max(0, Math.min(opts.overlap ?? 40, maxChars - 1));

  const src = text.replace(/\r\n/g, "\n");
  if (src.trim().length === 0) return [];

  const sentences = splitSentences(src);
  const chunks: Chunk[] = [];

  const push = (body: string, start: number) => {
    const trimmedStart = body.length - body.trimStart().length;
    const clean = body.trim();
    if (clean.length === 0) return;
    const s = start + trimmedStart;
    chunks.push({ id: `c${chunks.length}`, text: clean, startIndex: s, endIndex: s + clean.length });
  };

  /** 缓冲区状态：累积若干句，直到超过 maxChars 就切一块。 */
  let buf = "";
  let bufStart = 0;

  for (const sent of sentences) {
    // 单句就超过上限：只能硬切。每次切 maxChars，步进 maxChars-overlap 形成重叠。
    if (sent.text.length > maxChars) {
      if (buf.trim().length > 0) {
        push(buf, bufStart);
        buf = "";
      }
      const step = Math.max(1, maxChars - overlap);
      for (let off = 0; off < sent.text.length; off += step) {
        const piece = sent.text.slice(off, off + maxChars);
        chunks.push({
          id: `c${chunks.length}`,
          text: piece,
          startIndex: sent.start + off,
          endIndex: sent.start + off + piece.length,
        });
        if (off + maxChars >= sent.text.length) break;
      }
      continue;
    }

    // 再放一句就超了：先把当前缓冲切成一块
    if (buf.length > 0 && buf.length + sent.text.length > maxChars) {
      push(buf, bufStart);
      // 重叠：从上一块尾部取 overlap 个字符，作为下一块的开头
      const tailLen = Math.min(overlap, buf.length);
      const tail = tailLen > 0 ? buf.slice(-tailLen) : "";
      buf = tail + sent.text;
      bufStart = sent.start - tail.length;
      continue;
    }

    if (buf.length === 0) bufStart = sent.start;
    buf += sent.text;
  }

  if (buf.trim().length > 0) push(buf, bufStart);

  return chunks;
}
