import { expect, type CheckDefinition } from "../lib/checker.ts";

const SAMPLE = [
  "Node.js 的事件循环分六个阶段：timers、pending callbacks、idle/prepare、poll、check、close callbacks。",
  "process.nextTick 的回调在当前操作完成后、进入下一阶段前执行，它比 Promise 的微任务优先级更高。",
  "setImmediate 在 check 阶段执行，而 setTimeout(fn, 0) 至少在 timers 阶段，两者顺序在 I/O 回调里不确定。",
  "异步函数里忘了 await，错误不会抛出到调用方，而是变成一个未处理的 rejection，进程可能悄悄崩掉。",
  "SSE 使用 text/event-stream 类型，每条消息以两个换行分隔，客户端断线后浏览器会自动重连。",
].join("\n\n");

const z3n1: CheckDefinition = {
  id: "z3-n1",
  node: "agent/z3/z3-n1",
  zone: 3,
  kind: "exercise",
  xp: 60,
  title: "切块：把文档切成能检索的最小单元",
  brief:
    "RAG 效果差，一半原因在切块。要按句子边界切、支持重叠、带偏移量。中文句号也是句子边界——只按空行切会切出整段超长块。",
  files: ["zone-3/z3-n1/chunker.ts"],
  hints: [
    "先按句末标点切成句子，再贪心装块，比按固定长度硬切好得多。",
    "overlap 的作用是让跨块的句子两边都能被召回，一般取块长的 10~20%。",
    "startIndex/endIndex 要指向**原文字符位置**，这是后面做引用跳转的基础。",
  ],
  goals: [
    {
      text: "基本切块：每块不超过 maxChars，且内容来自原文",
      async test(ctx) {
        const { chunkText } = await ctx.load<{
          chunkText: (t: string, o?: unknown) => { text: string; startIndex: number; endIndex: number }[];
        }>("zone-3/z3-n1/chunker.ts");
        const chunks = chunkText(SAMPLE, { maxChars: 120, overlap: 20 });
        expect.ok(chunks.length >= 2, `120 字的块切一段 200 字以上的文本，应该切成多块，实际 ${chunks.length} 块`);
        for (const c of chunks) {
          expect.ok(c.text.length <= 120, `每块不能超过 120 字，实际有一块 ${c.text.length} 字`);
          expect.ok(SAMPLE.includes(c.text), "每块内容必须来自原文，不能有你加上去的东西");
        }
      },
    },
    {
      text: "偏移量能精确切回原文",
      async test(ctx) {
        const { chunkText } = await ctx.load<{
          chunkText: (t: string, o?: unknown) => { text: string; startIndex: number; endIndex: number }[];
        }>("zone-3/z3-n1/chunker.ts");
        const chunks = chunkText(SAMPLE, { maxChars: 100, overlap: 10 });
        for (const c of chunks) {
          const slice = SAMPLE.slice(c.startIndex, c.endIndex);
          expect.equal(slice, c.text, `用 startIndex/endIndex 从原文切片必须等于 chunk.text。\n    实际切出来：${JSON.stringify(slice.slice(0, 60))}`);
        }
      },
    },
    {
      text: "从句子边界切，不从词中间截断",
      async test(ctx) {
        const { chunkText } = await ctx.load<{
          chunkText: (t: string, o?: unknown) => { text: string }[];
        }>("zone-3/z3-n1/chunker.ts");
        const chunks = chunkText(SAMPLE, { maxChars: 120, overlap: 0 });
        // 除了最后一块，其它块都应该以句末标点收尾
        for (let i = 0; i < chunks.length - 1; i++) {
          const body = (chunks[i]!.text ?? "").trimEnd();
          expect.match(
            body.slice(-1),
            /[。！？!?；;…]/,
            `第 ${i + 1} 块结尾是「${body.slice(-12)}」，不是句末标点 —— 说明你按固定长度硬切了，会切碎句子。`,
          );
        }
      },
    },
    {
      text: "overlap 真的产生了重叠内容",
      async test(ctx) {
        const { chunkText } = await ctx.load<{
          chunkText: (t: string, o?: unknown) => { text: string }[];
        }>("zone-3/z3-n1/chunker.ts");
        const withOv = chunkText(SAMPLE, { maxChars: 100, overlap: 30 });
        expect.ok(withOv.length >= 2, "这段文本应该切成多块");
        const a = withOv[0]!.text;
        const b = withOv[1]!.text;
        const tailA = a.slice(-15);
        const headB = b.slice(0, 60);
        expect.ok(
          headB.includes(tailA) || tailA.includes(headB.slice(0, 10)),
          `overlap=30 时，第二块开头应该和第一块结尾有重叠。\n    第一块结尾：${JSON.stringify(a.slice(-20))}\n    第二块开头：${JSON.stringify(b.slice(0, 30))}`,
        );
      },
    },
    {
      text: "空文本不产生 chunk，单句超长也不会死循环",
      async test(ctx) {
        const { chunkText } = await ctx.load<{
          chunkText: (t: string, o?: unknown) => { text: string }[];
        }>("zone-3/z3-n1/chunker.ts");
        expect.deepEqual(chunkText("", {}), [], "空字符串应该返回空数组");
        expect.deepEqual(chunkText("   \n\n  ", {}), [], "纯空白也应该返回空数组");

        const long = "一".repeat(500);
        const out = chunkText(long, { maxChars: 100, overlap: 10 });
        expect.ok(out.length > 0, "超长单句也必须能切出来，不能返回空");
        expect.ok(
          out.every((c) => c.text.length <= 100),
          "每块仍不能超过 maxChars",
        );
      },
    },
  ],
};

const z3n2: CheckDefinition = {
  id: "z3-n2",
  node: "agent/z3/z3-n2",
  zone: 3,
  kind: "exercise",
  xp: 60,
  title: "向量化与余弦相似度检索",
  brief:
    "用可复现的本地向量化（字符 n-gram 哈希）理解检索的排序本质。要知道为什么必须归一化，以及归一化后点积就等于余弦。",
  files: ["zone-3/z3-n2/vector-store.ts"],
  hints: [
    "向量必须做 L2 归一化，否则长文本因为模长大而天然得分高。",
    "归一化后，余弦 = 点积，算起来是一次遍历，快很多。",
    "相似度要能区分「相关」和「不相关」——如果任何句子都得到 0.9，说明你的向量化没区分度。",
  ],
  goals: [
    {
      text: "embed 输出固定维度且已归一化（模长≈1）",
      async test(ctx) {
        const { embed } = await ctx.load<{ embed: (t: string, d?: number) => number[] }>(
          "zone-3/z3-n2/vector-store.ts",
        );
        const v = embed("Node.js 事件循环", 128);
        expect.equal(v.length, 128, "维度必须是传入的 dim");
        const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
        expect.ok(Math.abs(norm - 1) < 1e-6, `向量必须 L2 归一化（模长应为 1，实际 ${norm.toFixed(4)}）—— 否则长文本会天然得高分`);
      },
    },
    {
      text: "cosine 对相同文本返回 1，无关文本明显更低",
      async test(ctx) {
        const { embed, cosine } = await ctx.load<{
          embed: (t: string, d?: number) => number[];
          cosine: (a: number[], b: number[]) => number;
        }>("zone-3/z3-n2/vector-store.ts");
        const a = embed("SSE 流式输出用 text/event-stream", 256);
        const same = embed("SSE 流式输出用 text/event-stream", 256);
        const diff = embed("Python 装饰器与闭包的作用域问题", 256);
        expect.ok(Math.abs(cosine(a, same) - 1) < 1e-6, "同一句话的相似度应该是 1");
        expect.ok(cosine(a, same) > cosine(a, diff), `相关文本的相似度必须高于无关文本（${cosine(a, same).toFixed(3)} vs ${cosine(a, diff).toFixed(3)}）`);
      },
    },
    {
      text: "VectorStore 检索能命中正确的那一条",
      async test(ctx) {
        const { VectorStore } = await ctx.load<{
          VectorStore: new (d?: number) => {
            add: (id: string, text: string, meta?: Record<string, unknown>) => void;
            search: (q: string, k?: number) => { id: string; score: number }[];
            size: () => number;
          };
        }>("zone-3/z3-n2/vector-store.ts");

        const store = new VectorStore(256);
        store.add("a", "Node.js 事件循环的六个阶段与微任务执行顺序");
        store.add("b", "Python 的 GIL 让多线程无法真正并行执行 CPU 密集任务");
        store.add("c", "SSE 使用 text/event-stream 实现服务器单向推送");

        expect.equal(store.size(), 3, "size 应该反映已加入的文档数");
        const hits = store.search("事件循环 微任务", 1);
        expect.equal(hits.length, 1, "topK=1 应该只返回 1 条");
        expect.equal(hits[0]!.id, "a", `应该命中事件循环那条，实际命中了 ${hits[0]!.id}（得分 ${hits[0]!.score.toFixed(3)}）`);
      },
    },
    {
      text: "检索结果按分数从高到低排序",
      async test(ctx) {
        const { VectorStore } = await ctx.load<{
          VectorStore: new (d?: number) => {
            add: (id: string, text: string) => void;
            search: (q: string, k?: number) => { id: string; score: number }[];
          };
        }>("zone-3/z3-n2/vector-store.ts");
        const store = new VectorStore(256);
        store.add("x", "SSE 流式推送");
        store.add("y", "SSE 流式推送 text/event-stream 单向通道");
        store.add("z", "完全无关的关于烹饪的内容");
        const hits = store.search("SSE 流式推送", 3);
        for (let i = 1; i < hits.length; i++) {
          expect.ok(hits[i - 1]!.score >= hits[i]!.score, "结果必须按分数降序排列");
        }
      },
    },
    {
      text: "空查询 / 空库不会崩",
      async test(ctx) {
        const { VectorStore } = await ctx.load<{
          VectorStore: new (d?: number) => {
            add: (id: string, text: string) => void;
            search: (q: string, k?: number) => unknown[];
          };
        }>("zone-3/z3-n2/vector-store.ts");
        const empty = new VectorStore(64);
        expect.deepEqual(empty.search("随便问", 3), [], "空库检索应返回空数组，而不是抛错");

        const store = new VectorStore(64);
        store.add("a", "有内容");
        expect.ok(Array.isArray(store.search("", 3)), "空查询应返回数组，不能崩");
      },
    },
  ],
};

const z3n3: CheckDefinition = {
  id: "z3-n3",
  node: "agent/z3/z3-n3",
  zone: 3,
  kind: "exercise",
  xp: 70,
  title: "带引用的问答（没有依据就明说不知道）",
  brief:
    "RAG 最容易被糊弄的地方：答得很顺，但你分不清它是从资料里答的，还是编的。这一关要求每个回答都带引用，且检索不到时必须承认不知道。",
  files: ["zone-3/z3-n3/rag.ts"],
  hints: [
    "检索无命中时**不要**调模型 —— 那样它一定会编。直接返回 grounded:false。",
    "minScore 阈值是防幻觉的第一道闸门，宁可不答也别瞎答。",
    "模型可能引用 [99] 这种不存在的编号，要把超出范围的引用过滤掉。",
  ],
  goals: [
    {
      text: "有相关资料时返回答案 + 引用",
      async test(ctx) {
        const vs = await ctx.load<{
          VectorStore: new (d?: number) => { add: (i: string, t: string) => void };
        }>("zone-3/z3-n2/vector-store.ts");
        const { answerWithCitations } = await ctx.load<{
          answerWithCitations: (q: string, s: unknown, o: unknown) => Promise<{ answer: string; citations: { id: string }[]; grounded: boolean }>;
        }>("zone-3/z3-n3/rag.ts");

        const store = new vs.VectorStore(256);
        store.add("evt", "process.nextTick 比 Promise 微任务优先级更高，在当前操作完成后立即执行。");
        store.add("cook", "红烧肉要先焯水再炒糖色。");

        await ctx.mockLlm(async (baseUrl) => {
          const out = await answerWithCitations("nextTick 和 Promise 哪个先执行", store, { baseUrl });
          expect.equal(out.grounded, true, "有相关资料时 grounded 应该是 true");
          expect.ok(out.citations.length > 0, "应该给出引用");
          expect.equal(out.citations[0]!.id, "evt", "引用应该指向事件循环那条资料");
        });
      },
    },
    {
      text: "资料库里没有相关内容时，明确说不知道且不编造",
      async test(ctx) {
        const vs = await ctx.load<{
          VectorStore: new (d?: number) => { add: (i: string, t: string) => void };
        }>("zone-3/z3-n2/vector-store.ts");
        const { answerWithCitations } = await ctx.load<{
          answerWithCitations: (q: string, s: unknown, o: unknown) => Promise<{ answer: string; citations: unknown[]; grounded: boolean }>;
        }>("zone-3/z3-n3/rag.ts");

        const store = new vs.VectorStore(256);
        store.add("cook", "红烧肉要先焯水再炒糖色。");
        store.add("cook2", "蒸鱼要水开后上锅，八分钟关火。");

        const out = await answerWithCitations("Node.js 的 libuv 线程池默认几个线程", store, {
          // 故意给一个连不上的地址：如果实现真的去调模型了，就会超时失败
          baseUrl: "http://127.0.0.1:1/v1",
          minScore: 0.3,
        });
        expect.equal(out.grounded, false, "检索不到依据时 grounded 必须为 false");
        expect.deepEqual(out.citations, [], "不该有引用");
        expect.match(
          out.answer,
          /没有|无法|不足|不知道|未收录/,
          `应该直接说资料不足，而不是编答案。实际回答：${out.answer.slice(0, 80)}`,
        );
      },
    },
    {
      text: "超范围的引用编号被过滤",
      async test(ctx) {
        const vs = await ctx.load<{
          VectorStore: new (d?: number) => { add: (i: string, t: string) => void };
        }>("zone-3/z3-n2/vector-store.ts");
        const { answerWithCitations } = await ctx.load<{
          answerWithCitations: (q: string, s: unknown, o: unknown) => Promise<{ citations: { index: number }[] }>;
        }>("zone-3/z3-n3/rag.ts");

        const store = new vs.VectorStore(256);
        store.add("d1", "SSE 使用 text/event-stream 类型。");
        store.add("d2", "SSE 客户端会自动重连。");

        // 假模型故意引用一个不存在的 [7]
        await ctx.serve(
          (req, res) => {
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
              JSON.stringify({
                choices: [{ message: { content: "根据 [1] 和 [7]，SSE 是单向通道。" } }],
              }),
            );
          },
          async (baseUrl) => {
            const out = await answerWithCitations("SSE 是什么", store, { baseUrl });
            for (const c of out.citations) {
              expect.ok(c.index >= 1 && c.index <= 2, `引用编号 ${c.index} 超出了实际检索结果数量 —— 这是幻觉引用`);
            }
          },
        );
      },
    },
  ],
};

const z3boss: CheckDefinition = {
  id: "z3-boss",
  node: "agent/z3/z3-boss",
  zone: 3,
  kind: "boss",
  xp: 150,
  title: "BOSS：可溯源的文档问答系统",
  brief:
    "把切块、向量化、检索、带引用回答串成一条链。核心红线：每条引用都能用 startIndex/endIndex 精确切回原文——说不清出处就等于没说。另外纯向量检索会漏精确术语，要融合关键词。",
  files: ["zone-3/z3-boss/kb.ts"],
  hints: [
    "混合检索：向量分 × 0.7 + 关键词命中率 × 0.3，比单用任何一种都稳。",
    "citation 必须带 docId 和偏移量，这样才能在原文档里高亮那一段。",
    "把 chunks 存下来，别只存向量 —— 回答阶段要拿原文去切片验证。",
  ],
  goals: [
    {
      text: "建库后 stats 正确（文档数与块数）",
      async test(ctx) {
        const { createKnowledgeBase } = await ctx.load<{
          createKnowledgeBase: (docs: { id: string; title: string; content: string }[]) => {
            stats: () => { docs: number; chunks: number };
          };
        }>("zone-3/z3-boss/kb.ts");
        const kb = createKnowledgeBase([
          { id: "d1", title: "事件循环", content: SAMPLE },
          { id: "d2", title: "短文档", content: "这是一小段文字。" },
        ]);
        const s = kb.stats();
        expect.equal(s.docs, 2, "文档数应该是 2");
        expect.ok(s.chunks >= 3, `两块文档至少切成 3 块，实际 ${s.chunks}`);
      },
    },
    {
      text: "每条引用都能用偏移量精确切回原文",
      async test(ctx) {
        const { createKnowledgeBase } = await ctx.load<{
          createKnowledgeBase: (docs: { id: string; title: string; content: string }[]) => {
            retrieve: (q: string, k?: number) => {
              docId: string;
              startIndex: number;
              endIndex: number;
              text: string;
            }[];
          };
        }>("zone-3/z3-boss/kb.ts");
        const docs = [{ id: "d1", title: "事件循环", content: SAMPLE }];
        const kb = createKnowledgeBase(docs);
        const hits = kb.retrieve("process.nextTick 和微任务", 3);
        expect.ok(hits.length > 0, "应该能检索到内容");

        for (const h of hits) {
          const doc = docs.find((d) => d.id === h.docId);
          expect.ok(doc, `引用的 docId ${h.docId} 在上传的文档里找不到`);
          const slice = doc!.content.slice(h.startIndex, h.endIndex);
          expect.equal(
            slice,
            h.text,
            `用 [${h.startIndex}, ${h.endIndex}] 切出来的内容必须等于 citation.text，否则高亮会错位。\n    切片结果：${JSON.stringify(slice.slice(0, 50))}`,
          );
        }
      },
    },
    {
      text: "精准术语能被检索到（关键词融合生效）",
      async test(ctx) {
        const { createKnowledgeBase } = await ctx.load<{
          createKnowledgeBase: (docs: { id: string; title: string; content: string }[]) => {
            retrieve: (q: string, k?: number) => { text: string }[];
          };
        }>("zone-3/z3-boss/kb.ts");
        const kb = createKnowledgeBase([{ id: "d1", title: "事件循环", content: SAMPLE }]);
        const hits = kb.retrieve("text/event-stream", 2);
        expect.ok(hits.length > 0, "应该检索到东西");
        const joined = hits.map((h) => h.text).join(" ");
        expect.includes(
          joined,
          "text/event-stream",
          "搜一个精确术语却召回不到含它的那段 —— 说明你只用了纯向量，漏了关键词匹配。",
        );
      },
    },
    {
      text: "ask 返回带引用的答案（无模型时走抽取式）",
      async test(ctx) {
        const { createKnowledgeBase } = await ctx.load<{
          createKnowledgeBase: (docs: { id: string; title: string; content: string }[]) => {
            ask: (q: string, o?: unknown) => Promise<{ answer: string; citations: { chunkId: string }[]; grounded: boolean }>;
          };
        }>("zone-3/z3-boss/kb.ts");
        const kb = createKnowledgeBase([{ id: "d1", title: "事件循环", content: SAMPLE }]);
        const out = await kb.ask("SSE 消息怎么分隔");
        expect.equal(out.grounded, true, "有资料时 grounded 应为 true");
        expect.ok(out.answer.length > 0, "answer 不能为空");
        expect.ok(out.citations.length > 0, "必须带引用 —— 这是可溯源系统的定义");
      },
    },
    {
      text: "知识库范围外的问题不会被硬答",
      async test(ctx) {
        const { createKnowledgeBase } = await ctx.load<{
          createKnowledgeBase: (docs: { id: string; title: string; content: string }[]) => {
            ask: (q: string) => Promise<{ grounded: boolean; citations: unknown[] }>;
          };
        }>("zone-3/z3-boss/kb.ts");
        const kb = createKnowledgeBase([
          { id: "d1", title: "烹饪", content: "红烧肉要先焯水再炒糖色，然后小火慢炖四十分钟。" },
        ]);
        const out = await kb.ask("Kubernetes 的 Pod 调度策略有哪些");
        // 允许检索到"没有相关内容"，但 grounded 必须是 false 或引用为空
        expect.ok(
          out.grounded === false || out.citations.length === 0,
          "问一个完全不相关的问题，不应该声称有依据 —— Kubernetes 那题和红烧肉没有关系。",
        );
      },
    },
  ],
};

export const defs: CheckDefinition[] = [z3n1, z3n2, z3n3, z3boss];
