import { expect, type CheckDefinition } from "../lib/checker.ts";

const z5n1: CheckDefinition = {
  id: "z5-n1",
  node: "agent/z5/z5-n1",
  zone: 5,
  kind: "exercise",
  xp: 80,
  title: "可观测性：一次调用的完整轨迹",
  brief:
    "线上排查 Agent，靠的不是日志行数，而是单次请求的完整轨迹：输入、每次工具调用（参数/结果/耗时）、输出、总成本。没有它，你只能听用户说「答得不对」，然后什么都查不出来。",
  files: ["zone-5/z5-n1/tracer.ts"],
  hints: [
    "span 要成树，不是平铺——因为你要回答「是哪一步最慢」，平铺看不出嵌套关系。",
    "end() 必须回到父级，否则后面开的 span 会全挂到同一条链下，树就错了。",
    "kind 要区分 llm/tool/retrieval：这三类的耗时特征完全不同，混在一起没法优化。",
  ],
  goals: [
    {
      text: "嵌套 span 能正确成树",
      async test(ctx) {
        const { Tracer } = await ctx.load<{
          Tracer: new (n: string) => {
            start: (n: string, k: string, i?: unknown) => unknown;
            end: (o?: unknown) => unknown;
            snapshot: () => { children: { name: string; children: { name: string }[] }[] };
          };
        }>("zone-5/z5-n1/tracer.ts");

        const t = new Tracer("request");
        t.start("llm_call", "llm");
        t.start("tool:search", "tool");
        t.end("result");
        t.end("answer");
        const snap = t.snapshot();

        expect.equal(snap.children.length, 1, "根下应该只有 1 个子 span");
        expect.equal(snap.children[0]!.name, "llm_call", "子 span 名字要对");
        expect.equal(snap.children[0]!.children.length, 1, "tool 应该挂在 llm_call 下面（嵌套关系）");
        expect.equal(snap.children[0]!.children[0]!.name, "tool:search", "孙 span 名字要对");
      },
    },
    {
      text: "耗时被记录，且正的",
      async test(ctx) {
        const { Tracer } = await ctx.load<{
          Tracer: new (n: string) => {
            start: (n: string, k: string) => void;
            end: (o?: unknown) => unknown;
            snapshot: () => { children: { durationMs?: number }[] };
          };
        }>("zone-5/z5-n1/tracer.ts");
        const t = new Tracer("r");
        t.start("slow", "tool");
        await new Promise((r) => setTimeout(r, 30));
        t.end();
        const d = t.snapshot().children[0]!.durationMs;
        expect.ok(typeof d === "number" && d >= 25, `耗时应该被记录且不少于实际等待（实际 ${d}ms）`);
      },
    },
    {
      text: "wrap 在异常时也正确 end 并标记错误",
      async test(ctx) {
        const { Tracer } = await ctx.load<{
          Tracer: new (n: string) => {
            wrap: <T>(n: string, k: string, fn: () => Promise<T>) => Promise<T>;
            snapshot: () => { children: { error?: string; durationMs?: number }[] };
          };
        }>("zone-5/z5-n1/tracer.ts");
        const t = new Tracer("r");
        let threw = false;
        try {
          await t.wrap("explode", "tool", async () => {
            throw new Error("失败了");
          });
        } catch {
          threw = true;
        }
        expect.ok(threw, "wrap 应该把异常继续抛出去，不能吞掉");
        const child = t.snapshot().children[0]!;
        expect.includes(child.error ?? "", "失败了", "span 上要记下错误信息，否则线上只看到「有异常」查不出原因");
        expect.ok(typeof child.durationMs === "number", "即使失败也要有耗时 —— 排查超时靠的就是它");
      },
    },
    {
      text: "flatten 输出带层级，能看出谁是谁的子节点",
      async test(ctx) {
        const { Tracer } = await ctx.load<{
          Tracer: new (n: string) => {
            start: (n: string, k: string) => void;
            end: (o?: unknown) => unknown;
            flatten: () => { name: string; depth: number }[];
          };
        }>("zone-5/z5-n1/tracer.ts");
        const t = new Tracer("root");
        t.start("a", "step");
        t.start("a1", "tool");
        t.end();
        t.end();
        const flat = t.flatten();
        const root = flat.find((f) => f.name === "root");
        const a = flat.find((f) => f.name === "a");
        const a1 = flat.find((f) => f.name === "a1");
        expect.equal(root!.depth, 0, "根节点 depth 应为 0");
        expect.equal(a!.depth, 1, "第一层子节点 depth 应为 1");
        expect.equal(a1!.depth, 2, "第二层子节点 depth 应为 2");
      },
    },
  ],
};

const z5boss: CheckDefinition = {
  id: "z5-boss",
  node: "agent/z5/z5-boss",
  zone: 5,
  kind: "boss",
  xp: 180,
  title: "BOSS：带评测集与回归门禁的 Agent",
  brief:
    "这才是「能上线」的分界线：改了一个 prompt，怎么知道没变坏？靠感觉不行。要有小评测集 + 断言 + 门禁。挂一条就不许发。注意：空评测集的通过率永远是 100%，那等于没有门禁。",
  files: ["zone-5/z5-boss/eval-suite.ts"],
  hints: [
    "gate() 在还没跑过评测时必须返回 false —— 「没测过」和「测过且全绿」是两件事。",
    "单条 case 断言抛异常要记为失败，不能让整个 run 崩掉。",
    "failures 必须能列出具体哪条、为什么——否则门禁红了没人知道该改什么。",
  ],
  goals: [
    {
      text: "空评测集直接拒绝创建",
      async test(ctx) {
        const { createEvalSuite } = await ctx.load<{ createEvalSuite: (c: unknown[]) => unknown }>(
          "zone-5/z5-boss/eval-suite.ts",
        );
        let threw = false;
        try {
          createEvalSuite([]);
        } catch {
          threw = true;
        }
        expect.ok(threw, "空评测集的通过率恒为 100%，等于没有门禁。必须拒绝创建。");
      },
    },
    {
      text: "全部通过的场景：passRate=1，gate 放行",
      async test(ctx) {
        const { createEvalSuite } = await ctx.load<{
          createEvalSuite: (c: unknown[]) => {
            run: (a: unknown) => Promise<{ passRate: number; failed: number }>;
            gate: () => { ok: boolean };
          };
        }>("zone-5/z5-boss/eval-suite.ts");

        const suite = createEvalSuite([
          { id: "c1", input: "说你好", assert: (o: string) => o.includes("你好"), why: "应该包含问候" },
          { id: "c2", input: "说再见", assert: (o: string) => o.includes("再见"), why: "应该包含告别" },
        ]);
        const rep = await suite.run(async (input: string) => ({
          output: `回复：${input.replace("说", "")}`,
        }));
        expect.equal(rep.passRate, 1, "两条都通过，通过率应为 1");
        expect.equal(rep.failed, 0, "不该有失败");
        expect.equal(suite.gate().ok, true, "全绿时门禁应放行");
      },
    },
    {
      text: "有失败时 gate 拦下，并列出具体失败项",
      async test(ctx) {
        const { createEvalSuite } = await ctx.load<{
          createEvalSuite: (c: unknown[]) => {
            run: (a: unknown) => Promise<{ passRate: number; failures: { id: string; reason?: string }[] }>;
            gate: () => { ok: boolean; blockers: string[] };
          };
        }>("zone-5/z5-boss/eval-suite.ts");

        const suite = createEvalSuite([
          { id: "ok", input: "x", assert: () => true, why: "永远通过" },
          { id: "broken", input: "y", assert: () => false, why: "这条故意不过" },
        ]);
        await suite.run(async () => ({ output: "whatever" }));

        const g = suite.gate();
        expect.equal(g.ok, false, "有失败时必须拦住，不许上线");
        expect.ok(g.blockers.length >= 1, "必须列出至少一条 blocker");
        const joined = g.blockers.join(" ");
        expect.includes(joined, "broken", "blocker 里要点出是哪条 case 挂了");
      },
    },
    {
      text: "没跑过评测时 gate 也必须拦",
      async test(ctx) {
        const { createEvalSuite } = await ctx.load<{
          createEvalSuite: (c: unknown[]) => { gate: () => { ok: boolean; blockers: string[] } };
        }>("zone-5/z5-boss/eval-suite.ts");
        const suite = createEvalSuite([{ id: "c", input: "x", assert: () => true, why: "w" }]);
        const g = suite.gate();
        expect.equal(g.ok, false, "还没跑过评测就放行 = 「没测过」当「测过了」，这是最危险的门禁漏洞");
        expect.ok(g.blockers.length > 0, "要说清为什么拦（还没评测）");
      },
    },
    {
      text: "断言里抛异常被记为失败，不让整个 run 崩",
      async test(ctx) {
        const { createEvalSuite } = await ctx.load<{
          createEvalSuite: (c: unknown[]) => {
            run: (a: unknown) => Promise<{ failed: number; results: { id: string; passed: boolean; reason?: string }[] }>;
          };
        }>("zone-5/z5-boss/eval-suite.ts");

        const suite = createEvalSuite([
          {
            id: "throws",
            input: "x",
            assert: () => {
              throw new Error("断言写错了");
            },
            why: "w",
          },
          { id: "fine", input: "y", assert: () => true, why: "w" },
        ]);

        const rep = await suite.run(async () => ({ output: "o" }));
        expect.equal(rep.failed, 1, "断言抛异常应记为 1 条失败");
        expect.equal(rep.results.find((r) => r.id === "fine")!.passed, true, "其他 case 应该照常跑完 —— 单条炸不能影响整批");
      },
    },
    {
      text: "能统计平均延迟与工具调用",
      async test(ctx) {
        const { createEvalSuite } = await ctx.load<{
          createEvalSuite: (c: unknown[]) => {
            run: (a: unknown) => Promise<{ avgLatencyMs: number; results: { toolCalls: string[] }[] }>;
          };
        }>("zone-5/z5-boss/eval-suite.ts");

        const suite = createEvalSuite([
          { id: "c1", input: "q", assert: (_o: string, m: { toolCalls: string[] }) => m.toolCalls.includes("search"), why: "应该调 search" },
        ]);
        const rep = await suite.run(async () => {
          await new Promise((r) => setTimeout(r, 20));
          return { output: "ok", toolCalls: ["search"] };
        });
        expect.ok(rep.avgLatencyMs >= 15, `平均延迟应反映真实耗时（实际 ${rep.avgLatencyMs}ms）`);
        expect.deepEqual(rep.results[0]!.toolCalls, ["search"], "工具调用记录要透传给断言，否则没法验「它到底调没调工具」");
      },
    },
  ],
};

export const defs: CheckDefinition[] = [z5n1, z5boss];
