import { expect, type CheckDefinition } from "../lib/checker.ts";

const z2n1: CheckDefinition = {
  id: "z2-n1",
  node: "agent/z2/z2-n1",
  zone: 2,
  kind: "exercise",
  xp: 60,
  title: "把函数变成模型能调用的工具（schema 是契约）",
  brief:
    "模型不会真的调用你的函数，它只会吐一段 JSON 说「我想调 run_sql，参数是这些」。你负责把函数翻译成 JSON Schema，再把参数解析、校验、执行回来。",
  files: ["zone-2/z2-n1/tools.ts"],
  hints: [
    "OpenAI 的 required 是**工具级**数组，不是每个参数各带一个 required: true。这是最常见的错法。",
    "模型经常把数字给成字符串 \"3\"，一定要 coerce，否则你的 SQL 参数会变成字符串比较。",
    "参数校验失败要 return 结构化错误给模型看，别 throw —— 让模型有机会自己改。",
  ],
  goals: [
    {
      text: "toOpenAITool 生成合法的 JSON Schema 形状",
      async test(ctx) {
        const mod = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          toOpenAITool: (d: unknown) => {
            type: string;
            function: { name: string; description: string; parameters: { type: string; properties: Record<string, { type: string; description: string }>; required: string[] } };
          };
        }>("zone-2/z2-n1/tools.ts");
        const tool = mod.defineTool({
          name: "get_weather",
          description: "查天气",
          params: {
            city: { type: "string", description: "城市名", required: true },
            days: { type: "number", description: "天数" },
          },
          run: () => "晴",
        });
        const out = mod.toOpenAITool(tool);
        expect.equal(out.type, "function", "最外层 type 必须是 function");
        expect.equal(out.function.name, "get_weather", "function.name 要等于工具名");
        expect.equal(out.function.parameters.type, "object", "parameters.type 必须是 object");
        expect.equal(out.function.parameters.properties.city?.type, "string", "参数类型要落到 schema 里");
        expect.equal(out.function.parameters.properties.city?.description, "城市名", "参数描述要保留 —— 模型靠它决定怎么填");
        expect.deepEqual(out.function.parameters.required, ["city"], "required 只能是**工具级的一个数组**，且只含标了 required 的参数");
      },
    },
    {
      text: "运行时把字符串 \"3\" 转成数字 3",
      async test(ctx) {
        const mod = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => {
            run: (n: string, a: Record<string, unknown>) => Promise<{ ok: boolean; value?: unknown }>;
          };
        }>("zone-2/z2-n1/tools.ts");
        const tool = mod.defineTool({
          name: "add",
          description: "加法",
          params: {
            a: { type: "number", description: "第一个数", required: true },
            b: { type: "number", description: "第二个数", required: true },
          },
          run: (i: { a: number; b: number }) => ({ sum: i.a + i.b, typeA: typeof i.a }),
        });
        const reg = mod.createRegistry([tool]);
        const r = await reg.run("add", { a: "2", b: 3 });
        expect.ok(r.ok, `应该成功，实际错误：${JSON.stringify(r)}`);
        const value = r.value as { sum: number; typeA: string };
        expect.equal(value.typeA, "number", "传进 run 的 a 必须已经是 number，不是字符串 —— 否则 \"2\"+3 会变成 \"23\"");
        expect.equal(value.sum, 5, "2 + 3 要等于 5（如果变成字符串拼接说明没 coerce）");
      },
    },
    {
      text: "缺必填参数时返回结构化错误，不抛异常",
      async test(ctx) {
        const mod = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => {
            run: (n: string, a: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; field?: string }>;
          };
        }>("zone-2/z2-n1/tools.ts");
        const tool = mod.defineTool({
          name: "greet",
          description: "打招呼",
          params: { name: { type: "string", description: "名字", required: true } },
          run: () => "hi",
        });
        const reg = mod.createRegistry([tool]);
        let threw = false;
        let r: { ok: boolean; error?: string; field?: string } | null = null;
        try {
          r = await reg.run("greet", {});
        } catch {
          threw = true;
        }
        expect.ok(!threw, "缺参数时不能抛异常 —— 那样 Agent 循环会整个崩掉。要 return { ok:false, error }");
        expect.equal(r!.ok, false, "缺必填参数必须 ok:false");
        expect.includes(r!.error ?? "", "name", "错误信息里要点出是哪个参数缺了");
      },
    },
    {
      text: "未知工具名会报错，且列出可用工具",
      async test(ctx) {
        const mod = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => {
            run: (n: string, a: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
          };
        }>("zone-2/z2-n1/tools.ts");
        const tool = mod.defineTool({ name: "only_tool", description: "x", params: {}, run: () => 1 });
        const reg = mod.createRegistry([tool]);
        const r = await reg.run("not_exist", {});
        expect.equal(r.ok, false, "调不存在的工具必须 ok:false，不能静默返回成功");
        expect.includes(r.error ?? "", "only_tool", "错误里要列出可用工具名，模型才知道该改叫哪个");
      },
    },
    {
      text: "数字范围校验生效（min/max）",
      async test(ctx) {
        const mod = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => {
            run: (n: string, a: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
          };
        }>("zone-2/z2-n1/tools.ts");
        const tool = mod.defineTool({
          name: "limit_rows",
          description: "限制行数",
          params: { n: { type: "number", description: "行数", required: true, min: 1, max: 100 } },
          run: () => "ok",
        });
        const reg = mod.createRegistry([tool]);
        const tooBig = await reg.run("limit_rows", { n: 5000 });
        expect.equal(tooBig.ok, false, "超过 max 要拒绝 —— 否则一条 limit 999999 就能拖死库");
        const okOne = await reg.run("limit_rows", { n: 10 });
        expect.equal(okOne.ok, true, "范围内应该通过");
      },
    },
  ],
};

const z2n2: CheckDefinition = {
  id: "z2-n2",
  node: "agent/z2/z2-n2",
  zone: 2,
  kind: "exercise",
  xp: 70,
  title: "跑通一次完整的 tool calling 循环",
  brief:
    "三步循环：带 tools 问 → 模型回 tool_calls → 执行并把结果作为 role:tool 塞回去 → 再问。最关键的细节是 tool_call_id 必须原样回填。",
  files: ["zone-2/z2-n2/loop.ts"],
  hints: [
    "把 assistant 那条消息**连 tool_calls 一起** push 回 messages。少这个字段，下一轮 API 会 400。",
    "role:tool 的消息必须带 tool_call_id，且等于模型给的那个 id。拼错就是 400。",
    "循环要有 maxSteps 上限。模型可能永远想再调一次工具。",
  ],
  goals: [
    {
      text: "一轮工具调用 + 一轮最终回答，能拿到文本",
      async test(ctx) {
        const tools = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => unknown;
        }>("zone-2/z2-n1/tools.ts");
        const loop = await ctx.load<{
          runAgentLoop: (o: unknown) => Promise<{ text: string; steps: { kind: string; toolName?: string }[] }>;
        }>("zone-2/z2-n2/loop.ts");

        const tool = tools.defineTool({
          name: "get_weather",
          description: "查天气",
          params: { city: { type: "string", description: "城市", required: true } },
          run: (i: { city: string }) => ({ city: i.city, temp: 21 }),
        });
        const registry = tools.createRegistry([tool]);

        await ctx.mockLlm(async (baseUrl) => {
          const out = await loop.runAgentLoop({
            baseUrl,
            registry,
            userMessage: "杭州天气如何",
          });
          expect.ok(out.text.length > 0, "最终回答不能为空");
          const toolSteps = out.steps.filter((s) => s.kind === "tool_call");
          expect.ok(toolSteps.length >= 1, "至少要有一轮工具调用");
          expect.equal(toolSteps[0]!.toolName, "get_weather", "应该调用 get_weather");
        });
      },
    },
    {
      text: "tool_call_id 被正确回填（否则真实 API 会 400）",
      async test(ctx) {
        const tools = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => unknown;
        }>("zone-2/z2-n1/tools.ts");
        const loop = await ctx.load<{ runAgentLoop: (o: unknown) => Promise<unknown> }>(
          "zone-2/z2-n2/loop.ts",
        );

        const tool = tools.defineTool({
          name: "probe",
          description: "探测",
          params: {},
          run: () => "done",
        });
        const registry = tools.createRegistry([tool]);

        // 这个假服务会像真实 API 一样校验：assistant.tool_calls 的 id 必须能在
        // 后一条 role:tool 消息里找到对应。查不到就 400。
        let round = 0;
        await ctx.serve(
          (req, res) => {
            void (async () => {
              const chunks: Buffer[] = [];
              for await (const c of req) chunks.push(c as Buffer);
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
                messages: { role: string; tool_calls?: { id: string }[]; tool_call_id?: string }[];
              };
              round += 1;

              const pendingIds = new Set<string>();
              for (const m of body.messages) {
                if (m.role === "assistant" && m.tool_calls) {
                  for (const tc of m.tool_calls) pendingIds.add(tc.id);
                }
                if (m.role === "tool" && m.tool_call_id) {
                  if (!pendingIds.has(m.tool_call_id)) {
                    res.writeHead(400, { "content-type": "application/json" });
                    res.end(
                      JSON.stringify({
                        error: {
                          message: `tool_call_id ${m.tool_call_id} 找不到对应的 assistant.tool_calls —— 真实 API 就是这样报错的`,
                        },
                      }),
                    );
                    return;
                  }
                  pendingIds.delete(m.tool_call_id);
                }
              }

              if (round === 1) {
                res.writeHead(200, { "content-type": "application/json" });
                res.end(
                  JSON.stringify({
                    choices: [
                      {
                        message: {
                          role: "assistant",
                          content: null,
                          tool_calls: [
                            { id: "call_fixed_123", type: "function", function: { name: "probe", arguments: "{}" } },
                          ],
                        },
                        finish_reason: "tool_calls",
                      },
                    ],
                  }),
                );
                return;
              }

              res.writeHead(200, { "content-type": "application/json" });
              res.end(
                JSON.stringify({
                  choices: [{ message: { role: "assistant", content: "搞定了" }, finish_reason: "stop" }],
                }),
              );
            })();
          },
          async (baseUrl) => {
            const out = (await loop.runAgentLoop({ baseUrl, registry, userMessage: "跑一下" })) as {
              text: string;
            };
            expect.equal(out.text, "搞定了", "id 对上了才能走到第二轮并拿到最终答案");
          },
        );
      },
    },
    {
      text: "工具内部抛错时循环不整体崩，错误回给模型",
      async test(ctx) {
        const tools = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => unknown;
        }>("zone-2/z2-n1/tools.ts");
        const loop = await ctx.load<{
          runAgentLoop: (o: unknown) => Promise<{ text: string; steps: { kind: string; result?: unknown }[] }>;
        }>("zone-2/z2-n2/loop.ts");

        const tool = tools.defineTool({
          name: "explode",
          description: "会炸的工具",
          params: {},
          run: () => {
            throw new Error("数据库连接断了");
          },
        });
        const registry = tools.createRegistry([tool]);

        await ctx.mockLlm(async (baseUrl) => {
          const out = await loop.runAgentLoop({ baseUrl, registry, userMessage: "试试" });
          expect.ok(out.text.length > 0, "工具炸了之后循环还要继续，最终要能给出回答");
          const tc = out.steps.find((s) => s.kind === "tool_call");
          const result = JSON.stringify(tc?.result ?? {});
          expect.includes(result, "数据库连接断了", "工具的错误信息要作为结果回给模型，它才能决定怎么办");
        });
      },
    },
    {
      text: "maxSteps 上限真的会拦住死循环",
      async test(ctx) {
        const tools = await ctx.load<{
          defineTool: (d: unknown) => unknown;
          createRegistry: (t: unknown[]) => unknown;
        }>("zone-2/z2-n1/tools.ts");
        const loop = await ctx.load<{ runAgentLoop: (o: unknown) => Promise<unknown> }>(
          "zone-2/z2-n2/loop.ts",
        );
        const tool = tools.defineTool({ name: "always", description: "一直调", params: {}, run: () => 1 });
        const registry = tools.createRegistry([tool]);

        // 永远返回 tool_calls 的服务 —— 模拟"模型不肯收敛"
        await ctx.serve(
          (req, res) => {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
              JSON.stringify({
                choices: [
                  {
                    message: {
                      role: "assistant",
                      content: null,
                      tool_calls: [
                        { id: `call_${Math.random()}`, type: "function", function: { name: "always", arguments: "{}" } },
                      ],
                    },
                    finish_reason: "tool_calls",
                  },
                ],
              }),
            );
          },
          async (baseUrl) => {
            let threw: Error | null = null;
            try {
              await loop.runAgentLoop({ baseUrl, registry, userMessage: "x", maxSteps: 3 });
            } catch (e) {
              threw = e as Error;
            }
            expect.ok(threw !== null, "模型永远不收敛时必须抛错终止，不能无限循环烧钱");
          },
        );
      },
    },
  ],
};

const z2n3: CheckDefinition = {
  id: "z2-n3",
  node: "agent/z2/z2-n3",
  zone: 2,
  kind: "exercise",
  xp: 70,
  title: "流式响应里的工具调用（拼接增量 JSON）",
  brief:
    "流式时 tool_call 是碎片到达的：第一片只有 id 和 name，之后每片是 arguments 字符串的一段。你要拼完整再解析——每次 delta 就 JSON.parse 一定失败。",
  files: ["zone-2/z2-n3/stream-tools.ts"],
  hints: [
    "arguments 是**字符串**，要 += 累积，最后一次性 JSON.parse。",
    "SSE 事件用空行分隔，最后一段可能不完整，要留在 buffer 里等下一块。",
    "带 index 的 tool_calls 可能有多个，要按 index 分开累积。",
  ],
  goals: [
    {
      text: "ToolCallAccumulator 能把碎片拼成完整参数",
      async test(ctx) {
        const mod = await ctx.load<{
          ToolCallAccumulator: new () => {
            addDelta: (d: unknown) => void;
            snapshot: () => { text: string; toolCalls: { id: string; name: string; arguments: string }[] };
          };
        }>("zone-2/z2-n3/stream-tools.ts");

        const acc = new mod.ToolCallAccumulator();
        acc.addDelta({
          tool_calls: [{ index: 0, id: "call_1", function: { name: "run_sql", arguments: '{"sq' } }],
        });
        acc.addDelta({ tool_calls: [{ index: 0, function: { arguments: 'l":"SELECT 1"}' } }] });
        const { toolCalls } = acc.snapshot();

        expect.equal(toolCalls.length, 1, "应该合成 1 个工具调用");
        expect.equal(toolCalls[0]!.id, "call_1", "id 要保留第一片里的值");
        expect.equal(toolCalls[0]!.name, "run_sql", "name 要保留第一片里的值");
        expect.equal(toolCalls[0]!.arguments, '{"sql":"SELECT 1"}', "arguments 必须是拼接后的完整 JSON 字符串");
        const parsed = JSON.parse(toolCalls[0]!.arguments) as { sql?: string };
        expect.equal(parsed.sql, "SELECT 1", "拼出来的 JSON 必须能解析");
      },
    },
    {
      text: "文本增量也正确累积",
      async test(ctx) {
        const mod = await ctx.load<{
          ToolCallAccumulator: new () => {
            addDelta: (d: unknown) => void;
            snapshot: () => { text: string };
          };
        }>("zone-2/z2-n3/stream-tools.ts");
        const acc = new mod.ToolCallAccumulator();
        acc.addDelta({ content: "你" });
        acc.addDelta({ content: "好" });
        acc.addDelta({ content: null });
        expect.equal(acc.snapshot().text, "你好", "content 增量要拼起来，null 要忽略");
      },
    },
    {
      text: "从真实 SSE 流里读出工具调用（端到端）",
      async test(ctx) {
        const { streamWithTools } = await ctx.load<{
          streamWithTools: (o: unknown) => Promise<{ text: string; toolCalls: { name: string; arguments: string }[] }>;
        }>("zone-2/z2-n3/stream-tools.ts");

        await ctx.mockLlm(async (baseUrl) => {
          const out = await streamWithTools({
            baseUrl,
            messages: [{ role: "user", content: "查一下用户表" }],
            tools: [
              {
                type: "function",
                function: { name: "run_sql", description: "执行 SQL", parameters: { type: "object", properties: {} } },
              },
            ],
          });
          expect.equal(out.toolCalls.length, 1, "应该从流里解析出 1 个工具调用");
          expect.equal(out.toolCalls[0]!.name, "run_sql", "工具名要解析对");
          const args = JSON.parse(out.toolCalls[0]!.arguments) as { sql?: string };
          expect.ok(typeof args.sql === "string" && args.sql.length > 0, "拼出来的参数里应该有 sql");
        });
      },
    },
    {
      text: "流式文本回答也走得通",
      async test(ctx) {
        const { streamWithTools } = await ctx.load<{
          streamWithTools: (o: unknown) => Promise<{ text: string }>;
        }>("zone-2/z2-n3/stream-tools.ts");
        await ctx.mockLlm(async (baseUrl) => {
          const out = await streamWithTools({
            baseUrl,
            messages: [{ role: "user", content: "随便说句话" }],
          });
          expect.ok(out.text.length > 0, "不带 tools 时应有纯文本流式输出");
        });
      },
    },
  ],
};

const z2boss: CheckDefinition = {
  id: "z2-boss",
  node: "agent/z2/z2-boss",
  zone: 2,
  kind: "boss",
  xp: 150,
  title: "BOSS：能查库并返回结构化结果的 Agent 端点",
  brief:
    "JD 里最典型的一道题。Agent 自己决定查什么 SQL、拿到真实行、用结构化的形式回答。重点不是让流程跑通，而是 SQL 安全边界——写操作、多语句、注释拼接都必须拦住。",
  files: ["zone-2/z2-boss/ask-endpoint.ts"],
  hints: [
    "别只检查是否以 select 开头。`SELECT 1; DROP TABLE users` 也以 select 开头。",
    "白名单式判断：必须以 select/with 开头，且不含 insert/update/delete/drop 等关键字，且不含分号和注释。",
    "行数上限要真的截断，`SELECT *` 之后 slice 一下，不要让它全部进内存。",
  ],
  goals: [
    {
      text: "validateSql 拦住所有写操作与多语句",
      async test(ctx) {
        const { validateSql } = await ctx.load<{
          validateSql: (s: string) => { ok: boolean; reason?: string };
        }>("zone-2/z2-boss/ask-endpoint.ts");

        const mustReject = [
          "DELETE FROM users",
          "UPDATE users SET active = 0",
          "INSERT INTO users (name) VALUES ('x')",
          "DROP TABLE users",
          "SELECT 1; DROP TABLE users",
          "SELECT 1; DELETE FROM users",
          "select * from users -- 注释藏东西",
          "PRAGMA table_info(users)",
          "create table evil (x)",
        ];
        for (const sql of mustReject) {
          const r = validateSql(sql);
          expect.ok(!r.ok, `这条必须被拒绝：${sql}\n    实际放行了 —— 这是真实的安全漏洞，不是风格问题。`);
        }

        const mustAllow = ["SELECT * FROM users", "select count(*) from users where active = 1", "WITH t AS (SELECT 1) SELECT * FROM t"];
        for (const sql of mustAllow) {
          const r = validateSql(sql);
          expect.ok(r.ok, `这条应该被允许：${sql}\n    理由：${r.ok ? "" : r.reason}`);
        }
      },
    },
    {
      text: "真的查到数据（种子库 5 个用户）",
      async test(ctx) {
        const mod = await ctx.load<{
          createSeedDb: () => unknown;
          runQuery: (db: unknown, sql: string) => { rows: unknown[]; rowCount: number };
        }>("zone-2/z2-boss/ask-endpoint.ts");
        const db = mod.createSeedDb();
        const all = mod.runQuery(db, "SELECT * FROM users");
        expect.equal(all.rowCount, 5, "种子库应该有 5 个用户");
      },
    },
    {
      text: "行数上限生效（SELECT * 不会全量返回）",
      async test(ctx) {
        const mod = await ctx.load<{
          createSeedDb: () => unknown;
          runQuery: (db: unknown, sql: string) => { rows: unknown[]; truncated: boolean };
          MAX_ROWS: number;
        }>("zone-2/z2-boss/ask-endpoint.ts");
        const db = mod.createSeedDb();
        // 造一个超过上限的结果集
        const out = mod.runQuery(
          db,
          `SELECT u1.id FROM users u1, users u2, users u3, users u4`,
        );
        expect.ok(out.truncated, "结果超过 MAX_ROWS 时要标记 truncated");
        expect.equal(out.rows.length, mod.MAX_ROWS, `最多只返回 ${mod.MAX_ROWS} 行`);
      },
    },
    {
      text: "POST /api/ask 端到端：Agent 自己查库并结构化返回",
      async test(ctx) {
        const mod = await ctx.load<{
          createSeedDb: () => unknown;
          createAskHandler: (o: unknown) => unknown;
        }>("zone-2/z2-boss/ask-endpoint.ts");
        const db = mod.createSeedDb();

        await ctx.mockLlm(async (baseUrl) => {
          const handler = mod.createAskHandler({ db, baseUrl, model: "mock-cheap" });
          await ctx.serve(handler, async (srvUrl) => {
            const res = await fetch(`${srvUrl}/api/ask`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ question: "有多少活跃用户？" }),
            });
            const text = await res.text();
            expect.status(res, 200, text, "正常提问应该 200");
            const body = JSON.parse(text) as {
              answer?: string;
              sql?: string | null;
              rows?: unknown[];
              rowCount?: number;
            };
            expect.ok(typeof body.sql === "string" && body.sql.length > 0, "响应里要带 Agent 实际用的 SQL");
            expect.ok(Array.isArray(body.rows), "rows 必须是数组");
            expect.equal(typeof body.rowCount, "number", "rowCount 必须是数字");
            expect.ok(typeof body.answer === "string" && body.answer.length > 0, "answer 不能为空");
          });
        });
      },
    },
    {
      text: "question 缺失时返回 400",
      async test(ctx) {
        const mod = await ctx.load<{
          createSeedDb: () => unknown;
          createAskHandler: (o: unknown) => unknown;
        }>("zone-2/z2-boss/ask-endpoint.ts");
        const db = mod.createSeedDb();
        await ctx.mockLlm(async (baseUrl) => {
          const handler = mod.createAskHandler({ db, baseUrl });
          await ctx.serve(handler, async (srvUrl) => {
            const res = await fetch(`${srvUrl}/api/ask`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ nope: 1 }),
            });
            const text = await res.text();
            expect.equal(res.status, 400, `缺 question 要 400，实际 ${res.status}：${text.slice(0, 150)}`);
          });
        });
      },
    },
  ],
};

export const defs: CheckDefinition[] = [z2n1, z2n2, z2n3, z2boss];
