/**
 * z4-boss · BOSS 战：带人工审批与失败隔离的长任务跑批
 *
 * 真实场景：一次性处理几十条任务，每条的流程是
 *   准备 → （可能）等人工审批 → 执行 → 校验
 * 要求：
 *   - 单条失败不影响其他条（失败隔离），最后汇总
 *   - 需要审批的条目停下来，存检查点，等 approve 之后再继续
 *   - 重复执行同一条不能重复产生副作用（幂等）
 *
 * 契约（`npm run check z4-boss`）：
 *   createBatchRunner({ db, executor, requireApproval }) → {
 *     run(items) → 逐条结果
 *     approve(itemId, by) → 继续那条
 *     report() → 汇总
 *   }
 */
import { Checkpointer, type Checkpoint } from "../z4-n2/resume.ts";

export interface BatchItem {
  id: string;
  /** 风险等级，high 需要审批 */
  risk: "low" | "high";
  payload: Record<string, unknown>;
}

export interface ItemOutcome {
  id: string;
  status: "done" | "waiting_approval" | "failed" | "skipped";
  result?: unknown;
  error?: string;
  approvedBy?: string;
  /** 同一条被重复执行时，这里应为 false（幂等） */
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
  /** 真正的副作用，只对批过的条目调用 */
  execute: (item: BatchItem) => Promise<unknown>;
  /** 校验执行结果，返回 false 视为失败 */
  validate?: (item: BatchItem, result: unknown) => boolean;
  /** 哪些条目需要审批 */
  needsApproval?: (item: BatchItem) => boolean;
  concurrency?: number;
}

export interface BatchRunner {
  run: (items: BatchItem[]) => Promise<BatchReport>;
  approve: (itemId: string, by: string) => Promise<ItemOutcome>;
  report: () => BatchReport;
}

export function createBatchRunner(opts: BatchOptions): BatchRunner {
  const {
    checkpointer,
    execute,
    validate,
    needsApproval = (i) => i.risk === "high",
    concurrency = 1,
  } = opts;

  const started = Date.now();
  const outcomes = new Map<string, ItemOutcome>();
  const runId = "batch";
  /** 已产生副作用的条目 —— 幂等的依据是"副作用是否已落地"，不是"跑过几次" */
  const effected = new Set<string>();

  const getOutcome = (id: string): ItemOutcome =>
    outcomes.get(id) ?? { id, status: "skipped" };

  const processOne = async (item: BatchItem, approvedBy?: string): Promise<ItemOutcome> => {
    // 幂等：已经落地过副作用就直接返回，不重复执行
    if (effected.has(item.id)) {
      const prev = getOutcome(item.id);
      return { ...prev, effected: false };
    }

    if (needsApproval(item) && !approvedBy) {
      return { id: item.id, status: "waiting_approval" };
    }

    try {
      const result = await execute(item);
      effected.add(item.id);
      if (validate && !validate(item, result)) {
        return { id: item.id, status: "failed", error: "结果校验未通过", result, effected: true, ...(approvedBy ? { approvedBy } : {}) };
      }
      return { id: item.id, status: "done", result, effected: true, ...(approvedBy ? { approvedBy } : {}) };
    } catch (err) {
      // 失败隔离：一条炸了，其它条照常跑。错误记在这条身上。
      return {
        id: item.id,
        status: "failed",
        error: err instanceof Error ? err.message : String(err),
        effected: false,
        ...(approvedBy ? { approvedBy } : {}),
      };
    }
  };

  const run = async (items: BatchItem[]): Promise<BatchReport> => {
    // 断点续跑：上次已经 done 的条目不要重跑
    const prev = checkpointer.load(runId);
    const prevDone = new Set<string>();
    if (prev) {
      const state = prev.state as { items?: ItemOutcome[] } | undefined;
      for (const o of state?.items ?? []) {
        if (o.status === "done") prevDone.add(o.id);
      }
    }

    for (let i = 0; i < items.length; i += concurrency) {
      const slice = items.slice(i, i + concurrency);
      const results = await Promise.all(
        slice.map(async (item) => {
          if (prevDone.has(item.id)) {
            const prev2 = (prev?.state as { items?: ItemOutcome[] } | undefined)?.items?.find(
              (o) => o.id === item.id,
            );
            return prev2 ? { ...prev2, effected: false } : { id: item.id, status: "skipped" as const };
          }
          return processOne(item);
        }),
      );

      for (const r of results) outcomes.set(r.id, r);

      // 每批都存检查点，进程被杀也能接上
      const cp: Checkpoint<{ items: ItemOutcome[] }> = {
        runId,
        cursor: null,
        state: { items: [...outcomes.values()] },
        done: [...outcomes.keys()],
        createdAt: prev?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        status: [...outcomes.values()].some((o) => o.status === "waiting_approval")
          ? "waiting_approval"
          : "running",
      };
      checkpointer.save(cp);
    }

    return report();
  };

  const report = (): BatchReport => {
    const items = [...outcomes.values()];
    return {
      total: items.length,
      done: items.filter((o) => o.status === "done").length,
      failed: items.filter((o) => o.status === "failed").length,
      waiting: items.filter((o) => o.status === "waiting_approval").length,
      items,
      durationMs: Date.now() - started,
    };
  };

  const approve = async (itemId: string, by: string): Promise<ItemOutcome> => {
    const prev = getOutcome(itemId);
    // 找到原始条目信息：真实实现里应该从检查点或队列里取，这里从 outcomes 的 payload 缓存拿
    const item = pendingItems.get(itemId);
    if (!item) {
      return { id: itemId, status: "failed", error: `没有待审批的条目：${itemId}` };
    }
    const outcome = await processOne(item, by);
    outcomes.set(itemId, outcome);
    pendingItems.delete(itemId);

    const cp: Checkpoint<{ items: ItemOutcome[] }> = {
      runId,
      cursor: null,
      state: { items: [...outcomes.values()] },
      done: [...outcomes.keys()],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: "running",
    };
    checkpointer.save(cp);
    return outcome;
  };

  const pendingItems = new Map<string, BatchItem>();

  // 把待审批条目记下来，approve 时才能找回 payload
  const runWithPending = async (items: BatchItem[]): Promise<BatchReport> => {
    const r = await run(items);
    for (const o of r.items) {
      if (o.status === "waiting_approval") {
        const item = items.find((i) => i.id === o.id);
        if (item) pendingItems.set(item.id, item);
      }
    }
    return r;
  };

  return { run: runWithPending, approve, report };
}
