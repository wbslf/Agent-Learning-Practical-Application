import { expect, type CheckDefinition } from "../lib/checker.ts";

const z1n1: CheckDefinition = {
  id: "z1-n1",
  node: "agent/z1/z1-n1",
  zone: 1,
  kind: "exercise",
  xp: 50,
  title: "手写 JSON HTTP 服务（不引框架）",
  brief:
    "用 node:http 起一个服务，实现 /health、/echo、404 三条路由。重点不是路由本身，而是「请求体是流、错误要转成状态码」这两件事。",
  files: ["zone-1/z1-n1/server.ts"],
  hints: [
    "req 是 Readable，`for await (const chunk of req)` 就能读完，别用 req.on('data') 再自己拼，那样容易漏掉 end。",
    "content-length 要按 Buffer.byteLength 算，不是字符串 length——中文一个字 3 字节。",
    "JSON.parse 抛错时要 catch 成 400，不能让它冒到 uncaughtException。",
  ],
  goals: [
    {
      text: "导出 handler(req, res)，是个函数",
      async test(ctx) {
        const mod = await ctx.load<{ handler?: unknown }>("zone-1/z1-n1/server.ts");
        expect.ok(typeof mod.handler === "function", "server.ts 要 export 一个 handler(req, res) 函数");
      },
    },
    {
      text: "GET /health 返回 200 且 body.ok === true",
      async test(ctx) {
        const { handler } = await ctx.load<{ handler: never }>("zone-1/z1-n1/server.ts");
        await ctx.serve(handler, async (baseUrl) => {
          const res = await fetch(`${baseUrl}/health`);
          const body = await res.text();
          expect.status(res, 200, body, "GET /health 应该返回 200");
          const parsed = JSON.parse(body) as { ok?: unknown; uptime?: unknown };
          expect.equal(parsed.ok, true, "/health 的 body 里 ok 必须是 true");
          expect.ok(typeof parsed.uptime === "number", "/health 要带上 uptime（数字，秒）");
        });
      },
    },
    {
      text: "POST /echo 原样回显 JSON，并给出字节数",
      async test(ctx) {
        const { handler } = await ctx.load<{ handler: never }>("zone-1/z1-n1/server.ts");
        await ctx.serve(handler, async (baseUrl) => {
          const payload = { name: "阿罗", tags: ["a", "b"], nested: { deep: 1 } };
          const res = await fetch(`${baseUrl}/echo`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          const text = await res.text();
          expect.status(res, 200, text, "合法 JSON 的 POST /echo 应该返回 200");
          const body = JSON.parse(text) as { echo?: unknown; receivedBytes?: unknown };
          expect.deepEqual(body.echo, payload, "/echo 要把请求体原样放进 echo 字段");
          expect.equal(
            body.receivedBytes,
            Buffer.byteLength(JSON.stringify(payload)),
            "receivedBytes 必须是**字节数**（Buffer.byteLength），不是字符数",
          );
        });
      },
    },
    {
      text: "POST /echo 收到非 JSON 时返回 400 而不是崩掉",
      async test(ctx) {
        const { handler } = await ctx.load<{ handler: never }>("zone-1/z1-n1/server.ts");
        await ctx.serve(handler, async (baseUrl) => {
          const res = await fetch(`${baseUrl}/echo`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "this-is-not-json{",
          });
          const text = await res.text();
          expect.status(res, 400, text, "坏 JSON 必须是 400，不能 500、更不能进程崩");
          const body = JSON.parse(text) as { error?: { message?: string } };
          expect.ok(typeof body.error?.message === "string", "400 的响应体要有 error.message");
        });
      },
    },
    {
      text: "未知路由返回 404 且是 JSON",
      async test(ctx) {
        const { handler } = await ctx.load<{ handler: never }>("zone-1/z1-n1/server.ts");
        await ctx.serve(handler, async (baseUrl) => {
          const res = await fetch(`${baseUrl}/does-not-exist`);
          const text = await res.text();
          expect.status(res, 404, text, "未知路由要返回 404");
          expect.ok(
            (res.headers.get("content-type") ?? "").includes("application/json"),
            "404 也要返回 JSON，content-type 里应有 application/json —— 前端不该突然收到 HTML 错误页",
          );
        });
      },
    },
    {
      text: "GET /echo（方法不对）不能当成合法请求",
      async test(ctx) {
        const { handler } = await ctx.load<{ handler: never }>("zone-1/z1-n1/server.ts");
        await ctx.serve(handler, async (baseUrl) => {
          const res = await fetch(`${baseUrl}/echo`);
          const text = await res.text();
          expect.ok(res.status === 404 || res.status === 405, `GET /echo 应该 404 或 405，实际 ${res.status}`);
        });
      },
    },
  ],
};

const z1n2: CheckDefinition = {
  id: "z1-n2",
  node: "agent/z1/z1-n2",
  zone: 1,
  kind: "exercise",
  xp: 50,
  title: "手写 SSE 流式输出",
  brief:
    "把一段文字逐块吐给客户端。要满足三件事：首块够快、格式是 `data: {...}\\n\\n`、最后有 `data: [DONE]`。",
  files: ["zone-1/z1-n2/sse.ts"],
  hints: [
    "写完 header 立刻 `res.write(': ping\\n\\n')`，能立刻触发 flush，客户端才不会等。",
    "每条消息必须以**两个**换行结尾（`\\n\\n`），一个换行会被客户端当成半条消息。",
    "每个 chunk 写完要检查 `res.writableEnded`，否则客户端断开后会 ERR_STREAM_WRITE_AFTER_END。",
  ],
  goals: [
    {
      text: "导出 streamWords(res, words, opts)",
      async test(ctx) {
        const mod = await ctx.load<{ streamWords?: unknown }>("zone-1/z1-n2/sse.ts");
        expect.ok(typeof mod.streamWords === "function", "sse.ts 要 export streamWords");
      },
    },
    {
      text: "逐块输出、每块是 data: JSON 且包含 delta",
      async test(ctx) {
        const { streamWords } = await ctx.load<{ streamWords: never }>("zone-1/z1-n2/sse.ts");
        await ctx.serve(
          (req, res) => streamWords(res, ["你", "好", "世界"], { delayMs: 5 }),
          async (baseUrl) => {
            const res = await fetch(`${baseUrl}/`);
            const text = await res.text();
            const lines = text.split("\n").filter((l) => l.startsWith("data: "));
            const payloads = lines
              .map((l) => l.slice(6))
              .filter((p) => p !== "[DONE]")
              .map((p) => JSON.parse(p) as { delta?: string });
            const joined = payloads.map((p) => p.delta ?? "").join("");
            expect.equal(joined, "你好世界", "把所有 delta 拼起来必须等于原文字");
            expect.ok(payloads.length >= 3, `应该逐个词发（至少 3 块），实际 ${payloads.length} 块 —— 别一次性全写完`);
          },
        );
      },
    },
    {
      text: "以 data: [DONE] 收尾",
      async test(ctx) {
        const { streamWords } = await ctx.load<{ streamWords: never }>("zone-1/z1-n2/sse.ts");
        await ctx.serve(
          (req, res) => streamWords(res, ["a", "b"], { delayMs: 1 }),
          async (baseUrl) => {
            const res = await fetch(`${baseUrl}/`);
            const text = await res.text();
            expect.ok(text.trimEnd().endsWith("data: [DONE]"), "最后一行必须是 data: [DONE]");
          },
        );
      },
    },
    {
      text: "响应头是 text/event-stream",
      async test(ctx) {
        const { streamWords } = await ctx.load<{ streamWords: never }>("zone-1/z1-n2/sse.ts");
        await ctx.serve(
          (req, res) => streamWords(res, ["x"], { delayMs: 1 }),
          async (baseUrl) => {
            const res = await fetch(`${baseUrl}/`);
            await res.text();
            expect.match(
              res.headers.get("content-type") ?? "",
              /text\/event-stream/,
              "content-type 必须是 text/event-stream，否则浏览器不会按 SSE 处理",
            );
          },
        );
      },
    },
    {
      text: "首块在 300ms 内到达（不能先攒 buffer）",
      async test(ctx) {
        const { streamWords } = await ctx.load<{ streamWords: never }>("zone-1/z1-n2/sse.ts");
        await ctx.serve(
          // 20 个词，每词间隔 100ms：如果要等全部生成完才发，首块会超过 1 秒
          (req, res) => streamWords(res, Array.from({ length: 20 }, (_, i) => `w${i}`), { delayMs: 100 }),
          async (baseUrl) => {
            const started = Date.now();
            const res = await fetch(`${baseUrl}/`);
            const reader = res.body!.getReader();
            const first = await reader.read();
            const elapsed = Date.now() - started;
            expect.ok(first.value !== undefined, "应该至少收到一块数据");
            expect.ok(
              elapsed < 300,
              `首块用了 ${elapsed}ms，超过 300ms。说明你在把全部内容一次写完再 flush —— 流式就没有意义了。`,
            );
            await reader.cancel();
          },
        );
      },
    },
  ],
};

const z1n3: CheckDefinition = {
  id: "z1-n3",
  node: "agent/z1/z1-n3",
  zone: 1,
  kind: "exercise",
  xp: 60,
  title: "不用 SDK，手写 LLM 调用（含重试与超时）",
  brief:
    "自己拼 HTTP 请求调 /chat/completions。验收会用本地 mock 端点，所以不需要任何 key。重点是错误处理：限流要退避重试，超时要抛得干净。",
  files: ["zone-1/z1-n3/llm-client.ts"],
  hints: [
    "别 import openai —— 验收会检查你的源码里没有它。",
    "端点用 `${baseUrl}/chat/completions`，baseUrl 已经带了 `/v1`。",
    "429 会带 retry-after 头，读它比盲目指数退避更快；但要给个上限，别睡一小时。",
    "AbortController + setTimeout 是最简超时实现，记得在 finally 里 clearTimeout。",
  ],
  goals: [
    {
      text: "源码里没有引入 openai / @anthropic 等 SDK",
      async test(ctx) {
        const src = ctx.read("zone-1/z1-n3/llm-client.ts");
        expect.ok(src !== null, "找不到 zone-1/z1-n3/llm-client.ts");
        // 先剥掉注释再匹配。否则注释里写一句"别 import openai"就会被误判成违规。
        // 这类"正则撞上说明文字"的误报，害处是让人去改错地方。
        const code = (src as string)
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/^\s*\/\/.*$/gm, "");
        const imports = [...code.matchAll(/^\s*(?:import|export)[^;]*?from\s+["']([^"']+)["']/gm)].map(
          (m) => m[1] ?? "",
        );
        const requires = [...code.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? "");
        const banned = [...imports, ...requires].filter(
          (id) => id === "openai" || id.startsWith("openai/") || id.includes("@anthropic") || id.includes("langchain"),
        );
        expect.ok(
          banned.length === 0,
          `这个考点就是要你手写请求，别 import SDK。检测到：${banned.join(", ")}\n    如果这是误判（比如只写在注释里），把那段文字改成不含包名的说法。`,
        );
      },
    },
    {
      text: "一次正常调用能拿到文本",
      async test(ctx) {
        const { chatOnce } = await ctx.load<{ chatOnce: never }>("zone-1/z1-n3/llm-client.ts");
        await ctx.mockLlm(async (baseUrl) => {
          const out = await chatOnce({
            baseUrl,
            model: "mock-cheap",
            messages: [{ role: "user", content: "你好" }],
          });
          expect.ok(out && typeof out.text === "string", "chatOnce 要返回 { text: string }");
          expect.ok((out as { text: string }).text.length > 0, "返回的 text 不能是空字符串");
        });
      },
    },
    {
      text: "带着 messages 和 model 真的发出去了（mock 收到的 body 正确）",
      async test(ctx) {
        const { chatOnce } = await ctx.load<{ chatOnce: never }>("zone-1/z1-n3/llm-client.ts");
        // 用一个会检查请求体的假服务替代 mock，专门验协议
        await ctx.serve(
          (req, res) => {
            void (async () => {
              const chunks: Buffer[] = [];
              for await (const c of req) chunks.push(c as Buffer);
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
                model?: string;
                messages?: unknown[];
              };
              const problems: string[] = [];
              if (!body.model) problems.push("缺 model");
              if (!Array.isArray(body.messages) || body.messages.length === 0) problems.push("缺 messages");
              if (problems.length > 0) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { message: "协议不对：" + problems.join("、") } }));
                return;
              }
              res.writeHead(200, { "content-type": "application/json" });
              res.end(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
            })();
          },
          async (baseUrl) => {
            const out = await chatOnce({
              baseUrl,
              model: "probe-model",
              messages: [{ role: "system", content: "s" }, { role: "user", content: "u" }],
            });
            expect.equal((out as { text: string }).text, "ok", "请求体不合规时服务端会 400，说明拼错了");
          },
        );
      },
    },
    {
      text: "遇到 429 会重试，最终成功",
      async test(ctx) {
        const { chatOnce } = await ctx.load<{ chatOnce: never }>("zone-1/z1-n3/llm-client.ts");
        let calls = 0;
        await ctx.serve(
          (req, res) => {
            calls += 1;
            if (calls <= 2) {
              res.writeHead(429, { "content-type": "application/json", "retry-after": "0" });
              res.end(JSON.stringify({ error: { message: "rate limited" } }));
              return;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ choices: [{ message: { content: "success-after-retry" } }] }));
          },
          async (baseUrl) => {
            const out = await chatOnce({
              baseUrl,
              model: "m",
              messages: [{ role: "user", content: "hi" }],
              maxRetries: 3,
            });
            expect.equal((out as { text: string }).text, "success-after-retry", "前两次 429 后应该重试成功");
            expect.ok(calls === 3, `应该共请求 3 次，实际 ${calls} 次 —— 检查重试次数是否被 maxRetries 正确控制`);
          },
        );
      },
    },
    {
      text: "超时会抛错误，且 message 里提到 timeout",
      async test(ctx) {
        const { chatOnce } = await ctx.load<{ chatOnce: never }>("zone-1/z1-n3/llm-client.ts");
        await ctx.serve(
          () => {
            /* 故意不响应，让客户端超时 */
          },
          async (baseUrl) => {
            let caught: Error | null = null;
            try {
              await chatOnce({
                baseUrl,
                model: "m",
                messages: [{ role: "user", content: "hi" }],
                timeoutMs: 300,
                maxRetries: 0,
              });
            } catch (e) {
              caught = e as Error;
            }
            expect.ok(caught !== null, "服务端不响应时必须抛错，不能挂住");
            expect.match(caught!.message.toLowerCase(), /timeout|超时/, "错误信息里要能看出是超时（含 timeout 或 超时）");
          },
        );
      },
    },
  ],
};

const z1n4: CheckDefinition = {
  id: "z1-n4",
  node: "agent/z1/z1-n4",
  zone: 1,
  kind: "exercise",
  xp: 50,
  title: "配置与密钥边界",
  brief:
    "把配置从环境变量读进来，做校验和默认值；并且保证任何日志/serialize 都不会把 key 带出去。这条是真实事故的高发区。",
  files: ["zone-1/z1-n4/config.ts"],
  hints: [
    "校验 PORT 时用 Number.isInteger，注意 Number('') === 0 这个坑。",
    "maskedKey 只露头 3 位和尾 4 位，中间用 …；key 太短就整个打码。",
    "sanitize 要递归，因为密钥可能藏在嵌套对象里。",
  ],
  goals: [
    {
      text: "缺省值正确（baseUrl / model / port）",
      async test(ctx) {
        const { loadConfig } = await ctx.load<{ loadConfig: (e: Record<string, string | undefined>) => unknown }>(
          "zone-1/z1-n4/config.ts",
        );
        const cfg = loadConfig({}) as { baseUrl: string; model: string; port: number };
        expect.equal(cfg.baseUrl, "http://127.0.0.1:11434/v1", "没有 LLM_BASE_URL 时要用本地默认地址");
        expect.ok(typeof cfg.model === "string" && cfg.model.length > 0, "model 要有非空默认值");
        expect.equal(cfg.port, 3000, "没有 PORT 时回落 3000");
      },
    },
    {
      text: "非法 PORT 静默回落，不抛错",
      async test(ctx) {
        const { loadConfig } = await ctx.load<{ loadConfig: (e: Record<string, string | undefined>) => unknown }>(
          "zone-1/z1-n4/config.ts",
        );
        for (const bad of ["abc", "0", "-1", "99999", "3100.5", "", "  "]) {
          const cfg = loadConfig({ PORT: bad }) as { port: number };
          expect.equal(cfg.port, 3000, `PORT=${JSON.stringify(bad)} 应该回落到 3000，而不是报错或把它当地址用`);
        }
      },
    },
    {
      text: "合法 PORT 会被采用",
      async test(ctx) {
        const { loadConfig } = await ctx.load<{ loadConfig: (e: Record<string, string | undefined>) => unknown }>(
          "zone-1/z1-n4/config.ts",
        );
        expect.equal((loadConfig({ PORT: "3100" }) as { port: number }).port, 3100, "PORT=3100 应该被采纳");
      },
    },
    {
      text: "config 对象里不存在明文 key 字段",
      async test(ctx) {
        const { loadConfig } = await ctx.load<{ loadConfig: (e: Record<string, string | undefined>) => unknown }>(
          "zone-1/z1-n4/config.ts",
        );
        const secret = "sk-super-secret-value-1234567890";
        const cfg = loadConfig({ LLM_API_KEY: secret }) as Record<string, unknown>;
        const serialized = JSON.stringify(cfg);
        expect.ok(
          !serialized.includes(secret),
          `config 序列化后不应包含明文 key。实际包含 —— 说明你把 key 原样放进了返回对象。\n    排查：只保留 hasApiKey 和 maskedKey，别把原文挂上去。`,
        );
        expect.equal(cfg.hasApiKey, true, "有 key 时 hasApiKey 必须是 true");
        expect.ok(
          typeof cfg.maskedKey === "string" && (cfg.maskedKey as string).includes("…"),
          "maskedKey 应该是脱敏形式（含 …）",
        );
      },
    },
    {
      text: "sanitize 递归脱敏，且不误伤普通字段",
      async test(ctx) {
        const { sanitize } = await ctx.load<{ sanitize: (o: unknown) => unknown }>("zone-1/z1-n4/config.ts");
        const input = {
          user: "阿罗",
          count: 3,
          nested: { apiKey: "sk-abc", note: "保留我" },
          list: [{ password: "p@ss" }],
          headers: { authorization: "Bearer xx" },
        };
        const out = sanitize(input) as typeof input;
        expect.equal(out.user, "阿罗", "普通字符串字段不能被改");
        expect.equal(out.count, 3, "数字字段不能被改");
        expect.equal(out.nested.apiKey, "***", "嵌套对象里的 apiKey 要被打码");
        expect.equal(out.nested.note, "保留我", "同一层里的非密钥字段要保留");
        expect.equal(out.list[0]!.password, "***", "数组里的对象也要递归处理");
        expect.equal(out.headers.authorization, "***", "authorization 头要被打码");
      },
    },
  ],
};

const z1boss: CheckDefinition = {
  id: "z1-boss",
  node: "agent/z1/z1-boss",
  zone: 1,
  kind: "boss",
  xp: 120,
  title: "BOSS：带流式输出的 LLM 代理端点",
  brief:
    "把前面四个考点拼起来：一个 /api/chat 端点，接收 messages，转发给上游 LLM，把结果以 SSE 流式返回给浏览器。要处理上游报错、客户端断开、超时。这是真实项目里第一个会写的端点。",
  files: ["zone-1/z1-boss/proxy.ts"],
  hints: [
    "上游是流的时候，不要 await 整个 response 再转发 —— 那样流式就没了。要 pipe 或逐块转发。",
    "上游返回非 2xx 时，不能直接把它的错误体透出给你自己的客户端（里面可能含内部信息），要包一层。",
    "客户端断开（req.on('close')）时要把上游请求也 abort 掉，否则会漏连接。",
  ],
  goals: [
    {
      text: "导出 createChatProxy(opts) 返回 handler",
      async test(ctx) {
        const mod = await ctx.load<{ createChatProxy?: unknown }>("zone-1/z1-boss/proxy.ts");
        expect.ok(typeof mod.createChatProxy === "function", "proxy.ts 要 export createChatProxy(opts)");
        const h = (mod.createChatProxy as (o: unknown) => unknown)({ baseUrl: "http://127.0.0.1:1/v1" });
        expect.ok(typeof h === "function", "createChatProxy 要返回一个 (req, res) handler");
      },
    },
    {
      text: "正常路径：SSE 流式转发，且客户端能拼回原文",
      async test(ctx) {
        const { createChatProxy } = await ctx.load<{
          createChatProxy: (o: { baseUrl: string; apiKey?: string; model?: string }) => never;
        }>("zone-1/z1-boss/proxy.ts");

        await ctx.mockLlm(async (llmUrl) => {
          const handler = createChatProxy({ baseUrl: llmUrl, model: "mock-cheap" });
          await ctx.serve(handler, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/chat`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ messages: [{ role: "user", content: "讲个短句" }] }),
            });
            const text = await res.text();
            expect.status(res, 200, text, "正常请求应该 200");
            expect.match(res.headers.get("content-type") ?? "", /text\/event-stream/, "代理出去也必须是 SSE");
            const deltas = text
              .split("\n")
              .filter((l) => l.startsWith("data: "))
              .map((l) => l.slice(6))
              .filter((p) => p !== "[DONE]")
              .map((p) => {
                try {
                  return (JSON.parse(p) as { delta?: string }).delta ?? "";
                } catch {
                  return "";
                }
              })
              .join("");
            expect.ok(deltas.length > 0, "客户端应该能拼出非空文本 —— 说明你真的把流转发出来了");
            expect.ok(text.includes("[DONE]"), "转发结束要带 [DONE]");
          });
        });
      },
    },
    {
      text: "上游 429 时返回 429，且不把上游原始错误体照抄出去",
      async test(ctx) {
        const { createChatProxy } = await ctx.load<{
          createChatProxy: (o: { baseUrl: string }) => never;
        }>("zone-1/z1-boss/proxy.ts");

        await ctx.serve(
          (req, res) => {
            res.writeHead(429, { "content-type": "application/json" });
            res.end(JSON.stringify({ error: { message: "上游内部细节 INTERNAL_KEY_abc123" } }));
          },
          async (upstreamUrl) => {
            const handler = createChatProxy({ baseUrl: upstreamUrl });
            await ctx.serve(handler, async (baseUrl) => {
              const res = await fetch(`${baseUrl}/api/chat`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }),
              });
              const text = await res.text();
              expect.status(res, 429, text, "上游 429 时要如实告诉客户端限流了");
              expect.ok(
                !text.includes("INTERNAL_KEY_abc123"),
                "不能把上游的原始错误信息透传给客户端 —— 那可能含内部信息。要自己写一句人话。",
              );
            });
          },
        );
      },
    },
    {
      text: "请求体缺 messages 时返回 400",
      async test(ctx) {
        const { createChatProxy } = await ctx.load<{
          createChatProxy: (o: { baseUrl: string }) => never;
        }>("zone-1/z1-boss/proxy.ts");

        await ctx.mockLlm(async (llmUrl) => {
          const handler = createChatProxy({ baseUrl: llmUrl });
          await ctx.serve(handler, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/chat`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ nope: true }),
            });
            const text = await res.text();
            expect.equal(res.status, 400, `请求体缺 messages 应该 400，实际 ${res.status}。响应体：${text.slice(0, 200)}`);
          });
        });
      },
    },
  ],
};

export const defs: CheckDefinition[] = [z1n1, z1n2, z1n3, z1n4, z1boss];
