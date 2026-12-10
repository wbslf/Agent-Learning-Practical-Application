/**
 * z3-boss · BOSS：可溯源的文档问答系统
 *
 * 验收点（`npm run check z3-boss`）：
 *   1. stats() 的文档数/块数正确
 *   2. 每条引用的 [startIndex, endIndex] 能精确切回原文
 *   3. 精确术语（如 text/event-stream）能被召回 —— 需要关键词融合
 *   4. ask() 返回带引用的答案（不传 baseUrl 时走抽取式）
 *   5. 范围外问题不硬答
 *
 * 纯向量检索对精确术语不敏感（哈希向量看不出 `ERR_XXX` 的语义），
 * 所以要用「向量×0.7 + 关键词命中率×0.3」的混合评分。
 */
import { chunkText } from "../z3-n1/chunker.ts";
import { embed, cosine } from "../z3-n2/vector-store.ts";

export interface SourceDoc {
  id: string;
  title: string;
  content: string;
}

export interface KbCitation {
  chunkId: string;
  docId: string;
  title: string;
  startIndex: number;
  endIndex: number;
  text: string;
  score: number;
}

export interface KbAnswer {
  answer: string;
  citations: KbCitation[];
  grounded: boolean;
}

export interface KnowledgeBase {
  ask: (q: string, o?: { baseUrl?: string; model?: string }) => Promise<KbAnswer>;
  stats: () => { docs: number; chunks: number };
  retrieve: (q: string, k?: number) => KbCitation[];
}

export function createKnowledgeBase(_docs: SourceDoc[]): KnowledgeBase {
  // TODO 1: 每篇文档用 chunkText 切块，把 chunk 连同 docId/title/偏移量存进数组
  // TODO 2: retrieve：对每个 chunk 算
  //         vector = cosine(embed(q), embed(title+text))
  //         keyword = 问题里长度>=2的词在 chunk 里命中的比例
  //         score = vector*0.7 + keyword*0.3
  //         过滤条件：vector >= 0.12 **或** keyword >= 0.2
  //         （只判 score>0 会让"什么都能命中"——哈希向量对任何中文都有个底分）
  // TODO 3: ask：无命中 → grounded:false；有命中且没 baseUrl → 抽取式返回 top1；
  //         有 baseUrl → 调模型并要求带 [n] 引用，超出范围的编号过滤掉
  throw new Error("还没实现 createKnowledgeBase");
}
