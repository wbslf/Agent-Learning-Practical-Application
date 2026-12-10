/**
 * z4-n2 · 中断与恢复：把状态存到磁盘再接上
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 一个跑批任务要处理 5000 条数据，跑了 4000 条时机器重启了。怎么办？
 *
 *   没有检查点：从头再来一遍。前 4000 条被**重复执行** ——
 *              如果是发通知，4000 个用户会收到两条；如果是扣款，后果你自己想。
 *   有检查点： 从第 4001 条继续。
 *
 * 检查点（checkpoint）就是「把进度写到磁盘」。听起来土，但它是所有长任务的必需品。
 *
 * 这一关还有两个不那么显眼但同样重要的点：
 *
 *   ⚠️ 1. 原子写。写到一半被 kill，磁盘上留下半个 JSON —— 下次读它直接崩，
 *         而且**没有备份**。所以必须「先写临时文件，写完再改名」。
 *         改名（rename）在一个文件系统上是原子操作：要么旧文件，要么新文件，
 *         绝不会是半个。这个技巧在数据库、编辑器、Git 里到处都是。
 *
 *   ⚠️ 2. 路径穿越。runId 是外部传进来的，如果它是 "../../etc/passwd"，
 *         你的文件就写到目录外面去了。这不是理论问题，是一类经典漏洞
 *         （叫 path traversal），每年都有真实事故。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   检查点 / checkpoint  存档。存的东西：跑到哪了（cursor）、数据（state）、
 *                        哪些做完了（done）、什么时候存的（时间戳）。
 *
 *   cursor              "现在走到哪"的指针。可以是节点名，也可以是"第几条数据"。
 *
 *   done                已经完成的步骤列表。恢复时靠它跳过已做的。
 *
 *   原子写 / atomic write
 *                      写 tmp → rename。绝不允许"直接往目标文件写"。
 *
 *   renameSync         改名。同名覆盖。同目录下的 rename 是原子的。
 *                      注意：跨磁盘（不同分区）就不是原子的了，会退化成复制。
 *                      所以 tmp 文件必须和目标文件在**同一个目录**里。
 *
 *   幂等 / idempotent   同一个操作做一次和做十次，结果一样。
 *                      "跳过已完成的步骤"就是在实现幂等。
 *                      （z4-boss 会再考一次，那次的场景是重复扣款）
 *
 *   路径穿越 / path traversal
 *                      用 ../ 跳出允许的目录。防御方法：校验、或者用 path.resolve
 *                      后检查结果是否还在根目录之内。
 *
 *   副作用 / side effect
 *                      除了返回值之外，对外界造成的影响（发邮件、扣款、写文件）。
 *                      "不重复产生副作用"就是本关的核心目标。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z4-n2`）
 *   1. save/load 往返一致；load 不存在的 id 返回 null
 *   2. runId 里的 ../../ 不能写到目录外（load 也要能按同样的 id 读回来）
 *   3. resumeFrom 跳过 done 里的节点，不重复产生副作用
 *   4. 每步之后都落盘（结束后 done 完整、cursor=null）
 *   5. 已完成的检查点再恢复 → executed 为空
 *
 * 【原子写是硬要求】写 tmp 再 rename。写到一半被杀留下半个 JSON，比没有检查点更糟。
 *
 * 【注意第 2 条的那个括号】「load 也要能按同样的 id 读回来」——
 * 这句话是在防你"把 runId 洗成别的样子再存"。清洗和还原必须用同一套规则，
 * 否则存进去了读不出来，而且现象极难查（文件明明在，就是读不到）。
 *
 * 【做完这一关你应该能回答】
 *   · load 不存在时为什么返回 null 而不是抛错？（"没有存档"是正常情况，不是异常）
 *   · 为什么 tmp 文件要放在目标目录里，不能放系统临时目录？（跨磁盘 rename 不原子）
 * ══════════════════════════════════════════════════════════════════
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
