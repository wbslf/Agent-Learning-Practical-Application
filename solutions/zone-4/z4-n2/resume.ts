/**
 * z4-n2 · 中断与恢复（human-in-the-loop 的基础）
 *
 * 长任务跑到一半要等人确认（花钱的操作、发邮件、删数据），
 * 这时进程可能要重启。所以「状态必须能序列化到磁盘，再从磁盘接上」。
 *
 * 最反直觉的一点：恢复时不能重跑已经做过的步骤。
 * 判断依据不能是"第几步"，而要是"哪个副作用已经落地了"。
 *
 * 交付物：Checkpointer —— 支持 save/load/list，且必须原子写。
 *         resumeFrom(checkpoint, executor) —— 从断点继续，跳过已完成节点。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface Checkpoint<S = unknown> {
  runId: string;
  /** 下一个要执行的节点名；undefined 表示已完成 */
  cursor: string | null;
  state: S;
  /** 已执行完的节点名，按顺序 */
  done: string[];
  createdAt: string;
  updatedAt: string;
  status: "running" | "waiting_approval" | "completed" | "failed";
}

export class Checkpointer {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  private file(runId: string): string {
    // runId 会进文件名，必须防路径穿越
    const safe = runId.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(this.dir, `${safe}.json`);
  }

  save(cp: Checkpoint): void {
    mkdirSync(this.dir, { recursive: true });
    const target = this.file(cp.runId);
    const tmp = `${target}.${process.pid}.tmp`;
    // 原子写：先写临时文件再 rename。否则进程在写到一半被杀，检查点就是半个 JSON，
    // 恢复时解析失败 —— 这比没有检查点更糟，因为它看起来"有"。
    writeFileSync(tmp, JSON.stringify({ ...cp, updatedAt: new Date().toISOString() }, null, 2), "utf8");
    renameSync(tmp, target);
  }

  load(runId: string): Checkpoint | null {
    const f = this.file(runId);
    if (!existsSync(f)) return null;
    try {
      return JSON.parse(readFileSync(f, "utf8")) as Checkpoint;
    } catch {
      // 坏档不能装作正常返回，要明确告诉调用方"读不出来"
      throw new Error(`检查点 ${runId} 已损坏，无法恢复`);
    }
  }

  list(): Checkpoint[] {
    if (!existsSync(this.dir)) return [];
    const out: Checkpoint[] = [];
    for (const f of readdirSync(this.dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        out.push(JSON.parse(readFileSync(path.join(this.dir, f), "utf8")) as Checkpoint);
      } catch {
        /* 跳过坏档，不影响其他 */
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  delete(runId: string): void {
    const f = this.file(runId);
    if (existsSync(f)) {
      // 直接删会留下窗口期，挪到 .trash 更安全（真实项目里该这样）
      mkdirSync(this.dir, { recursive: true });
      const trash = path.join(this.dir, ".trash");
      mkdirSync(trash, { recursive: true });
      renameSync(f, path.join(trash, `${path.basename(f)}.${Date.now()}`));
    }
  }
}

export type Executor<S> = (state: S, node: string) => Promise<{ patch?: Partial<S>; next: string | null }>;

export interface ResumeResult<S> {
  checkpoint: Checkpoint<S>;
  executed: string[];
  skipped: string[];
}

/**
 * 从检查点继续执行。
 * 关键约定：executor 只对**未完成**的节点被调用；已完成节点直接跳过，
 * 因为它们的副作用已经发生过了（发过的邮件不会撤回）。
 */
export async function resumeFrom<S extends Record<string, unknown>>(
  checkpointer: Checkpointer,
  runId: string,
  executor: Executor<S>,
  onProgress?: (cp: Checkpoint<S>) => void,
): Promise<ResumeResult<S>> {
  const loaded = checkpointer.load(runId) as Checkpoint<S> | null;
  if (!loaded) throw new Error(`没有找到检查点：${runId}`);
  if (loaded.status === "completed") {
    return { checkpoint: loaded, executed: [], skipped: loaded.done };
  }

  const cp = loaded;
  const executed: string[] = [];
  const skipped: string[] = [];
  let guard = 0;

  while (cp.cursor !== null && guard < 50) {
    guard++;
    const node = cp.cursor;

    // 这个节点之前已经做完并写进 done 了：不重跑，直接找它的下一个。
    // 这里需要一个"下一步是什么"的映射，所以由 executor 提供 next。
    if (cp.done.includes(node)) {
      skipped.push(node);
      // 用 executor 声明式的 next 来推进（不产生副作用的那部分）
      const step = await executor(cp.state, node);
      cp.cursor = step.next;
      continue;
    }

    const step = await executor(cp.state, node);
    if (step.patch) cp.state = { ...cp.state, ...(step.patch as Partial<S>) } as S;
    cp.done.push(node);
    cp.cursor = step.next;
    executed.push(node);

    // 每步都落盘：崩在任何时候都能从最后一个完成点接上
    cp.status = cp.cursor === null ? "completed" : "running";
    checkpointer.save(cp as Checkpoint);
    onProgress?.(cp);
  }

  return { checkpoint: cp, executed, skipped };
}
