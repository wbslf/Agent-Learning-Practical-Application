/**
 * z4-boss · BOSS：带人工审批与失败隔离的长任务跑批
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 一个"批量执行"系统。听起来简单，但这三条要求每一条背后都是一次真实事故：
 *
 *   1. **失败隔离** —— 100 条里第 37 条报错，不能把整批停下。
 *      新手写法常是一个 for 循环 + 一个 try 包住整体，结果第一条失败就全废了。
 *
 *   2. **人工审批** —— 高风险操作（退款、删除、群发）不能自动执行，
 *      要停下来等人点确认。这时候任务处于"半完成"状态，
 *      所以必须配合 z4-n2 的检查点才能真的挂在那里等几天。
 *
 *   3. **幂等** —— 同一批跑两次，实际执行只发生一次。
 *      为什么这是硬要求：重试、重启、老板手抖点两次，都会导致"第二次运行"。
 *      没有幂等，第二次就是**重复扣款 / 重复发邮件**。这类事故在支付系统里是最高级别。
 *
 * 这三条加起来叫「生产级」。能跑通的代码和生产级代码的差距，主要就在这些地方。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   跑批 / batch       一次处理一批数据。和"单次请求"相对。
 *
 *   失败隔离 / failure isolation
 *                     一条失败不连累其他条。实现方式是**给每条单独的 try/catch**，
 *                     而不是给整个循环一个 try。
 *
 *   人工审批 / human-in-the-loop
 *                     流程中间停下来，等人确认。AI 系统里非常重要：
 *                     高风险动作交给人，低风险的全自动。
 *
 *   waiting_approval   状态名：等着被批准。注意它是一个**正常状态**，不是错误。
 *
 *   approve            「批准」的动作。批准之后才真的执行。
 *
 *   幂等 / idempotent  做一次和做十次结果一样。实现方式是"先查有没有做过"。
 *                     （z4-n2 的 done 列表就是这个思路）
 *
 *   风险分级 / risk    每条数据标 low 或 high。高危的走审批，低危的自动跑。
 *                     这是"分级授权"的工程落地 —— 不是所有事都值得让人管。
 *
 *   校验 / validate    执行前检查数据合不合法。不合法记为 failed（不是抛错）。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z4-boss`）
 *   1. 低风险条目正常完成
 *   2. 一条失败不影响其他条（失败隔离）
 *   3. 高风险条目进入 waiting_approval，approve 之后才真的执行
 *   4. 同一批跑两次，execute 只被调用一次（幂等）
 *   5. 校验不通过记为 failed
 *
 * 【注意第 4 条怎么考】验收会用一个计数器数 execute 被调用了几次。
 * 这是"行为可观测"的典型手法：不去读你的代码，只数副作用发生了多少次。
 * （和 z3-n3 用"连不上的 baseUrl"检测"有没有调模型"是同一个思路）
 *
 * 【做完这一关你应该能回答】
 *   · 为什么"幂等"要做在跑批这一层，而不是指望上游不会重试？（上游一定会重试）
 *   · 高风险条目在 waiting_approval 时，进程挂了怎么办？（靠检查点，重启后还能恢复等待状态）
 * ══════════════════════════════════════════════════════════════════
 */
import { Checkpointer, type Checkpoint } from "../z4-n2/resume.ts";

export interface BatchItem {
  id: string;
  risk: "low" | "high";
  payload: Record<string, unknown>;
}

export interface ItemOutcome {
  id: string;
  status: "done" | "waiting_approval" | "failed" | "skipped";
  result?: unknown;
  error?: string;
  approvedBy?: string;
  effected?: boolean;
}

export interface BatchReport {
  total: number;
  done: number;
  failed: number;
  waiting: number;
  items: ItemOutcome[];
  durationMs: number;
}

export interface BatchOptions {
  checkpointer: Checkpointer;
  execute: (item: BatchItem) => Promise<unknown>;
  validate?: (item: BatchItem, result: unknown) => boolean;
  needsApproval?: (item: BatchItem) => boolean;
  concurrency?: number;
}

export interface BatchRunner {
  run: (items: BatchItem[]) => Promise<BatchReport>;
  approve: (itemId: string, by: string) => Promise<ItemOutcome>;
  report: () => BatchReport;
}

export function createBatchRunner(_opts: BatchOptions): BatchRunner {
  // TODO 1: 用 Map 存 outcomes；用一个 Set 记"副作用已落地"的 id（幂等的依据）
  //
  // TODO 2: processOne(item, approvedBy?)：
  //   - 已在 effected 里 → 直接返回上次结果（effected:false）
  //   - 需要审批且没 approvedBy → { status:"waiting_approval" }
  //   - try execute → 记 effected；validate 不过 → failed
  //   - catch → { status:"failed", error } （一条炸不影响其他条）
  //
  // TODO 3: run(items)：从检查点读上次 done 的跳过；每批之后 checkpointer.save
  //
  // TODO 4: approve(id, by)：从 pendingItems 找回 payload（run 时把待审批的存下来），
  //         走 processOne(item, by)，落盘
  throw new Error("还没实现 createBatchRunner");
}
