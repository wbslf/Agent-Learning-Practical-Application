/**
 * z5-n1 · 可观测性：一次调用的完整轨迹
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * Agent 出问题时，你看到的现象是「它答错了」。为什么答错？不知道。
 * 可能是检索没找到、可能是工具调错了、可能是模型自己瞎编。
 *
 * 没有轨迹，你只能靠猜。有轨迹，你能看到：
 *
 *   step-1 (12ms)
 *     └ llm (340ms)   input: "查一下用户数"
 *         └ tool (8ms) "run_sql" → 5 行
 *     └ llm (210ms)   输出: "有 5 个用户"
 *
 * 一眼就看出来：检索没走、SQL 是对的、第二次模型调用花了 210ms ——
 * 瓶颈和逻辑都对上了。
 *
 * 这个东西叫「链路追踪」（tracing）。它的数据单位叫 span：
 * 一次有开始有结束的操作。span 之间有父子关系，所以能拼成一棵树。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   span              一段"有始有终"的操作记录：名字、类型、开始时间、结束时间、
 *                     输入、输出、有没有报错、附加属性。
 *
 *   父子关系 / 树       一个 span 下面可以挂子 span。拼起来就是调用树。
 *                     为什么重要：只有树才能看出"这 340ms 里有 8ms 花在工具上，
 *                     232ms 是在等模型" —— 平铺的日志看不出来。
 *
 *   嵌套 / nesting      子 span 在父 span 期间开始和结束。本关第 1 条就是要考这个。
 *
 *   ⚠️ end() 的坑       本关最容易错的地方：span 结束时，你要把"当前 span"
 *                     切回**它的父级**。忘了切回，后面所有 span 都会挂到同一条链下，
 *                     树变成一条直线 —— 数据都在，但结构是假的，比没有更误导人。
 *
 *   kind               span 的类型：llm（调模型）/ tool（调工具）/
 *                     retrieval（检索）/ step（编排步骤）。
 *                     分类是为了能按类型统计（比如"平均每个请求花多少 token"）。
 *
 *   wrap / 包装函数     一个函数，接收「你要做的事」，帮你把它包上开始/结束记录：
 *                     `wrap("llm", () => callModel())`。
 *                     好处：业务代码里不用手写 start/end，也就不会漏。
 *                     这是"横切关注点"的标准解法（日志、计时、重试都这么做）。
 *
 *   ⚠️ finally 的必要性  第 3 条验收要求：即使里面抛错，也要 end 并标记 error，
 *                     而且**还要把异常继续抛出去**。
 *                     吞掉异常是最糟的处理 —— 调用方以为成功了。
 *
 *   flatten            把树压成一维列表，带 depth（层级）。
 *                     为什么要压平：日志系统和表格界面都只能显示一维。
 *                     depth 就是"前面缩进几格"。
 *
 *   durationMs         耗时，毫秒。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z5-n1`）
 *   1. 嵌套 span 正确成树（tool 挂在 llm 下面）
 *   2. durationMs 被记录且为正
 *   3. wrap 在异常时也 end 并标记 error，同时把异常继续抛出去
 *   4. flatten 带 depth，能看出层级
 *
 * 【最常写错的地方】end() 忘了回到父级，导致后面所有 span 都挂到同一条链下，树就假了。
 *
 * 【做完这一关你应该能回答】
 *   · 为什么 span 要有 kind，不能只记名字？（能按类型聚合算成本和耗时）
 *   · wrap 里为什么用 try/finally 而不是 try/catch？（要记录，但不能吞掉错误）
 * ══════════════════════════════════════════════════════════════════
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
