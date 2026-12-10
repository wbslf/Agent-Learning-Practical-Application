#!/usr/bin/env node
/** 单独起一个 mock LLM 服务，方便你用 curl / Postman 手探协议。 */
import { startMockLlm } from "../shared/mock-llm.ts";

const port = Number(process.argv[2] ?? 8787);
const mock = await startMockLlm(port);

console.log(`
本地 mock LLM 已启动：${mock.url}

  列模型       curl ${mock.url}/v1/models
  非流式       curl -X POST ${mock.url}/v1/chat/completions \\
                 -H 'content-type: application/json' \\
                 -d '{"model":"mock-cheap","messages":[{"role":"user","content":"你好"}]}'
  流式         ……在上面 body 里加 "stream": true
  带工具       ……加 "tools":[{"type":"function","function":{"name":"get_weather",...}}]
               它会真的返回 tool_calls，参数根据你问的话猜
  模拟限流     curl -X POST ${mock.url}/v1/fail      → 429 + retry-after

按 Ctrl+C 停止。
`);

process.on("SIGINT", async () => {
  await mock.close();
  process.exit(0);
});
