/**
 * z5-boss · BOSS 战：带评测集与回归门禁的 Agent
 *
 * 这才是"能上线"的分界线：你改了一个 prompt，怎么知道没变坏？
 * 靠感觉不行，靠几条手工试也不行 —— 要有一个小评测集，用断言跑，
 * 挂一条就不许发。
 *
 * 契约（`npm run check z5-boss`）：
 *   createEvalSuite(cases) → {
 *     run(agent) → 报告（每条 case 的通过/失败 + 原因）
 *     summary()  → 通过率、平均延迟、失败清单（要能作为 CI 门禁）
 *   }
 * 门禁语义：passRate 低于阈值时 gate() 返回 false，且必须列出失败的 case。
 */
import { Tracer, type Span } from "../z5-n1/tracer.ts";

export interface EvalCase {
  id: string;
  /** 给 Agent 的输入 */
  input: string;
  /** 判定标准：拿到输出后返回 true=通过 */
  assert: (output: string, meta: { spans: Span[]; toolCalls: string[] }) => boolean | Promise<boolean>;
  /** 这条 case 失败时给人看的说明 */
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
  /** 每次评测都存一份，用来看"这次改动是不是让通过率掉了" */
  ranAt: string;
}

export type AgentLike = (input: string, tracer: Tracer) => Promise<{ output: string; toolCalls?: string[] }>;

export interface EvalSuite {
  run: (agent: AgentLike) => Promise<EvalReport>;
  summary: () => EvalReport | null;
  gate: (threshold?: number) => { ok: boolean; report: EvalReport | null; blockers: string[] };
}

export function createEvalSuite(cases: EvalCase[]): EvalSuite {
  if (cases.length === 0) throw new Error("评测集不能为空 —— 空集的通过率永远是 100%，等于没有门禁");
  let last: EvalReport | null = null;

  const run = async (agent: AgentLike): Promise<EvalReport> => {
    const results: CaseResult[] = [];

    for (const c of cases) {
      const tracer = new Tracer(`eval:${c.id}`);
      const started = Date.now();
      let output = "";
      let passed = false;
      let reason: string | undefined;
      let toolCalls: string[] = [];

      try {
        const res = await agent(c.input, tracer);
        output = res.output ?? "";
        toolCalls = res.toolCalls ?? [];
        tracer.end(output);
        const verdict = await c.assert(output, { spans: tracer.flatten().map((f) => f as unknown as Span), toolCalls });
        passed = verdict === true;
        if (!passed) reason = c.why;
      } catch (err) {
        reason = `抛出异常：${err instanceof Error ? err.message : String(err)}`;
        passed = false;
        try {
          tracer.end(undefined, reason);
        } catch {
          /* ignore */
        }
      }

      results.push({
        id: c.id,
        passed,
        output,
        ...(reason ? { reason } : {}),
        durationMs: Date.now() - started,
        toolCalls,
      });
    }

    const passedCount = results.filter((r) => r.passed).length;
    const report: EvalReport = {
      total: results.length,
      passed: passedCount,
      failed: results.length - passedCount,
      passRate: results.length === 0 ? 0 : passedCount / results.length,
      avgLatencyMs: results.length === 0 ? 0 : results.reduce((s, r) => s + r.durationMs, 0) / results.length,
      results,
      failures: results.filter((r) => !r.passed),
      ranAt: new Date().toISOString(),
    };
    last = report;
    return report;
  };

  const gate = (threshold = 0.9) => {
    if (!last) {
      return { ok: false, report: null, blockers: ["还没有跑过评测 —— 未评测的改动不许上线"] };
    }
    const blockers = last.failures.map((f) => `${f.id}：${f.reason ?? "未通过"}`);
    return {
      ok: last.passRate >= threshold && last.failed === 0,
      report: last,
      blockers,
    };
  };

  return { run, summary: () => last, gate };
}
