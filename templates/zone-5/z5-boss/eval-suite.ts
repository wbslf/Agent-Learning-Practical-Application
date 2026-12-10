/**
 * z5-boss · BOSS：带评测集与回归门禁的 Agent
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * Agent 有个讨厌的特性：**你改一处 prompt，别的地方就悄悄变差了。**
 *
 * 改 prompt 让它"回答更详细" → 结果它开始答非所问。
 * 换了个更新的模型 → 大部分场景更好，但某个特定问题开始错了。
 *
 * 这些变化没有任何报错，只有用户投诉。所以你需要一套"测试"：
 * 一组固定的问题 + 每个问题的判定标准，每次改动后全跑一遍。
 * 这就是**评测集**（eval suite）。
 *
 * 「门禁」（gate）是它的第二半：评测没全过，就不许上线。
 * 它和单元测试的区别在于判定标准：单元测试比的是精确值，
 * 而模型的输出是自由文本，所以要用"包含某关键词""工具调对了"这类松散判定。
 *
 * ⚠️ 这一关最关键的一条：**空评测集必须拒绝创建。**
 * 空集算通过率是 100%（0 个里 0 个失败），门禁会永远放行 ——
 * 你以为自己有一道防线，实际上那扇门一直开着。这是最危险的"假安全感"。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   评测集 / eval suite 一组测试用例。每条含输入、判定逻辑、以及"为什么有这条"。
 *
 *   case               一条用例。字段：id、input（问什么）、assert（怎样算对）、
 *                      why（为什么加这条）、tags（分类，方便只跑某个子集）。
 *
 *   判定 / assert       接收输出，返回 true/false。注意它可以返回 Promise（要 await）。
 *                     第 5 条验收要求：assert 自己抛异常时算这条失败，不能炸掉整轮。
 *
 *   passRate           通过率 = 通过数 / 总数。
 *
 *   gate / 门禁         放行还是拦下。放行条件是"跑过 + 全通过"。
 *                     ⚠️ 注意是两条：没跑过评测也要拦。这比"通过率=100%"更严格 ——
 *                     「没有数据」不等于「没问题」。
 *
 *   回归 / regression   本来好的东西变坏了。评测集的主要用途就是防回归。
 *
 *   meta / 元信息        判定函数拿到的附加信息：这次调用产生了哪些 span、
 *                     调了哪些工具。为什么要给它：有些正确性没法只看文字判断。
 *                     比如"有没有查数据库" —— 答案可能恰好猜对，但没走检索就是错的。
 *
 *   平均延迟            所有用例的平均耗时。为什么要在评测里一起测：
 *                     因为"更准但慢一倍"通常是个坏交易，你得能看到这个数。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z5-boss`）
 *   1. 空评测集必须拒绝创建（空集通过率恒为 100%，等于没门禁）
 *   2. 全通过 → passRate=1，gate 放行
 *   3. 有失败 → gate 拦下并列出具体 case
 *   4. 没跑过评测 → gate 也必须拦
 *   5. 断言抛异常记为失败，不影响其他 case
 *   6. 统计平均延迟，并把 toolCalls 透传给断言
 *
 * 【做完这一关你应该能回答】
 *   · 为什么"没跑过评测"也要拦？（CI 配错了、测试被跳过，都会走到这个状态）
 *   · 为什么第 6 条要把 toolCalls 给断言函数？（"猜对了"和"查出来"是两回事）
 * ══════════════════════════════════════════════════════════════════
 */
import { Tracer, type Span } from "../z5-n1/tracer.ts";

export interface EvalCase {
  id: string;
  input: string;
  assert: (output: string, meta: { spans: Span[]; toolCalls: string[] }) => boolean | Promise<boolean>;
  why: string;
  tags?: string[];
}

export interface CaseResult {
  id: string;
  passed: boolean;
  output: string;
  reason?: string;
  durationMs: number;
  toolCalls: string[];
}

export interface EvalReport {
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  avgLatencyMs: number;
  results: CaseResult[];
  failures: CaseResult[];
  ranAt: string;
}

export type AgentLike = (input: string, tracer: Tracer) => Promise<{ output: string; toolCalls?: string[] }>;

export interface EvalSuite {
  run: (agent: AgentLike) => Promise<EvalReport>;
  summary: () => EvalReport | null;
  gate: (threshold?: number) => { ok: boolean; report: EvalReport | null; blockers: string[] };
}

export function createEvalSuite(_cases: EvalCase[]): EvalSuite {
  // TODO 1: cases 为空就 throw
  //
  // TODO 2: run(agent)：逐条跑，单条 try/catch（断言抛错算失败，不中断整批），
  //         算出 passRate / avgLatencyMs / failures，存到 last
  //
  // TODO 3: gate(threshold=0.9)：last 为 null → { ok:false, blockers:["还没有跑过评测…"] }；
  //         否则 ok = passRate>=threshold && failed===0，blockers 列出每条失败的 id 和原因
  throw new Error("还没实现 createEvalSuite");
}
