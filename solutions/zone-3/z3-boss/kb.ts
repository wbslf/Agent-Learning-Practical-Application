/**
 * z3-boss · BOSS 战：可溯源的文档问答系统
 *
 * 把切块 → 向量化 → 检索 → 带引用回答串成一条链，并解决两个真实问题：
 *   1. 召回质量：纯向量检索经常漏掉关键词精确匹配，要加一层关键词融合
 *   2. 红线：任何回答都必须能点回原文位置（chunk 的 startIndex/endIndex）
 *
 * 契约（`npm run check z3-boss`）：
 *   建索引：createKnowledgeBase(docs) → { ask(question), stats() }
 *   回答里每个 citation 必须带 docId 和 [startIndex, endIndex]，能切片回原文
 */
import { chunkText } from "../z3-n1/chunker.ts";
import { VectorStore, embed, cosine } from "../z3-n2/vector-store.ts";

export interface SourceDoc {
  id: string;
  title: string;
  content: string;
}

export interface KbChunk {
  chunkId: string;
  docId: string;
  title: string;
  text: string;
  startIndex: number;
  endIndex: number;
}

export interface KbCitation {
  chunkId: string;
  docId: string;
  title: string;
  /** 在原文里的起止位置，用于高亮/跳转 */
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
  ask: (question: string, opts?: { baseUrl?: string; model?: string }) => Promise<KbAnswer>;
  stats: () => { docs: number; chunks: number };
  /** 手动检索，方便你在 UI 上做"为什么是这几条"的调试 */
  retrieve: (question: string, topK?: number) => KbCitation[];
}

/** 关键词召回：向量检索对"精确术语"（如 `ERR_STREAM_WRITE_AFTER_END`）不敏感。 */
function keywordScore(question: string, text: string): number {
  const q = question.toLowerCase();
  const t = text.toLowerCase();
  // 抽出问题里长度 >= 2 的片段做匹配
  const terms = new Set<string>();
  for (const w of q.split(/[^\p{L}\p{N}_]+/u)) {
    if (w.length >= 2) terms.add(w);
  }
  if (terms.size === 0) return 0;

  let hit = 0;
  for (const term of terms) {
    if (t.includes(term)) hit++;
  }
  return hit / terms.size;
}

export function createKnowledgeBase(docs: SourceDoc[]): KnowledgeBase {
  const chunks: KbChunk[] = [];
  const store = new VectorStore(256);

  for (const doc of docs) {
    const pieces = chunkText(doc.content, { maxChars: 240, overlap: 40 });
    for (const p of pieces) {
      const chunkId = `${doc.id}#${p.id}`;
      chunks.push({
        chunkId,
        docId: doc.id,
        title: doc.title,
        text: p.text,
        startIndex: p.startIndex,
        endIndex: p.endIndex,
      });
      store.add(chunkId, `${doc.title}\n${p.text}`, { docId: doc.id });
    }
  }

  const retrieve = (question: string, topK = 4): KbCitation[] => {
    const lexical = keywordScore;

    // 混合评分：向量 0.7 + 关键词 0.3。纯向量会漏掉精确术语，
    // 纯关键词又不懂同义表达 —— 融合是性价比最高的做法。
    const scored = chunks.map((c) => {
      const v = cosine(embed(question, 256), embed(`${c.title}\n${c.text}`, 256));
      const k = lexical(question, `${c.title}\n${c.text}`);
      return { chunk: c, score: v * 0.7 + k * 0.3, vectorScore: v, keywordScore: k };
    });

    // 相关性的地板：哈希向量对任何中文文本都会给出一个不为零的底分，
    // 所以只靠 score > 0 判断会"什么都能命中"。要求至少满足一项：
    //   向量相似度够高 或 关键词确实命中。
    const MIN_VECTOR = 0.12;
    const MIN_KEYWORD = 0.2;

    return scored
      .filter((s) => s.vectorScore >= MIN_VECTOR || s.keywordScore >= MIN_KEYWORD)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((s) => ({
        chunkId: s.chunk.chunkId,
        docId: s.chunk.docId,
        title: s.chunk.title,
        startIndex: s.chunk.startIndex,
        endIndex: s.chunk.endIndex,
        text: s.chunk.text,
        score: s.score,
      }));
  };

  const ask = async (question: string, opts: { baseUrl?: string; model?: string } = {}): Promise<KbAnswer> => {
    const hits = retrieve(question);

    if (hits.length === 0) {
      return {
        answer: "知识库里没有相关内容。请确认这个问题是否在收录的文档范围内。",
        citations: [],
        grounded: false,
      };
    }

    const context = hits.map((h, i) => `[${i + 1}] ${h.title}（${h.docId}）\n${h.text}`).join("\n\n");

    // 没有 baseUrl 时走"抽取式回答"：直接把最相关的原句给你，并标注来源。
    // 这不是偷懒 —— 生产里很多系统就是先做抽取，再让模型润色。
    if (!opts.baseUrl) {
      const top = hits[0] as KbCitation;
      return {
        answer: `依据《${top.title}》中的这一段（相似度 ${top.score.toFixed(2)}）：\n${top.text}`,
        citations: hits,
        grounded: true,
      };
    }

    const res = await fetch(`${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: opts.model ?? "mock-gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "只依据给定资料回答，用 [1][2] 标注依据编号。资料不足就说资料不足。",
          },
          { role: "user", content: `资料：\n${context}\n\n问题：${question}` },
        ],
        stream: false,
      }),
    });

    if (!res.ok) throw new Error(`回答失败：HTTP ${res.status}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = body.choices?.[0]?.message?.content ?? "";

    const used = new Set(
      [...raw.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= hits.length),
    );

    return {
      answer: raw,
      citations: used.size > 0 ? hits.filter((_, i) => used.has(i + 1)) : hits,
      grounded: true,
    };
  };

  return {
    ask,
    retrieve,
    stats: () => ({ docs: docs.length, chunks: chunks.length }),
  };
}
