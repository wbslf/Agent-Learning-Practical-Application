/**
 * z3-n1 · 切块：把文档切成能检索的最小单元
 *
 * 验收点（`npm run check z3-n1`）：
 *   1. 每块不超过 maxChars，且内容来自原文
 *   2. 偏移量能精确切回原文（SAMPLE.slice(start,end) === text）
 *   3. 从句子边界切，不从词中间截断（除最后一块，都该以句末标点结尾）
 *   4. overlap 真的产生了重叠
 *   5. 空文本 → 空数组；单句超长 → 硬切且不死循环
 *
 * 思路：先按句末标点切成句子，再贪心装块。硬切超长句时步进 maxChars-overlap 形成重叠。
 */
export interface Chunk {
  id: string;
  text: string;
  startIndex: number;
  endIndex: number;
}

export interface ChunkOptions {
  maxChars?: number;
  overlap?: number;
}

const SENTENCE_END = /[。！？!?；;…\n]/;

export function chunkText(_text: string, _opts: ChunkOptions = {}): Chunk[] {
  // TODO 1: 规范化换行，空文本直接返回 []
  //
  // TODO 2: 写一个 splitSentences(text) 返回 { text, start }[]，
  //         遇到 SENTENCE_END 里的字符就断句，并记下每句的起始偏移
  //
  // TODO 3: 贪心装块：累积句子直到超过 maxChars，
  //         切块时从上一块结尾取 overlap 个字符接到下一块开头（bufStart 要相应回退）
  //
  // TODO 4: 单句超长时硬切：每片 maxChars，步进 max(1, maxChars-overlap)
  //
  // TODO 5: push 时注意 trim 之后要修正 startIndex，否则切片对不上
  throw new Error("还没实现 chunkText");
}
