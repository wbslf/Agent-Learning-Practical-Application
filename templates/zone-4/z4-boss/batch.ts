/**
 * z4-boss · BOSS：带人工审批与失败隔离的长任务跑批
 *
 * 验收点（`npm run check z4-boss`）：
 *   1. 低风险条目正常完成
 *   2. 一条失败不影响其他条（失败隔离）
 *   3. 高风险条目进入 waiting_approval，approve 之后才真的执行
 *   4. 同一批跑两次，execute 只被调用一次（幂等）
 *   5. 校验不通过记为 failed
 *
 * 三条硬要求背后都是钱和邮件：重复扣款、误发通知、一条炸掉拖垮整批。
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
