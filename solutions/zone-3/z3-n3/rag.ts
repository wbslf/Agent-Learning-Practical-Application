/**
 * z3-n3 · 带引用的问答（RAG 的"可溯源"部分）
 *
 * 检索增强最容易糊弄人的地方是：模型答得很顺，但你没证据它是从检索到的
 * 资料里答的，还是自己编的。这一关要求回答必须带引用编号，
 * 而且**引用编号必须真的指向用到的资料**。没有依据时必须说"资料里没有"。
 *
 * 交付物：answerWithCitations(question, store, opts) → { answer, citations, grounded }
 */
import type { VectorStore, SearchHit } from "./vector-store.ts";

export interface Citation {
  index: number;
  id: string;
  text: string;
  score: number;
}

export interface GroundedAnswer {
  answer: string;
  citations: Citation[];
  /** 是否真的基于检索结果作答（检索无命中时为 false） */
  grounded: boolean;
}

export interface AnswerOptions {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  topK?: number;
  /** 低于这个相似度的命中直接丢掉，宁可不答也不要瞎编 */
  minScore?: number;
}

export async function answerWithCitations(
  question: string,
  store: VectorStore,
  opts: AnswerOptions,
): Promise<GroundedAnswer> {
  const { baseUrl, apiKey, model = "mock-gpt-4o-mini", topK = 3, minScore = 0.05 } = opts;

  const hits = store.search(question, topK).filter((h) => h.score >= minScore);

  // 关键分支：没有足够相关的资料时，不要调模型去编
  if (hits.length === 0) {
    return {
      answer: "资料库里没有找到相关内容，我无法基于现有资料回答这个问题。",
      citations: [],
      grounded: false,
    };
  }

  const context = hits
    .map((h, i) => `[${i + 1}] (来源 id=${h.id}，相似度 ${h.score.toFixed(3)})\n${h.text}`)
    .join("\n\n");

  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;

  const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content:
            "只依据下面带编号的资料回答。回答里必须用 [1][2] 这样的编号标注依据。" +
            "资料里没有的，直接说资料不足，不要补充你自己的想法。",
        },
        { role: "user", content: `资料：\n${context}\n\n问题：${question}` },
      ],
      stream: false,
    }),
  });

  if (!res.ok) throw new Error(`回答失败：HTTP ${res.status}`);

  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const raw = body.choices?.[0]?.message?.content ?? "";

  const citations: Citation[] = hits.map((h: SearchHit, i: number) => ({
    index: i + 1,
    id: h.id,
    text: h.text,
    score: h.score,
  }));

  // 校验模型引用到的编号都在范围内 —— 引用 [99] 是典型幻觉
  const used = new Set(
    [...raw.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= hits.length),
  );

  return {
    answer: raw,
    citations: citations.filter((c) => used.size === 0 || used.has(c.index)),
    grounded: true,
  };
}
