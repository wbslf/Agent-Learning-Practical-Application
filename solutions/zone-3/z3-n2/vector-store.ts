/**
 * z3-n2 · 向量化 + 余弦相似度检索（不引外部服务）
 *
 * 真实项目会用 embedding API，但"检索到底怎么排序"这件事，用一个可复现的
 * 本地向量化就能讲清。这里用**字符 n-gram 哈希向量**（类似 fastText 的简化版）：
 * 它不聪明，但确定性、可调试、零依赖，正好适合学原理。
 *
 * 交付物：
 *   embed(text, dim) → number[]（已归一化，长度固定）
 *   cosine(a, b) → number（-1..1）
 *   VectorStore：add / search / size
 */

export function embed(text: string, dim = 256): number[] {
  const vec = new Array<number>(dim).fill(0);
  const norm = text.toLowerCase().replace(/\s+/g, " ").trim();
  if (norm.length === 0) return vec;

  // 中文按 2-gram 切（单个汉字信息太少），英文按词
  const tokens: string[] = [];
  for (const word of norm.split(/[^\p{L}\p{N}]+/u)) {
    if (!word) continue;
    if (/[\u4e00-\u9fa5]/.test(word)) {
      for (let i = 0; i < word.length - 1; i++) tokens.push(word.slice(i, i + 2));
    } else {
      tokens.push(word);
    }
  }
  if (tokens.length === 0) return vec;

  for (const t of tokens) {
    const h = hash(t);
    // 带符号哈希（signed hashing）：减少碰撞造成的系统性偏移
    const idx = Math.abs(h) % dim;
    const sign = h % 2 === 0 ? 1 : -1;
    (vec[idx] as number) += sign;
  }

  return l2normalize(vec);
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

function l2normalize(vec: number[]): number[] {
  let sum = 0;
  for (const v of vec) sum += v * v;
  const len = Math.sqrt(sum);
  if (len === 0) return vec;
  return vec.map((v) => v / len);
}

/** 归一化之后，点积就是余弦相似度。 */
export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new Error(`维度不一致：${a.length} vs ${b.length}`);
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += (a[i] as number) * (b[i] as number);
  return dot;
}

export interface StoredDoc {
  id: string;
  text: string;
  vector: number[];
  meta?: Record<string, unknown>;
}

export interface SearchHit {
  id: string;
  text: string;
  score: number;
  meta?: Record<string, unknown>;
}

export class VectorStore {
  private readonly dim: number;
  private readonly docs: StoredDoc[] = [];

  constructor(dim = 256) {
    this.dim = dim;
  }

  add(id: string, text: string, meta?: Record<string, unknown>): void {
    this.docs.push({ id, text, vector: embed(text, this.dim), meta });
  }

  size(): number {
    return this.docs.length;
  }

  search(query: string, topK = 3): SearchHit[] {
    if (this.docs.length === 0) return [];
    const qv = embed(query, this.dim);

    return this.docs
      .map((d) => ({
        id: d.id,
        text: d.text,
        score: cosine(qv, d.vector),
        meta: d.meta,
      }))
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}
