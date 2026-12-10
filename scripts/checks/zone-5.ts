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
    {
      text: "estimateCost 只累加 llm span 的 token，嵌套的也要算到",
      async test(ctx) {
        const { Tracer, estimateCost } = await ctx.load<{
          Tracer: new (n: string) => {
            start: (n: string, k: string, i?: unknown) => unknown;
            end: (o?: unknown) => unknown;
            snapshot: () => unknown;
          };
          estimateCost: (span: unknown, pricePer1k?: number) => { tokens: number; cost: number };
        }>("zone-5/z5-n1/tracer.ts");

        const t = new Tracer("root");
        t.start("retrieve", "retrieval");
        // llm 挂在 retrieval 下面：只遍历第一层的话会漏掉它
        t.start("llm_1", "llm", { messages: [{ role: "user", content: "查询红烧肉" }] });
        t.end({ usage: { total_tokens: 120 } });
        t.end();
        t.start("llm_2", "llm");
        t.end({ usage: { total_tokens: 80 } });

        const { tokens, cost } = estimateCost(t.snapshot(), 0.002);
        expect.equal(
          tokens,
          200,
          "token 只该从 kind === \"llm\" 的 span 里取（120 + 80）。把 retrieval/tool 也算进去会让成本虚高，算漏嵌套的又会低估——两种都让账单对不上",
        );
        expect.ok(
          Math.abs(cost - 0.0004) < 1e-12,
          `cost 应该是 tokens / 1000 * pricePer1k = 200/1000*0.002 = 0.0004，实际 ${cost}`,
        );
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

const z5n2: CheckDefinition = {
  id: "z5-n2",
  node: "agent/z5/z5-n2",
  zone: 5,
  kind: "exercise",
  xp: 80,
  title: "MCP server：让别的 Agent 能把你当工具用",
  brief:
    "MCP 就是「用 JSON-RPC 2.0 说话的工具箱」。握手 → 报工具 → 调用。规则只有三条，但违反任何一条，在真实客户端上的表现都是「连着但什么都不发生」——最难查的那种。",
  files: ["zone-5/z5-n2/mcp-server.ts"],
  hints: [
    "没有 id 的消息是**通知**，处理完必须返回 null。回了一条响应，有的客户端会直接断开。",
    "id 要原样回显，连同类型。客户端发 \"abc\"，你回 0，响应就永远对不上号。",
    "两类错误别混：method 不存在是协议错误（JSON-RPC error, -32601）；工具执行失败是 result.isError。",
    "判断「有没有 id」要用 hasOwnProperty，不能用 `id !== undefined` —— 显式传 null 也是合法 id。",
  ],
  goals: [
    {
      text: "initialize 返回协议版本、tools 能力与 serverInfo，且 id 原样回显",
      async test(ctx) {
        const { createMcpServer } = await ctx.load<{
          createMcpServer: (t: unknown[]) => { handle: (m: unknown) => Promise<unknown> };
        }>("zone-5/z5-n2/mcp-server.ts");

        const server = createMcpServer([]);
        const res = (await server.handle({
          jsonrpc: "2.0",
          id: "req-init-1",
          method: "initialize",
          params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "c", version: "1" } },
        })) as {
          jsonrpc?: string;
          id?: unknown;
          result?: {
            protocolVersion?: unknown;
            capabilities?: { tools?: unknown };
            serverInfo?: { name?: unknown; version?: unknown };
          };
        };

        expect.equal(res.jsonrpc, "2.0", "响应必须是 JSON-RPC 2.0");
        expect.equal(
          res.id,
          "req-init-1",
          "id 必须原样回显，**连同类型**。回成数字 0 或有包装，客户端就配不上这次的请求",
        );
        expect.ok(
          typeof res.result?.protocolVersion === "string" && (res.result.protocolVersion as string).length > 0,
          "result.protocolVersion 必须有值",
        );
        expect.ok(res.result?.capabilities?.tools !== undefined, "要在 capabilities 里声明 tools 能力，否则客户端不会问工具列表");
        expect.ok(
          typeof res.result?.serverInfo?.name === "string" && typeof res.result?.serverInfo?.version === "string",
          "serverInfo 要有 name 和 version",
        );
      },
    },
    {
      text: "通知（没有 id）必须返回 null，不能回响应",
      async test(ctx) {
        const { createMcpServer } = await ctx.load<{
          createMcpServer: (t: unknown[]) => { handle: (m: unknown) => Promise<unknown> };
        }>("zone-5/z5-n2/mcp-server.ts");

        const server = createMcpServer([]);
        const out = await server.handle({ jsonrpc: "2.0", method: "notifications/initialized" });
        expect.equal(
          out,
          null,
          "没有 id 的是通知，必须返回 null。回一条响应的话，严格按规范实现的客户端会直接断开连接 —— 而日志里只会显示「连接已关闭」，没有任何线索",
        );

        const other = await server.handle({ jsonrpc: "2.0", method: "notifications/cancelled", params: {} });
        expect.equal(other, null, "任何通知都不能回响应，不只是 initialized");
      },
    },
    {
      text: "tools/list 每个工具带 name / description / inputSchema",
      async test(ctx) {
        const { createMcpServer } = await ctx.load<{
          createMcpServer: (t: unknown[]) => { handle: (m: unknown) => Promise<unknown> };
        }>("zone-5/z5-n2/mcp-server.ts");

        const server = createMcpServer([
          {
            name: "search_docs",
            description: "检索文档",
            inputSchema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] },
            run: () => "hit",
          },
        ]);
        const res = (await server.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })) as {
          result?: { tools?: { name?: string; description?: string; inputSchema?: { type?: string; required?: string[] } }[] };
        };

        const tools = res.result?.tools;
        expect.ok(Array.isArray(tools) && tools.length === 1, `tools 应该是长度为 1 的数组，实际 ${JSON.stringify(tools)}`);
        expect.equal(tools![0]!.name, "search_docs", "工具名要透传");
        expect.equal(tools![0]!.description, "检索文档", "description 要透传，模型靠它决定用不用这个工具");
        expect.equal(tools![0]!.inputSchema?.type, "object", "inputSchema 要透传，且是 object 类型");
        expect.deepEqual(tools![0]!.inputSchema?.required, ["q"], "inputSchema 里的 required 要保住");
      },
    },
    {
      text: "tools/call 成功时返回文本 content",
      async test(ctx) {
        const { createMcpServer } = await ctx.load<{
          createMcpServer: (t: unknown[]) => { handle: (m: unknown) => Promise<unknown> };
        }>("zone-5/z5-n2/mcp-server.ts");

        let got: Record<string, unknown> | null = null;
        const server = createMcpServer([
          {
            name: "run_sql",
            description: "跑只读 SQL",
            inputSchema: { type: "object", properties: { sql: { type: "string" } }, required: ["sql"] },
            run: (args) => {
              got = args;
              return [{ id: 1, name: "阿罗" }];
            },
          },
        ]);

        const res = (await server.handle({
          jsonrpc: "2.0",
          id: 7,
          method: "tools/call",
          params: { name: "run_sql", arguments: { sql: "select 1" } },
        })) as { id?: unknown; result?: { content?: { type?: string; text?: string }[]; isError?: boolean } };

        expect.equal(res.id, 7, "id 要原样回显");
        expect.deepEqual(got, { sql: "select 1" }, "params.arguments 要原样交给工具的 run()");
        const content = res.result?.content;
        expect.ok(Array.isArray(content) && content.length > 0, "result.content 必须是非空数组");
        expect.equal(content![0]!.type, "text", "content 块的 type 必须是 text");
        expect.ok(
          typeof content![0]!.text === "string" && (content![0]!.text as string).includes("阿罗"),
          `工具返回值要序列化进 content[0].text，实际：${String(content![0]!.text).slice(0, 120)}`,
        );
        expect.ok(res.result?.isError !== true, "成功调用不能标 isError");
      },
    },
    {
      text: "未知工具返回 isError，而不是抛异常也不是协议错误",
      async test(ctx) {
        const { createMcpServer } = await ctx.load<{
          createMcpServer: (t: unknown[]) => { handle: (m: unknown) => Promise<unknown> };
        }>("zone-5/z5-n2/mcp-server.ts");

        const server = createMcpServer([]);
        let res: unknown;
        try {
          res = await server.handle({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: { name: "no_such_tool", arguments: {} },
          });
        } catch (err) {
          throw new AssertionError(
            `工具不存在时不能抛异常，要回一条 isError 响应。抛出：${(err as Error).message}\n` +
              `    抛出去会让连接看起来像坏了，其实只是模型猜错了工具名 —— 这是可以自我纠正的。`,
          );
        }

        const r = res as { result?: { isError?: boolean; content?: { text?: string }[] }; error?: unknown };
        expect.equal(r.error, undefined, "工具不存在不是**协议**错误，不要用 JSON-RPC 的 error 字段");
        expect.equal(r.result?.isError, true, "result.isError 必须是 true");
        expect.includes(
          (r.result?.content?.[0]?.text ?? "") as string,
          "no_such_tool",
          "错误文本里要点出是哪个工具找不到，模型才知道改",
        );
      },
    },
    {
      text: "工具内部抛异常时返回 isError，并把原因带回去",
      async test(ctx) {
        const { createMcpServer } = await ctx.load<{
          createMcpServer: (t: unknown[]) => { handle: (m: unknown) => Promise<unknown> };
        }>("zone-5/z5-n2/mcp-server.ts");

        const server = createMcpServer([
          {
            name: "boom",
            description: "会炸的工具",
            inputSchema: { type: "object", properties: {} },
            run: () => {
              throw new Error("数据库连接超时");
            },
          },
        ]);

        const res = (await server.handle({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "boom", arguments: {} },
        })) as { result?: { isError?: boolean; content?: { text?: string }[] } };

        expect.equal(res.result?.isError, true, "工具执行失败要标 isError: true");
        expect.includes(
          (res.result?.content?.[0]?.text ?? "") as string,
          "数据库连接超时",
          "要把真实原因带回去 —— 模型看到原因才能换参数重试，只看到「出错了」它就只能瞎猜",
        );
      },
    },
    {
      text: "未知 method 走 JSON-RPC error，code 是 -32601",
      async test(ctx) {
        const { createMcpServer } = await ctx.load<{
          createMcpServer: (t: unknown[]) => { handle: (m: unknown) => Promise<unknown> };
        }>("zone-5/z5-n2/mcp-server.ts");

        const server = createMcpServer([]);
        const res = (await server.handle({
          jsonrpc: "2.0",
          id: "abc",
          method: "resources/list",
          params: {},
        })) as { id?: unknown; error?: { code?: number; message?: string }; result?: unknown };

        expect.equal(res.id, "abc", "错误响应也要带上原来的 id，否则客户端不知道是哪次调用失败");
        expect.equal(res.result, undefined, "协议错误不能放在 result 里");
        expect.equal(res.error?.code, -32601, "method 不存在必须用 -32601（JSON-RPC 规范里的 Method not found）");
      },
    },
  ],
};

export const defs: CheckDefinition[] = [z5n1, z5n2, z5boss];
