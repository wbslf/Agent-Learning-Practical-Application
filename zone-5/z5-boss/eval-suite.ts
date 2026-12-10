/**
 * z5-boss · BOSS：带评测集与回归门禁的 Agent
 *
 * 验收点（`npm run check z5-boss`）：
 *   1. 空评测集必须拒绝创建（空集通过率恒为 100%，等于没门禁）
 *   2. 全通过 → passRate=1，gate 放行
 *   3. 有失败 → gate 拦下并列出具体 case
 *   4. 没跑过评测 → gate 也必须拦
 *   5. 断言抛异常记为失败，不影响其他 case
 *   6. 统计平均延迟，并把 toolCalls 透传给断言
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
