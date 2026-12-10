/**
 * z4-n2 · 中断与恢复：把状态存到磁盘再接上
 *
 * 验收点（`npm run check z4-n2`）：
 *   1. save/load 往返一致；load 不存在的 id 返回 null
 *   2. runId 里的 ../../ 不能写到目录外（load 也要能按同样的 id 读回来）
 *   3. resumeFrom 跳过 done 里的节点，不重复产生副作用
 *   4. 每步之后都落盘（结束后 done 完整、cursor=null）
 *   5. 已完成的检查点再恢复 → executed 为空
 *
 * 原子写是硬要求：写 tmp 再 rename。写到一半被杀留下半个 JSON，比没有检查点更糟。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface Checkpoint<S = unknown> {
  runId: string;
  cursor: string | null;
  state: S;
  done: string[];
  createdAt: string;
  updatedAt: string;
  status: "running" | "waiting_approval" | "completed" | "failed";
}

export class Checkpointer {
  // TODO 1: 构造时记下 dir；
  //         file(runId) 里把 runId 里非 [a-zA-Z0-9_-] 的字符替换成 _（防路径穿越）
  //         save() 用 tmp + rename 原子写，并更新 updatedAt
  //         load() 不存在返回 null，解析失败抛"已损坏"
  //         list() 扫目录（跳过坏档），按 updatedAt 倒序
  constructor(_dir: string) {}

  save(_cp: Checkpoint): void {
    throw new Error("还没实现 save");
  }

  load(_runId: string): Checkpoint | null {
    throw new Error("还没实现 load");
  }

  list(): Checkpoint[] {
    throw new Error("还没实现 list");
  }

  delete(_runId: string): void {
    throw new Error("还没实现 delete");
  }
}

export type Executor<S> = (state: S, node: string) => Promise<{ patch?: Partial<S>; next: string | null }>;

export interface ResumeResult<S> {
  checkpoint: Checkpoint<S>;
  executed: string[];
  skipped: string[];
}

export async function resumeFrom<S extends Record<string, unknown>>(
  _checkpointer: Checkpointer,
  _runId: string,
  _executor: Executor<S>,
  _onProgress?: (cp: Checkpoint<S>) => void,
): Promise<ResumeResult<S>> {
  // TODO 2: load 检查点（找不到抛错）；status==="completed" 直接返回、executed 为空
  //
  // TODO 3: while cursor !== null（加 guard 防死循环）：
  //   - cursor 已在 done 里 → 记进 skipped，只取 executor 的 next 推进（不产生副作用）
  //   - 否则执行：合并 patch、push done、记进 executed，每步之后 checkpointer.save
  throw new Error("还没实现 resumeFrom");
}
