/**
 * z5-n1 · 可观测性：一次调用的完整轨迹
 *
 * 线上排查 Agent 问题，靠的不是日志行数，而是"一次请求的完整轨迹"：
 * 输入 → 每次工具调用（参数、结果、耗时）→ 输出 → 总成本。
 * 没有这个，你只能看到"用户说答得不对"，然后什么都查不出来。
 *
 * 交付物：Tracer —— start / span / end，最终能导出一棵可读的树。
 */

export interface Span {
  id: string;
  name: string;
  kind: "llm" | "tool" | "retrieval" | "step";
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  input?: unknown;
  output?: unknown;
  error?: string;
  attributes: Record<string, string | number | boolean>;
  children: Span[];
}

export class Tracer {
  private readonly root: Span;
  private cursor: Span;
  private seq = 0;

  constructor(name: string, attributes: Record<string, string | number | boolean> = {}) {
    this.root = {
      id: "s0",
      name,
      kind: "step",
      startedAt: Date.now(),
      attributes,
      children: [],
    };
    this.cursor = this.root;
  }

  /** 开一个子 span 并进入它。记得配对调用 end()。 */
  start(name: string, kind: Span["kind"], input?: unknown): Span {
    const span: Span = {
      id: `s${++this.seq}`,
      name,
      kind,
      startedAt: Date.now(),
      input,
      attributes: {},
      children: [],
    };
    this.cursor.children.push(span);
    this.cursor = span;
    return span;
  }

  /** 结束当前 span，回到父级。 */
  end(output?: unknown, error?: string): Span {
    const now = Date.now();
    this.cursor.endedAt = now;
    this.cursor.durationMs = now - this.cursor.startedAt;
    if (output !== undefined) this.cursor.output = output;
    if (error) this.cursor.error = error;
    const done = this.cursor;
    // 回到父级：找包含它的那层
    const parent = this.findParent(this.root, done);
    this.cursor = parent ?? this.root;
    return done;
  }

  /** 便捷包一层，自动 end。 */
  async wrap<T>(name: string, kind: Span["kind"], fn: () => Promise<T>, input?: unknown): Promise<T> {
    this.start(name, kind, input);
    try {
      const out = await fn();
      this.end(out);
      return out;
    } catch (err) {
      this.end(undefined, err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  private findParent(from: Span, target: Span): Span | null {
    for (const c of from.children) {
      if (c === target) return from;
      const found = this.findParent(c, target);
      if (found) return found;
    }
    return null;
  }

  snapshot(): Span {
    const clone = JSON.parse(JSON.stringify(this.root)) as Span;
    if (clone.endedAt === undefined) {
      clone.endedAt = Date.now();
      clone.durationMs = clone.endedAt - clone.startedAt;
    }
    return clone;
  }

  /** 展平成"一行一个事件"，方便 grep 和打点。 */
  flatten(): { id: string; name: string; kind: string; durationMs: number; error?: string; depth: number }[] {
    const out: { id: string; name: string; kind: string; durationMs: number; error?: string; depth: number }[] = [];
    const walk = (s: Span, depth: number) => {
      out.push({
        id: s.id,
        name: s.name,
        kind: s.kind,
        durationMs: s.durationMs ?? Date.now() - s.startedAt,
        ...(s.error ? { error: s.error } : {}),
        depth,
      });
      for (const c of s.children) walk(c, depth + 1);
    };
    walk(this.root, 0);
    return out;
  }

  /** 整棵树里所有 span 的耗时之和（用于快速判断"时间花在哪"）。 */
  totalDuration(): number {
    const walk = (s: Span): number => (s.children.length === 0 ? (s.durationMs ?? 0) : s.children.reduce((a, c) => a + walk(c), 0));
    return walk(this.root);
  }
}

/** 从 span 树里抽取成本相关信息。真实项目里 token 数是模型返回的 usage。 */
export function estimateCost(span: Span, pricePer1k = 0.002): { tokens: number; cost: number } {
  let tokens = 0;
  const walk = (s: Span) => {
    if (s.kind === "llm") {
      const usage = (s.output as { usage?: { total_tokens?: number } } | undefined)?.usage;
      tokens += usage?.total_tokens ?? Math.ceil(JSON.stringify(s.input ?? "").length / 4);
    }
    for (const c of s.children) walk(c);
  };
  walk(span);
  return { tokens, cost: (tokens / 1000) * pricePer1k };
}
