/**
 * z3-n3 · 带引用的问答（没有依据就明说不知道）
 *
 * 验收点（`npm run check z3-n3`）：
 *   1. 有相关资料 → 答案 + 引用，且引用指向正确那条
 *   2. 检索不到 → grounded:false，citations 为空，答案明确说"资料不足"
 *      （验收会故意给一个连不上的 baseUrl：如果你检索不到还去调模型，就会超时失败）
 *   3. 模型引用 [99] 这种超范围编号要被过滤
 *
 * 最重要的一条：检索无命中时**不要调模型**。它一定会编。
 */
import type { VectorStore } from "../z3-n2/vector-store.ts";

export interface Citation {
  index: number;
  id: string;
  text: string;
  score: number;
}

export interface GroundedAnswer {
  answer: string;
  citations: Citation[];
  grounded: boolean;
}

export interface AnswerOptions {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  topK?: number;
  minScore?: number;
}

export async function answerWithCitations(
  _question: string,
  _store: VectorStore,
  _opts: AnswerOptions,
): Promise<GroundedAnswer> {
  // TODO 1: store.search(question, topK) 后按 minScore 过滤
  // TODO 2: 过滤后为空 → 直接返回 grounded:false + "资料里没有…"，**不调模型**
  // TODO 3: 有命中 → 拼 context（带 [1][2] 编号），调 /chat/completions
  // TODO 4: 从回答里提取 [n]，只保留 1..hits.length 范围内的引用
  throw new Error("还没实现 answerWithCitations");
}
