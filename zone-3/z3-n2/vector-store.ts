/**
 * z3-n2 · 向量化与余弦相似度检索
 *
 * 验收点（`npm run check z3-n2`）：
 *   1. embed 输出固定维度且**已 L2 归一化**（模长≈1）
 *   2. 相同文本 cosine=1，无关文本明显更低
 *   3. VectorStore 检索命中正确条目
 *   4. 结果按分数降序
 *   5. 空查询/空库不崩
 *
 * 为什么必须归一化：不归一化的话，长文本因为模长大而天然得高分，
 * 召回会系统性地偏向长块 —— 这是个很难靠看结果发现的偏差。
 */
export function embed(_text: string, _dim = 256): number[] {
  // TODO 1: 中文按 2-gram、英文按词切 token，
  //         每个 token 哈希到 [0, dim) 并带符号（signed hashing）累加，
  //         最后返回 L2 归一化后的向量
  throw new Error("还没实现 embed");
}

export function cosine(_a: number[], _b: number[]): number {
  // TODO 2: 维度不一致抛错；归一化之后就是点积
  throw new Error("还没实现 cosine");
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
  // TODO 3: 构造时记住 dim，add 时算好 vector 存起来，
  //         search 时算 query 向量、逐个 cosine、按分数降序取 topK
  constructor(_dim = 256) {}

  add(_id: string, _text: string, _meta?: Record<string, unknown>): void {
    throw new Error("还没实现 add");
  }

  size(): number {
    throw new Error("还没实现 size");
  }

  search(_query: string, _topK = 3): SearchHit[] {
    throw new Error("还没实现 search");
  }
}
