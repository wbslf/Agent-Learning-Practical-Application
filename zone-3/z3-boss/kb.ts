/**
 * z3-boss · BOSS：可溯源的文档问答系统
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 把整个 Zone 3 拼成一个能用的东西：喂它几篇文档，它能回答关于这些文档的问题，
 * 并且每条结论都能指回原文的哪个字。
 *
 * 这一关新增的东西只有一个，但很关键：**混合检索**。
 *
 * 纯向量检索有个致命缺陷：它抓不住「精确术语」。
 * 用户问「ERR_CONN_REFUSED 是什么」，向量是哈希出来的，它看不出这串字母的语义，
 * 反而可能召回一段"常见错误码汇总"（意思相近但不解决他的问题）。
 *
 * 所以在向量之外，再算一个「关键词命中率」，两者加权：
 *     最终分 = 向量相似度 × 0.7 + 关键词命中率 × 0.3
 *
 * 这个 7:3 不是玄学，它表达一个判断：**语义更重要，但精确词不能被淹没。**
 * 真实产品里这个权重是要按你的数据调的，这里给一个合理的起点。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   混合检索 / hybrid  向量 + 关键词，两个信号一起用。（GLOSSARY 第 6 类 · 混合检索）
 *   关键词命中率        查询里的词，有多大比例出现在这一块里。0 到 1 之间的数。
 *
 *   stats()           返回「一共几篇文档、切成几块」。为什么需要：
 *                     上线后最常见的 bug 是"索引里其实是空的"，没有这个函数你查不出来。
 *
 *   抽取式 / extractive（z3-n3 见过）不调模型，直接从原文摘一句。
 *
 *   范围外问题          资料里完全没有的问题。必须拒绝回答。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z3-boss`）
 *   1. stats() 的文档数/块数正确
 *   2. 每条引用的 [startIndex, endIndex] 能精确切回原文
 *   3. 精确术语（如 text/event-stream）能被召回 —— 需要关键词融合
 *   4. ask() 返回带引用的答案（不传 baseUrl 时走抽取式）
 *   5. 范围外问题不硬答
 *
 * 【注意】第 2 条是整条 Zone 3 的收尾：切块时记的偏移量，到这里才有用。
 *         如果 z3-n1 的偏移量算错了，这条验收会立刻抓出来。
 *
 * 【做完这一关你应该能回答】
 *   · 把 0.7/0.3 改成 0.2/0.8 会发生什么？（精确术语召回变好，但同义改写的问题就搜不到了）
 *   · 为什么 stats() 值得单独做一个方法？（排查"为什么搜不到"时的第一件事）
 * ══════════════════════════════════════════════════════════════════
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
