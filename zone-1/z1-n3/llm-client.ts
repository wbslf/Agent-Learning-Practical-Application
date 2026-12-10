/**
 * z1-n3 · 不用 SDK，手写 LLM 调用
 *
 * ══════════════════════════════════════════════════════════════════
 * 【这一关在做什么，用大白话说】
 *
 * 调大模型这件事，剥掉 SDK 的包装之后，就是**一个普通 HTTP POST**：
 * 你把「模型名 + 对话历史」用 JSON 发过去，它把「回答」用 JSON 发回来。
 *
 * 那 SDK 帮你做了什么？主要是容错：
 *   · 服务端偶尔返回 429（"你请求太频繁了，等一下"）
 *   · 网络偶尔超时
 *   · 这些都不该让你手写的代码崩掉
 *
 * 这一关就是让你自己写那三层容错。写完你会发现：真实项目里 80% 的「Agent 不稳定」
 * 不是模型的问题，是这里少写了重试和超时。
 *
 * 全程打本地假模型，不需要任何 API key。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【先认识本文件里出现的每个陌生名字】
 *
 *   LLM / 大语言模型   就是 ChatGPT 那类东西。本质是一个「给一段文字、还一段文字」的函数。
 *                     （GLOSSARY 第 6 类 · LLM）
 *
 *   messages          对话历史，一个数组：{ role, content }。
 *                     role 有三种：system（设定人设）、user（用户说的）、assistant（模型说的）。
 *                     每次请求都要把历史**全带上**——模型自己没记忆，这是新手最容易误解的一点。
 *
 *   baseUrl           服务地址，比如 http://127.0.0.1:11434/v1。
 *                     完整端点要在后面接 /chat/completions，但注意 baseUrl 已经带了 /v1，
 *                     别再拼一个。（连续写三次 /v1/v1/chat/completions 是经典事故）
 *
 *   fetch             Node 内置的发 HTTP 请求的函数（不用装 axios）。
 *
 *   AbortController   一个「中断开关」。它的 signal 传给 fetch，你调 ctl.abort() 就能强行终止这个请求。
 *                     这是实现超时的标准做法 —— 没有它，一个卡住的请求会永远挂着不返回。
 *
 *   AbortError        上面那个中断触发时，fetch 抛的错误名字。
 *                     必须把它翻译成「超时」，否则上层看到的是一句看不懂的 "The operation was aborted"。
 *
 *   429               状态码，意思是「请求太多，被限流了」。会带一个 retry-after 头告诉你等几秒。
 *                     （GLOSSARY 第 4 类 · 状态码）
 *
 *   重试 / retry       失败了再试一次。但不是所有错都该重试：
 *                     429、5xx、网络超时 → 值得重试（对方只是暂时不行）
 *                     401、400           → 重试一万次也一样（你的 key 错了 / 参数错了）
 *                     分不清这一点就会写出「无限重试且每次都失败」的死循环。
 *
 *   指数退避           第 1 次等 100ms，第 2 次等 200ms，第 3 次等 400ms。
 *                     固定间隔会形成「所有客户端同时重试」的雪崩。
 *
 *   Bearer token      请求头 `authorization: Bearer <key>` 的写法。Bearer 后面有个空格，别漏。
 *
 * ══════════════════════════════════════════════════════════════════
 * 【验收点】（`npm run check z1-n3`）
 *   1. 源码里不能 import openai / @anthropic
 *   2. 一次正常调用能拿到 text
 *   3. 请求体格式正确（mock 会校验 model 和 messages）
 *   4. 遇到 429 会重试，最终成功（且请求次数不超过 maxRetries+1）
 *   5. 超时会抛错，message 里带 timeout
 *
 * 【做完这一关你应该能回答】
 *   · 为什么 401 不能重试，而 429 必须重试？
 *   · 忘了 finally 里 clearTimeout，会有什么后果？（定时器不释放，进程一直不退出）
 * ══════════════════════════════════════════════════════════════════
 */
export interface ChatOpts {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  timeoutMs?: number;
  maxRetries?: number;
}

export interface ChatResult {
  text: string;
  usage?: unknown;
}

export async function chatOnce(opts: ChatOpts): Promise<ChatResult> {
  const {
    baseUrl,
    apiKey,
    model = "mock-gpt-4o-mini",
    messages,
    timeoutMs = 10_000,
    maxRetries = 2,
  } = opts;

  // TODO 1: 拼出 endpoint，准备 headers（有 apiKey 就加 authorization: Bearer xxx）
  //
  //   const url = `${baseUrl}/chat/completions`     ← 注意别再拼 /v1，baseUrl 里已经有了
  //   headers 至少要有 "content-type": "application/json"
  //
  // TODO 2: 写重试循环 for (attempt = 0; attempt <= maxRetries; attempt++)
  //   每一轮：
  //     - 建 AbortController，setTimeout(() => ctl.abort(), timeoutMs)
  //     - fetch(endpoint, { method:'POST', headers, body: JSON.stringify({model, messages, stream:false}), signal })
  //     - 非 2xx 时：429/401/5xx 且还有重试次数 → 等一会儿 continue
  //                 否则 throw new Error(`LLM 请求失败：HTTP ${res.status} ...`)
  //     - 成功时取 body.choices[0].message.content 返回
  //     - catch 到 AbortError 要转成 message 含 "timeout" 的错误
  //     - finally 里 clearTimeout
  //
  //   ⚠️ 上面「429/401/5xx 都重试」这句其实是个陷阱题：
  //      401 是「你的 key 不对」，重试一万次也一样，应该立刻抛错。
  //      验收点 4 要求「请求次数不超过 maxRetries+1」就是在防你把 401 也重试。
  //
  //   等待时长：优先读响应头 retry-after（服务端告诉你等几秒），没有就用 100ms × 2^attempt。
  //
  // TODO 3: 循环结束后 throw 最后一次错误
  //
  //   为什么循环之外还要 throw：如果 maxRetries 次都被限流，循环会正常走完而不返回任何值，
  //   这时函数会静默返回 undefined —— 调用方拿到一个 undefined 还以为成功了。
  throw new Error("还没实现 chatOnce");
}
