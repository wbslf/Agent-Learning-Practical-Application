/**
 * z3-n3 · 带引用的问答（没有依据就明说不知道）
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 前面两关做好了「切块」和「找最像的块」。这一关把它们拼成一个问答：
 * 用户提问 → 找出最相关的几块 → 塞进提示词 → 让模型根据这几块回答 → 附上引用编号。
 *
 * 但这一关真正要练的只有一件事：**没有依据的时候要说不知道。**
 *
 * 为什么这件事值得单独一关：模型被问到一个它不知道的事，它不会说"不知道"，
 * 它会**编一个听起来很像的答案**。这叫幻觉（hallucination）。
 * 而一个编造的、带引用格式的答案，比一个空白页面危险得多 ——
 * 用户会信，然后拿它去做决定。
 *
 * 所以铁的纪律是：**检索没命中，就不要调模型。**
 * 不是"调了模型让它小心一点"，是根本不调。因为一旦你给了它机会，它就一定会编。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   grounded / 有依据   这个答案是不是从资料里来的。true 表示有出处，false 表示"资料里没有"。
 *                     这是返回结果里最重要的一个字段 —— 前端可以根据它显示不同的样式
 *                     （有依据就正常显示，没依据就标灰并提示"建议人工确认"）。
 *
 *   citation / 引用     答案对应的原文片段 + 编号。让用户能核对：
 *                     "这句是资料第 3 段说的" → 点开能看到原文。
 *
 *   阈值 / threshold    一个分数线。超过它才算"相关"，否则算"没找到"。
 *                     调高 → 更保守，经常说不知道；调低 → 什么都能答上，但经常答歪。
 *                     这个值没有标准答案，要按你的资料密度去调。
 *
 *   抽取式 / extractive
 *                     不调模型，直接从命中的原文里摘一句当答案。
 *                     优点：绝不会编。缺点：不够自然、不会总结。
 *                     本关的兜底路径就是它。
 *
 *   越界编号 / 超范围引用
 *                     模型有时会引用 [99]，但你只给了它 3 段资料。
 *                     必须过滤掉 —— 这不是小问题：说明模型在编引用源。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z3-n3`）
 *   1. 有相关资料 → 答案 + 引用，且引用指向正确那条
 *   2. 检索不到 → grounded:false，citations 为空，答案明确说"资料不足"
 *      （验收会故意给一个连不上的 baseUrl：如果你检索不到还去调模型，就会超时失败）
 *   3. 模型引用 [99] 这种超范围编号要被过滤
 *
 * 【最重要的一条】检索无命中时**不要调模型**。它一定会编。
 *
 * 【做完这一关你应该能回答】
 *   · 为什么验收要用"连不上的 baseUrl"来测无命中场景？
 *     （这是一个巧妙的设计：它把"不要调模型"这条规则变成了可自动检测的信号。
 *       只要你调了，就会超时失败 —— 不需要读你的代码）
 * ══════════════════════════════════════════════════════════════════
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
