/**
 * z5-n1 · 可观测性：一次调用的完整轨迹
 *
 * 验收点（`npm run check z5-n1`）：
 *   1. 嵌套 span 正确成树（tool 挂在 llm 下面）
 *   2. durationMs 被记录且为正
 *   3. wrap 在异常时也 end 并标记 error，同时把异常继续抛出去
 *   4. flatten 带 depth，能看出层级
 *
 * 最常写错的地方：end() 忘了回到父级，导致后面所有 span 都挂到同一条链下，树就假了。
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
  // TODO 1: 构造根 span（kind:"step"），维护一个 cursor 指向"当前所在层级"
  //
  // TODO 2: start(name, kind, input)：新 span push 进 cursor.children，cursor 下移
  //
  // TODO 3: end(output?, error?)：给 cursor 填 endedAt/durationMs/output/error，
  //         然后 cursor 回到它的父级（需要遍历找 parent）
  //
  // TODO 4: wrap(name, kind, fn)：start → try fn/end(out) → catch end(undefined, msg) 并 rethrow
  //
  // TODO 5: flatten()：深度优先，返回 [{ id, name, kind, durationMs, depth }]
  constructor(_name: string, _attributes?: Record<string, string | number | boolean>) {}

  start(_name: string, _kind: Span["kind"], _input?: unknown): Span {
    throw new Error("还没实现 start");
  }

  end(_output?: unknown, _error?: string): Span {
    throw new Error("还没实现 end");
  }

  wrap<T>(_name: string, _kind: Span["kind"], _fn: () => Promise<T>, _input?: unknown): Promise<T> {
    throw new Error("还没实现 wrap");
  }

  snapshot(): Span {
    throw new Error("还没实现 snapshot");
  }

  flatten(): { id: string; name: string; kind: string; durationMs: number; error?: string; depth: number }[] {
    throw new Error("还没实现 flatten");
  }

  totalDuration(): number {
    throw new Error("还没实现 totalDuration");
  }
}

export function estimateCost(_span: Span, _pricePer1k = 0.002): { tokens: number; cost: number } {
  // 给你写好了参考，可留可改
  let tokens = 0;
  const walk = (s: Span) => {
    if (s.kind === "llm") {
      const usage = (s.output as { usage?: { total_tokens?: number } } | undefined)?.usage;
      tokens += usage?.total_tokens ?? Math.ceil(JSON.stringify(s.input ?? "").length / 4);
    }
    for (const c of s.children) walk(c);
  };
  walk(_span);
  return { tokens, cost: (tokens / 1000) * _pricePer1k };
}
