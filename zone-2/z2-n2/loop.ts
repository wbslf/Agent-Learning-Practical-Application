/**
 * z2-n2 · 跑通一次完整的 tool calling 循环
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * z2-n1 你做好了说明书（schema）。这一关把那个来回真正跑起来。
 *
 * 完整的一轮长这样（注意每一步谁在做事）：
 *
 *   ① 你  → 模型：这是工具清单，用户问「数据库里几个用户」
 *   ② 模型 → 你  ：我要调 run_sql，参数 {"sql":"select count(*) from users"}，
 *                  并且给我一个凭据号 call_abc123
 *   ③ 你        ：（自己执行 SQL，拿到 5）
 *   ④ 你  → 模型：刚才那个凭据号 call_abc123 的结果是 5     ← 凭据号必须原样带回去
 *   ⑤ 模型 → 你  ：好，有 5 个用户。
 *
 * 第 ④ 步那个凭据号就是 tool_call_id。它让模型知道「这条结果是回应我哪个请求的」。
 * 一轮对话里可能有三个工具同时被调用，没有这个号，结果就配错人了。
 *
 * 真实 API 上如果你漏了它，会直接返回 400 —— 因为服务端发现有一条 tool 消息
 * 找不到对应的 tool_call。这就是本关最重要的一行。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   tool_calls        模型返回里那个「我想调这些工具」的数组。每项含 id / function.name /
 *                     function.arguments（注意 arguments 是**字符串**，不是对象，要自己 parse）。
 *
 *   tool_call_id      上面那个 id。回填时必须一模一样，不能编、不能改写。
 *                     （GLOSSARY 第 6 类 · tool_call_id）
 *
 *   role: "tool"      消息的一种角色。除了 system / user / assistant，还有 tool ——
 *                     专门用来装「工具执行结果」。这条消息必须带 tool_call_id。
 *
 *   循环 / loop        为什么叫"循环"：模型可能调完一个工具还要再调一个。
 *                     所以是 while 反复问，直到它不再要工具、直接给答案为止。
 *
 *   maxSteps          循环上限。⚠️ 必须有。模型有时会陷入「我调一下…再调一下…」的死循环，
 *                     没有上限就是无限烧钱。真实事故里一晚上烧掉几百美金很常见。
 *
 *   不收敛            模型一直不给出最终答案。maxSteps 就是防这个。
 *
 *   AgentStep         一次循环的记录：第几步、是工具调用还是最终回答、调的什么、结果是什么。
 *                     为什么要记：出问题时你要能看到"它到底想了什么"，这是唯一的排查依据。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z2-n2`）
 *   1. 一轮工具调用 + 一轮最终回答
 *   2. tool_call_id 必须原样回填（漏了真实 API 就 400）
 *   3. 工具抛错时循环不整体崩，错误回给模型
 *   4. maxSteps 上限拦住不收敛的模型
 *
 * 【最容易漏的一行】`tool_call_id: call.id`
 *
 * 【做完这一关你应该能回答】
 *   · 工具执行失败了，为什么要把错误**告诉模型**而不是直接抛出去？
 *     （因为模型能看懂"表不存在"并换个查法，直接崩就什么机会都没有了）
 *   · 如果 maxSteps 设成 100，会发生什么？（账单）
 * ══════════════════════════════════════════════════════════════════
 */
import type { ToolRegistry } from "../z2-n1/tools.ts";

export interface AgentLoopOptions {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  registry: ToolRegistry;
  userMessage: string;
  maxSteps?: number;
  systemPrompt?: string;
}

export interface AgentStep {
  index: number;
  kind: "tool_call" | "final";
  toolName?: string;
  args?: Record<string, unknown>;
  result?: unknown;
}

export interface AgentLoopResult {
  text: string;
  steps: AgentStep[];
  messages: unknown[];
}

export async function runAgentLoop(opts: AgentLoopOptions): Promise<AgentLoopResult> {
  const {
    baseUrl,
    apiKey,
    model = "mock-gpt-4o-mini",
    registry,
    userMessage,
    maxSteps = 6,
    systemPrompt = "你是一个会用工具的助手。",
  } = opts;

  const messages: unknown[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage },
  ];
  const steps: AgentStep[] = [];

  // TODO 1: 写循环 for (let i = 0; i < maxSteps; i++)
  //   每轮 POST ${baseUrl}/chat/completions，body 带 { model, messages, tools: registry.openaiTools }
  //
  //   为什么每轮都要把 tools 再带一遍：模型没有跨请求的记忆，
  //   每次请求对它来说都是全新的第一句话。上一轮的工具清单不会自动延续。
  //
  // TODO 2: 没有 tool_calls → 这是最终答案，push 一条 assistant 消息，return { text, steps, messages }
  //
  //   怎么判断"没有"：可能是 undefined，也可能是空数组 []，两种都要算没有。
  //
  // TODO 3: 有 tool_calls →
  //   a) 把 assistant 消息**连 tool_calls 一起** push 回 messages
  //      为什么连 tool_calls 一起：模型下一轮看到自己的"我要调工具"记录，
  //      才明白后面那条 tool 消息是在回应什么。只 push content 会丢上下文。
  //   b) 遍历每个 call：解析 arguments（坏 JSON 要转成错误而不是崩）、
  //      await registry.run(name, args)，把结果 push 成 { role:"tool", tool_call_id: call.id, content }
  //
  //      ⚠️ tool_call_id: call.id 这一行漏了，真实 API 立刻 400。
  //      ⚠️ content 必须是**字符串**（JSON.stringify 一下），传对象过去 API 会拒。
  //      ⚠️ arguments 是字符串不是对象，要自己 JSON.parse，而且要 try/catch。
  //   c) 记一步到 steps
  //
  // TODO 4: 循环跑完还没 return → throw new Error("跑了 N 轮还没收敛")
  //
  //   为什么要抛而不是返回最后一次的文本：因为那份文本很可能只是模型在自言自语
  //   "我再查一下…"，把它当答案给用户是最糟的结果。抛错至少能让上游知道出了事。
  throw new Error("还没实现 runAgentLoop");
}
