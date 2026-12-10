# Agent Dojo · Agent 全栈技能实操训练场

18 个**能跑起来才算通过**的动手题。不是看视频，不是抄代码——每一关都有一组真实运行的断言在等你：起真实 HTTP 服务、发真实请求、拼真实 SSE 流、跑真实 SQL、比对真实轨迹。

配套课程是 [Agent-Learning-Tools](https://github.com/wbslf/Agent-Learning-Tools)（知识点讲解）。这里是它的**训练场**：课上看懂的东西，在这里必须写出来。

## 为什么是"可验收"而不是"练习题"

大多数教程的问题是：你写了代码，但不知道对不对。这个项目的每一关都由断言判定——

```
$ npm run check z2-n2
▸ z2-n2 跑通一次完整的 tool calling 循环 (考点 · 70 XP)
  ✗ 未通过 2 处缺口
    · tool_call_id 被正确回填（否则真实 API 会 400）
      tool_call_id call_xxx 找不到对应的 assistant.tool_calls —— 真实 API 就是这样报错的
    · maxSteps 上限真的会拦住死循环
      模型永远不收敛时必须抛错终止，不能无限循环烧钱
```

这些断言里有一批是**故意会失败的陷阱**：`SELECT 1; DROP TABLE users`、`ftp://github.com/a/b`、模型给字符串 `"3"` 当数字、流式 tool_calls 被切成 `{"ci`、`tool_call_id` 漏填。你踩过了，到真实项目里就不会踩。

## 30 秒开始

```bash
npm run dojo        # 看全貌：你在哪、下一步做什么
npm run check z1-n1 # 验收第一关
```

不需要 `npm install`，没有任何运行时依赖。只需要 **Node ≥ 22.18**（用到原生 TypeScript 类型擦除和 `node:sqlite`）。

> Node 版本低于 22.18 会在启动时报 `ERR_UNKNOWN_FILE_EXTENSION`。用 `node -v` 确认一下。

## 五个 Zone / 18 关

| Zone | 主题 | 关卡 | 你会真的做出来的东西 |
|---|---|---|---|
| 1 · 服务端地基 | 没有框架遮挡 | 4 + BOSS | 手写 HTTP 服务、SSE 流、不用 SDK 调 LLM、配置与密钥边界 → **流式 LLM 代理端点** |
| 2 · 工具契约 | 让模型真的能调你的代码 | 3 + BOSS | JSON Schema 生成、参数校验、tool calling 循环、流式工具调用 → **能查库的 Agent 端点** |
| 3 · 检索术 | 给它没见过的资料 | 3 + BOSS | 切块、向量化与余弦检索、带引用回答 → **可溯源的文档问答** |
| 4 · 编排者 | 多步、分支、恢复 | 2 + BOSS | 状态机编排、检查点恢复 → **带人工审批与失败隔离的跑批** |
| 5 · 上线之路 | 能观测、能评测 | 1 + BOSS | span 轨迹 → **评测集 + 回归门禁** |

总计 1590 XP，分 7 个等级。

**解锁是线性的**：一个 Zone 全部通关，下一个才开。但你随时可以 `npm run check z3-n1 --all` 跳着做——只是跳着做不计进主进度。

## 命令

| 命令 | 作用 |
|---|---|
| `npm run dojo` | 仪表盘：进度、等级、下一步建议 |
| `npm run check` | 跑当前所有已解锁的关 |
| `npm run check z2-n3` | 只跑一关 |
| `npm run check zone-2` | 跑一个 Zone |
| `npm run check -- --all` | 忽略解锁顺序全跑 |
| `npm run check -- --retry` | 只重跑上次没过的 |
| `npm run solution z1-n1` | 卡死了？拷参考实现进去并立刻验收 |
| `npm run solution z1-n1 -- --peek` | 只看答案，不覆盖你的文件 |
| `npm run solution z1-n1 -- --diff` | 看你的实现和答案的差异 |
| `npm run reset z1-n1` | 把这一关重置回起始骨架 |
| `npm run mock:llm` | 单独起本地假模型服务，用 curl 手探协议 |
| `npm run typecheck` | 语法检查（装了 tsc 会自动做严格检查） |

### 关于"抄答案"

参考实现放在 `solutions/`，起始骨架放在 `templates/`。如果 `npm run check` 发现你的文件和 `solutions/` 逐字节相同，会判为 **`⊙ 通过但不计 XP`**——跑通了，但没学到。

`npm run reset z1-n1` 永远能把你拉回干净的骨架。

## 不需要任何 API Key

所有 LLM 调用都打到 `shared/mock-llm.ts` 起的本地服务。它会**真的按你传的工具返回 `tool_calls`**，参数从你问的话里猜——所以 schema 写错了，这里就暴露出来。

它实现了三套协议，你可以直接在 Wireshark 之外的地方观察字节：

```
POST /v1/chat/completions   非流式 + 流式（OpenAI chat 格式）
POST /v1/responses          新版接口格式（字段名完全不同）
GET  /v1/models
POST /v1/fail               固定返回 429 + Retry-After，用来练重试
```

想用真实模型，在 `.env.local` 里填 `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`，然后把某个考点里硬编码的 mock 地址换掉即可（多数考点已经把 `baseUrl` 做成了参数）。

## 目录结构

```
zone-1/ … zone-5/      ← 你要改的地方（起始是骨架，带 TODO）
  z1-n1/server.ts          单文件一关，文件名就是交付物
  z1-boss/proxy.ts
solutions/             ← 参考实现（与 zone-* 同结构）
templates/             ← 起始骨架备份（npm run reset 从这里覆盖）
shared/
  mock-llm.ts             本地假模型（含流式、tool_calls、429）
  http.ts                 零依赖 HTTP 工具（读 body / SSE / 逐块吐）
scripts/
  check.ts                验收 CLI
  lib/checker.ts          断言引擎（起服务、比对、超时、失败信息）
  lib/registry.ts         考点注册表 + 解锁逻辑
  lib/progress.ts         进度存档 + 等级算法
  checks/zone-1..5.ts     每关的验收断言
data/progress.json      ← 你的存档（gitignore）
```

## 每关长什么样

打开 `zone-2/z2-n2/loop.ts`，文件头会写清：

1. **这一关在做什么**（一句话说清为什么它值得练）
2. **验收点清单**（哪几条断言在等你）
3. **最容易漏的那个细节**（比如"tool_call_id 必须原样回填"）
4. `TODO 1..4` 的骨架 + 每步该做什么

跑 `npm run check z2-n2` 之后，失败的断言会告诉你**期望什么、实际什么、大概哪里错了**，而不是甩一段 `AssertionError` 堆栈。

## 设计上的几个取舍

**不用框架。** 没有一个依赖。这不是清高——是你必须知道 `req` 是流、SSE 是 `\n\n` 分隔、`tool_call_id` 要回填。框架帮你藏起来的正是面试会问的部分。

**用本地哈希向量而不是真 embedding。** 目的是让你看清"检索排序"是怎么回事：为什么必须归一化、为什么纯向量会漏精确术语、为什么 `score > 0` 是个假筛子。换成真 embedding 只改 `embed()` 一个函数。

**断言写得比产品还刁。** `SELECT 1; DROP TABLE`、`ftp://github.com`、`"3"` 当数字、被切碎的 `{"ci`。这些都是真实事故的形态，不是教学玩具。

**失败信息必须可执行。** 每个断言失败时都在告诉你"去改哪儿"，而不是"你错了"。

## 和课程的关系

| 课程（Agent-Learning-Tools） | 训练场（这里） |
|---|---|
| 53 节正文、速查手册 | 18 个可验收的动手题 |
| 讲"应该怎么做" | 判"做到了没有" |
| 节点 slug 如 `agent/z2/z2-n2` | 考点 id 如 `z2-n2`（对应同一节） |

`npm run dojo` 里每个考点都标了 id，可以直接拿去课程里对照那一节。

---

MIT License. 只依赖 Node 标准库。
