import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, type CheckDefinition } from "../lib/checker.ts";

function tempDir(ctx: { root: string }, label: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), `dojo-${label}-`));
  return dir;
}

const z4n1: CheckDefinition = {
  id: "z4-n1",
  node: "agent/z4/z4-n1",
  zone: 4,
  kind: "exercise",
  xp: 70,
  title: "状态机式编排：显式的图，而不是嵌套 if",
  brief:
    "有分支、有重试的流程，用 while + 嵌套 if 两周后就没人敢改。把节点写成纯函数、把流转写成显式的 next，是可维护性的分水岭。",
  files: ["zone-4/z4-n1/graph.ts"],
  hints: [
    "节点返回 { next, patch }，编排层只负责「按 next 跳」和「合并 patch」——职责分离。",
    "必须记下每一步（用了多久、成功失败），这是后来做可观测性的基础。",
    "maxSteps 是防环的闸门。没有它，一个写错的分支条件就能把进程跑死。",
  ],
  goals: [
    {
      text: "顺序执行三个节点到 END",
      async test(ctx) {
        const { defineGraph } = await ctx.load<{
          defineGraph: (
            nodes: { name: string; run: (s: Record<string, unknown>) => unknown }[],
            entry: string,
          ) => { run: (s: Record<string, unknown>) => Promise<{ status: string; state: Record<string, unknown>; steps: { node: string }[] }> };
        }>("zone-4/z4-n1/graph.ts");

        const graph = defineGraph(
          [
            { name: "a", run: (s: Record<string, unknown>) => ({ next: "b", patch: { a: 1, trace: [...((s.trace as string[]) ?? []), "a"] } }) },
            { name: "b", run: (s: Record<string, unknown>) => ({ next: "c", patch: { b: 2, trace: [...((s.trace as string[]) ?? []), "b"] } }) },
            { name: "c", run: (s: Record<string, unknown>) => ({ next: "END", patch: { c: 3, trace: [...((s.trace as string[]) ?? []), "c"] } }) },
          ],
          "a",
        );

        const out = await graph.run({ trace: [] });
        expect.equal(out.status, "completed", "应该正常走到 END");
        expect.deepEqual(out.state.trace, ["a", "b", "c"], "执行顺序必须是 a→b→c");
        expect.equal(out.state.c, 3, "state 补丁要合并进来");
        expect.equal(out.steps.length, 3, "应该记录 3 步");
      },
    },
    {
      text: "按 state 分支走不同路径",
      async test(ctx) {
        const { defineGraph } = await ctx.load<{
          defineGraph: (n: { name: string; run: (s: Record<string, unknown>) => unknown }[], e: string) => {
            run: (s: Record<string, unknown>) => Promise<{ status: string; state: Record<string, unknown> }>;
          };
        }>("zone-4/z4-n1/graph.ts");

        const graph = defineGraph(
          [
            { name: "check", run: (s: Record<string, unknown>) => ({ next: s.ok ? "fast" : "slow" }) },
            { name: "fast", run: () => ({ next: "END", patch: { path: "fast" } }) },
            { name: "slow", run: () => ({ next: "END", patch: { path: "slow" } }) },
          ],
          "check",
        );

        const okRun = await graph.run({ ok: true });
        expect.equal(okRun.state.path, "fast", "ok=true 应该走 fast 分支");
        const badRun = await graph.run({ ok: false });
        expect.equal(badRun.state.path, "slow", "ok=false 应该走 slow 分支");
      },
    },
    {
      text: "有环时被 maxSteps 拦住，返回 exhausted",
      async test(ctx) {
        const { defineGraph } = await ctx.load<{
          defineGraph: (n: { name: string; run: () => unknown }[], e: string) => {
            run: (s: Record<string, unknown>, o?: { maxSteps?: number }) => Promise<{ status: string; steps: unknown[] }>;
          };
        }>("zone-4/z4-n1/graph.ts");
        const graph = defineGraph(
          [
            { name: "loop", run: () => ({ next: "loop" }) },
          ],
          "loop",
        );
        const out = await graph.run({}, { maxSteps: 5 });
        expect.equal(out.status, "exhausted", "自己指向自己的环必须被 maxSteps 拦住");
        expect.equal(out.steps.length, 5, "应该正好跑满 5 步就停");
      },
    },
    {
      text: "节点抛错时被捕获，状态是 failed 且有错误信息",
      async test(ctx) {
        const { defineGraph } = await ctx.load<{
          defineGraph: (n: { name: string; run: () => unknown }[], e: string) => {
            run: (s: Record<string, unknown>) => Promise<{ status: string; error?: string; steps: { ok: boolean }[] }>;
          };
        }>("zone-4/z4-n1/graph.ts");
        const graph = defineGraph(
          [
            {
              name: "boom",
              run: () => {
                throw new Error("下游超时");
              },
            },
          ],
          "boom",
        );
        let threw = false;
        let out: { status: string; error?: string; steps: { ok: boolean }[] } | null = null;
        try {
          out = await graph.run({});
        } catch {
          threw = true;
        }
        expect.ok(!threw, "节点抛错不该让 run 也抛出去 —— 编排层的价值就是兜住它");
        expect.equal(out!.status, "failed", "状态应为 failed");
        expect.includes(out!.error ?? "", "下游超时", "错误信息要能定位到具体原因");
        expect.equal(out!.steps[0]!.ok, false, "失败的那步要标 ok:false");
      },
    },
    {
      text: "跳到不存在的节点时报错而不是静默结束",
      async test(ctx) {
        const { defineGraph } = await ctx.load<{
          defineGraph: (n: { name: string; run: () => unknown }[], e: string) => {
            run: (s: Record<string, unknown>) => Promise<{ status: string; error?: string }>;
          };
        }>("zone-4/z4-n1/graph.ts");
        const graph = defineGraph([{ name: "a", run: () => ({ next: "ghost" }) }], "a");
        const out = await graph.run({});
        expect.equal(out.status, "failed", "跳到不存在的节点必须失败，不能假装完成");
        expect.includes(out.error ?? "", "ghost", "错误里要点出是哪个节点名找不到");
      },
    },
  ],
};

const z4n2: CheckDefinition = {
  id: "z4-n2",
  node: "agent/z4/z4-n2",
  zone: 4,
  kind: "exercise",
  xp: 80,
  title: "中断与恢复：把状态存到磁盘再接上",
  brief:
    "长任务跑到一半要等人确认，进程可能重启。所以状态必须可序列化落盘，并且恢复时不能重跑已有副作用的步骤——判断依据是「哪个副作用已落地」，不是「第几步」。",
  files: ["zone-4/z4-n2/resume.ts"],
  hints: [
    "原子写：写 tmp 再 rename。写到一半被杀留下半个 JSON，比没有检查点更糟。",
    "runId 会进文件名，必须过滤掉 / 和 .. 之类，否则能写到目录外。",
    "恢复时按 done 列表跳过，而不是按「索引小于某个数」——后者在插入新节点后就错了。",
  ],
  goals: [
    {
      text: "save / load 往返一致",
      async test(ctx) {
        const { Checkpointer } = await ctx.load<{
          Checkpointer: new (dir: string) => {
            save: (cp: unknown) => void;
            load: (id: string) => { runId: string; state: { n: number } } | null;
          };
        }>("zone-4/z4-n2/resume.ts");
        const dir = tempDir(ctx, "cp1");
        try {
          const cp = new Checkpointer(dir);
          cp.save({
            runId: "run-1",
            cursor: "b",
            state: { n: 42 },
            done: ["a"],
            createdAt: "x",
            updatedAt: "x",
            status: "running",
          });
          const back = cp.load("run-1");
          expect.ok(back !== null, "刚存进去的检查点应该能读出来");
          expect.equal(back!.state.n, 42, "state 要原样往返");
          expect.equal(cp.load("not-exist"), null, "不存在的 runId 应返回 null，不是抛错");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "runId 里的路径穿越字符被挡住",
      async test(ctx) {
        const { Checkpointer } = await ctx.load<{
          Checkpointer: new (dir: string) => { save: (cp: unknown) => void; load: (id: string) => unknown };
        }>("zone-4/z4-n2/resume.ts");
        const dir = tempDir(ctx, "cp2");
        try {
          const cp = new Checkpointer(dir);
          cp.save({
            runId: "../../evil",
            cursor: null,
            state: {},
            done: [],
            createdAt: "x",
            updatedAt: "x",
            status: "completed",
          });
          // 无论怎么处理（替换成下划线或拒绝），都不该在父目录创建文件
          const outside = path.join(path.dirname(dir), "evil.json");
          const { existsSync } = await import("node:fs");
          expect.ok(!existsSync(outside), "不能通过 ../../ 把检查点写到目录外面 —— 这是路径穿越");
          expect.ok(cp.load("../../evil") !== null, "规范化之后应该还能按同样的 id 读回来");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "resumeFrom 跳过已完成节点，不重复产生副作用",
      async test(ctx) {
        const { Checkpointer, resumeFrom } = await ctx.load<{
          Checkpointer: new (dir: string) => { save: (cp: unknown) => void; load: (id: string) => unknown };
          resumeFrom: (
            cp: unknown,
            id: string,
            ex: (s: Record<string, unknown>, node: string) => Promise<{ patch?: Record<string, unknown>; next: string | null }>,
          ) => Promise<{ executed: string[]; skipped: string[] }>;
        }>("zone-4/z4-n2/resume.ts");
        const dir = tempDir(ctx, "cp3");
        try {
          const ck = new Checkpointer(dir);
          // 模拟：a、b 已经做完，cursor 在 c
          ck.save({
            runId: "r1",
            cursor: "c",
            state: { sent: ["a", "b"] },
            done: ["a", "b"],
            createdAt: "x",
            updatedAt: "x",
            status: "running",
          });

          const sideEffects: string[] = [];
          const { executed, skipped } = await resumeFrom(ck, "r1", async (state, node) => {
            // 只有真正执行时才记副作用
            sideEffects.push(node);
            const nextMap: Record<string, string | null> = { a: "b", b: "c", c: "d", d: null };
            return { patch: { sent: [...((state.sent as string[]) ?? []), node] }, next: nextMap[node] ?? null };
          });

          expect.deepEqual(executed, ["c", "d"], `只该执行 c 和 d，实际执行了 ${JSON.stringify(executed)}`);
          expect.deepEqual(sideEffects, ["c", "d"], "a 和 b 的副作用不能重放 —— 发过的邮件不会撤回");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "每步之后都落盘（崩在任何时刻都能接上）",
      async test(ctx) {
        const { Checkpointer, resumeFrom } = await ctx.load<{
          Checkpointer: new (dir: string) => {
            save: (cp: unknown) => void;
            load: (id: string) => { done: string[]; cursor: string | null } | null;
          };
          resumeFrom: (
            cp: unknown,
            id: string,
            ex: (s: Record<string, unknown>, n: string) => Promise<{ next: string | null }>,
          ) => Promise<unknown>;
        }>("zone-4/z4-n2/resume.ts");
        const dir = tempDir(ctx, "cp4");
        try {
          const ck = new Checkpointer(dir);
          ck.save({
            runId: "r2",
            cursor: "a",
            state: {},
            done: [],
            createdAt: "x",
            updatedAt: "x",
            status: "running",
          });
          const stepFn = async (_s: Record<string, unknown>, n: string) => ({
            next: n === "a" ? "b" : n === "b" ? "c" : null,
          });
          await resumeFrom(ck, "r2", stepFn);
          const final = ck.load("r2");
          expect.deepEqual(final!.done, ["a", "b", "c"], "全部执行完后 done 应该是完整列表");
          expect.equal(final!.cursor, null, "完成后 cursor 应该是 null");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "已完成的检查点再次恢复不做任何事",
      async test(ctx) {
        const { Checkpointer, resumeFrom } = await ctx.load<{
          Checkpointer: new (dir: string) => { save: (cp: unknown) => void };
          resumeFrom: (
            cp: unknown,
            id: string,
            ex: (s: Record<string, unknown>, n: string) => Promise<{ next: string | null }>,
          ) => Promise<{ executed: string[] }>;
        }>("zone-4/z4-n2/resume.ts");
        const dir = tempDir(ctx, "cp5");
        try {
          const ck = new Checkpointer(dir);
          ck.save({
            runId: "r3",
            cursor: null,
            state: {},
            done: ["a", "b"],
            createdAt: "x",
            updatedAt: "x",
            status: "completed",
          });
          const out = await resumeFrom(ck, "r3", async () => {
            throw new Error("不应该被调用");
          });
          expect.deepEqual(out.executed, [], "已完成的检查点不该再执行任何节点");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
  ],
};

const z4boss: CheckDefinition = {
  id: "z4-boss",
  node: "agent/z4/z4-boss",
  zone: 4,
  kind: "boss",
  xp: 160,
  title: "BOSS：带人工审批与失败隔离的长任务跑批",
  brief:
    "跑一批任务，每条可能成功、失败或需要人工审批。三条硬要求：单条炸了不影响其他条、审批中的条目要能停下并在 approve 后继续、重复执行不能重复产生副作用。",
  files: ["zone-4/z4-boss/batch.ts"],
  hints: [
    "失败隔离的关键是每条单独 try/catch，而不是整批一个 try。",
    "幂等的依据是「副作用是否已落地」（一个 Set），不是「跑过几次」。",
    "审批中的条目要把 payload 记下来，否则 approve 的时候你不知道该执行什么。",
  ],
  goals: [
    {
      text: "全部低风险条目正常完成",
      async test(ctx) {
        const { createBatchRunner } = await ctx.load<{
          createBatchRunner: (o: unknown) => { run: (i: unknown[]) => Promise<{ done: number; failed: number; total: number }> };
        }>("zone-4/z4-boss/batch.ts");
        const { Checkpointer } = await ctx.load<{ Checkpointer: new (d: string) => unknown }>(
          "zone-4/z4-n2/resume.ts",
        );
        const dir = tempDir(ctx, "b1");
        try {
          const runner = createBatchRunner({
            checkpointer: new (Checkpointer as new (d: string) => unknown)(dir),
            execute: async (item: { id: string }) => ({ ok: true, id: item.id }),
          });
          const rep = await runner.run([
            { id: "1", risk: "low", payload: {} },
            { id: "2", risk: "low", payload: {} },
          ]);
          expect.equal(rep.total, 2, "总数应为 2");
          expect.equal(rep.done, 2, "两条都该完成");
          expect.equal(rep.failed, 0, "不该有失败");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "一条失败不影响其他条（失败隔离）",
      async test(ctx) {
        const { createBatchRunner } = await ctx.load<{
          createBatchRunner: (o: unknown) => {
            run: (i: unknown[]) => Promise<{
              done: number;
              failed: number;
              items: { id: string; status: string; error?: string }[];
            }>;
          };
        }>("zone-4/z4-boss/batch.ts");
        const { Checkpointer } = await ctx.load<{ Checkpointer: new (d: string) => unknown }>(
          "zone-4/z4-n2/resume.ts",
        );
        const dir = tempDir(ctx, "b2");
        try {
          const runner = createBatchRunner({
            checkpointer: new (Checkpointer as new (d: string) => unknown)(dir),
            execute: async (item: { id: string }) => {
              if (item.id === "bad") throw new Error("这条炸了");
              return { ok: true };
            },
          });
          const rep = await runner.run([
            { id: "good1", risk: "low", payload: {} },
            { id: "bad", risk: "low", payload: {} },
            { id: "good2", risk: "low", payload: {} },
          ]);
          expect.equal(rep.done, 2, "两条好的应该照样完成 —— 这就是失败隔离");
          expect.equal(rep.failed, 1, "应该记录 1 条失败");
          const bad = rep.items.find((i) => i.id === "bad");
          expect.includes(bad?.error ?? "", "这条炸了", "失败条目要记住具体错误");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "高风险条目进入待审批，approve 之后才执行",
      async test(ctx) {
        const { createBatchRunner } = await ctx.load<{
          createBatchRunner: (o: unknown) => {
            run: (i: unknown[]) => Promise<{ waiting: number; items: { id: string; status: string }[] }>;
            approve: (id: string, by: string) => Promise<{ status: string; approvedBy?: string }>;
          };
        }>("zone-4/z4-boss/batch.ts");
        const { Checkpointer } = await ctx.load<{ Checkpointer: new (d: string) => unknown }>(
          "zone-4/z4-n2/resume.ts",
        );
        const dir = tempDir(ctx, "b3");
        try {
          const executed: string[] = [];
          const runner = createBatchRunner({
            checkpointer: new (Checkpointer as new (d: string) => unknown)(dir),
            execute: async (item: { id: string }) => {
              executed.push(item.id);
              return { ok: true };
            },
          });

          const rep = await runner.run([{ id: "risky", risk: "high", payload: {} }]);
          expect.equal(rep.waiting, 1, "高风险条目应该停下等审批");
          expect.deepEqual(executed, [], "没审批之前绝不能真的执行 —— 这是安全红线");

          const after = await runner.approve("risky", "阿罗");
          expect.equal(after.status, "done", "审批后应该执行完成");
          expect.equal(after.approvedBy, "阿罗", "要记录是谁批的");
          expect.deepEqual(executed, ["risky"], "审批之后才执行");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "重复执行同一批不会重复产生副作用（幂等）",
      async test(ctx) {
        const { createBatchRunner } = await ctx.load<{
          createBatchRunner: (o: unknown) => {
            run: (i: unknown[]) => Promise<{ done: number; items: { id: string; effected?: boolean }[] }>;
          };
        }>("zone-4/z4-boss/batch.ts");
        const { Checkpointer } = await ctx.load<{ Checkpointer: new (d: string) => unknown }>(
          "zone-4/z4-n2/resume.ts",
        );
        const dir = tempDir(ctx, "b4");
        try {
          let calls = 0;
          const runner = createBatchRunner({
            checkpointer: new (Checkpointer as new (d: string) => unknown)(dir),
            execute: async () => {
              calls++;
              return { ok: true };
            },
          });
          const items = [{ id: "dup", risk: "low", payload: {} }];
          await runner.run(items);
          await runner.run(items);
          expect.equal(calls, 1, `同一条跑两次，execute 只该被调用 1 次（实际 ${calls} 次）—— 否则等于重复扣款`);
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
    {
      text: "校验不通过记为失败",
      async test(ctx) {
        const { createBatchRunner } = await ctx.load<{
          createBatchRunner: (o: unknown) => { run: (i: unknown[]) => Promise<{ failed: number; items: { id: string; error?: string }[] }> };
        }>("zone-4/z4-boss/batch.ts");
        const { Checkpointer } = await ctx.load<{ Checkpointer: new (d: string) => unknown }>(
          "zone-4/z4-n2/resume.ts",
        );
        const dir = tempDir(ctx, "b5");
        try {
          const runner = createBatchRunner({
            checkpointer: new (Checkpointer as new (d: string) => unknown)(dir),
            execute: async () => ({ count: 0 }),
            validate: (_item: unknown, result: unknown) => (result as { count: number }).count > 0,
          });
          const rep = await runner.run([{ id: "v1", risk: "low", payload: {} }]);
          expect.equal(rep.failed, 1, "结果校验不通过必须记为失败，不能睁一只眼闭一只眼");
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      },
    },
  ],
};

export const defs: CheckDefinition[] = [z4n1, z4n2, z4boss];
