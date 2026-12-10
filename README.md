# Agent Dojo · Agent 全栈技能实操训练场

34 个**能跑起来才算通过**的动手题（TypeScript 28 + Python 6）。不是看视频，不是抄代码——每一关都有一组真实运行的断言在等你：起真实 HTTP 服务、发真实请求、拼真实 SSE 流、跑真实 SQL、比对真实轨迹、在独立 python 进程里跑探针。

配套课程是 [Agent-Learning-Tools](https://github.com/wbslf/Agent-Learning-Tools)（知识点讲解）。这里是它的**训练场**：课上看懂的东西，在这里必须写出来。

**第一次来、或者看到代码就发怵？** 别从 Zone 1 开始——那是"会写 JS 但没做过服务端"的起点。直接从 **[Zone 0 · 预备营](#零基础从这里开始zone-0--预备营)** 开始，那里的第一关只有三行字符串要改。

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

这些断言里有一批是**故意会失败的陷阱**：`SELECT 1; DROP TABLE users`、`ftp://github.com/a/b`、模型给字符串 `"3"` 当数字、流式 tool_calls 被切成 `{"ci`、`tool_call_id` 漏填；Python 那边则是 `bool("false")` 是 True、`isinstance(True, int)` 是 True、内置 `hash()` 跨进程不稳定、Semaphore 放错位置等于没限流。你踩过了，到真实项目里就不会踩。

## 30 秒开始

```bash
npm run dojo          # 看全貌：你在哪、下一步做什么
npm run try z0-n1     # 跑一遍，看它现在输出什么（零基础先做这个）
npm run check z0-n1   # 验收
```

不需要 `npm install`，没有任何运行时依赖。只需要：

- **Node ≥ 22.18**（用到原生 TypeScript 类型擦除和 `node:sqlite`）
- **Python ≥ 3.11**（只有 Zone 0 的 `z0-n10` 和 Python 工坊那 3 关需要，其余关不碰它）

> Node 版本低于 22.18 会在启动时报 `ERR_UNKNOWN_FILE_EXTENSION`。用 `node -v` 确认一下。
> Python 装在非标准位置时，用环境变量 `DOJO_PYTHON` 指定解释器绝对路径。

## 零基础从这里开始：Zone 0 · 预备营

如果你打开 `zone-1/z1-n1/server.ts` 发现一半的符号没见过（`Readable`、`Buffer`、`void (async () => {})()`、`Promise<{text: string}>`），那是因为中间缺了一层：从"看得懂 `console.log`"到"能写一个 HTTP 服务"之间的那段路。

Zone 0 就是那段路。12 个小关，每关只加**一个新概念**（前 9 关是 JavaScript/TypeScript，后 3 关把 Python 的地基也铺一遍）：

| 关卡 | 新概念 | 你会踩到的坑 |
|---|---|---|
| `z0-n1` 打印与字符串 | 模板字符串、`repeat`、`join` | `repeat(0)` 应该是空字符串 |
| `z0-n2` 对象与数组 | `map` / `filter` / `sort`、`??` | 别改调用方传进来的数组 |
| `z0-n3` 函数与返回值 | 参数、返回、边界 | 空数组的平均值是 `null`，不是 `0` 也不是 `NaN` |
| `z0-n4` 等待与并发 | `async` / `await`、`Promise.all` | **for 循环里 await = 串行**（最重要的一关） |
| `z0-n5` 报错与 try/catch | `throw`、`catch`、错误信息 | `Number("")` 是 `0`，`Number("abc")` 是 `NaN`，都不报错 |
| `z0-n6` 字符 vs 字节 | `Buffer.byteLength`、UTF-8 | 一个汉字 3 字节，`"😀".length` 是 2 |
| `z0-n7` 流 | `for await`、`Buffer.concat` | 边收边 `toString` 会把汉字切成 `红�` |
| `z0-n8` JSON | `stringify` / `parse` | `undefined` 会被悄悄删掉；`{...obj}` 是浅拷贝 |
| `z0-n9` 拆文件 | `export` / `import`、重构 | 路径要带 `.ts`；重复代码要删掉 |
| `z0-n10` Python 基础 | 缩进、`def`、f-string、`None` | `items[0] or None` 会把 `[0]` 变成 `None` |
| `z0-n11` 类与对象 | `class` / `self` / `__init__` | 类属性 vs 实例属性：`counts = {}` 写在 class 里，所有购物车共用一份 |
| `z0-n12` 一次报全 | `raise`、`try/except`、`dict.items()` | 不要在第一个错误上停下 —— 收齐了一起报 |

后 3 关（`z0-n10` ~ `z0-n12`）是 **Python**。它们不是装饰：Python 工坊那 3 关（`z6-n1` ~ `z6-n3`）第一行就写着 `@dataclass class ToolSpec:`，不先把 `class` / `self` / `raise` / 一次报全练一遍，那边会寸步难行。

### Zone 0 做完，接 Zone 1 会顺吗

**会。但有一件事必须提前说清楚：Zone 0 不教 HTTP。**

`z1-n1` 是你第一次写 HTTP 服务，里面会出现 `req.url`、`status 200`、`content-type` 这些词。
它们不是编程语法，是网络这门行话 —— Zone 0 那 12 关教的是语法，教不了这一层。
这些词全部写在 `z1-n1` 文件顶部的【先认识本文件里出现的每个陌生名字】里，也在 `GLOSSARY.md` 第 4 类。
所以你会在 Zone 1 第一次遇到一批新名词，这是设计如此，不是漏了 —— 区别在于：**那一关会把它们逐个解释清楚，而 Zone 0 之后你已经不会被语法本身绊倒了。**

两张对照表：

| Zone 0 学到的 | Zone 1 哪一关立刻要用 |
|---|---|
| `z0-n1` 字符串 / `z0-n8` JSON | `z1-n1` 组装 JSON 响应、`z1-n2` 拼 SSE 事件 |
| `z0-n4` async / await | `z1-n3` 超时与重试、`z1-boss` 流式转发 |
| `z0-n5` try/catch | `z1-n1` 坏 JSON 返 400、`z1-n3` 429 重试 |
| `z0-n6` 字节 / `z0-n7` 流 | `z1-n1` 读请求体、`z1-boss` 边收边转 |
| `z0-n9` export / import | 全部 5 关都是多文件 |
| `z0-n10` ~ `z0-n12` Python | `z6-n1` ~ `z6-n3`（`class` / `raise` / 一次报全 直接就用上） |

**每一关的练法都是同样的四步**（不是"看讲解然后照抄"）：

```bash
# 第 1 步：先跑一遍，看它现在输出什么
npm run try z0-n1
# 第 2 步：改一个数字 / 一个字符，再跑，看输出怎么变
# 第 3 步：删掉一行，再跑，看报错长什么样（然后改回来）
# 第 4 步：最后才动手把 TODO 填掉
npm run check z0-n1
```

骨架文件**都能直接跑**，只是结果是错的。这一点很重要：你永远不需要面对一个空白文件想"我要从哪写起"。

Zone 0 和 Zone 1 **同时可用**，不需要先打通 Zone 0。但如果你现在卡在 Zone 1 的第一关，回头做 Zone 0 会比硬啃快得多。

## 词汇表：第一次见到的名词去这里查

`GLOSSARY.md` 按"零基础能读的顺序"排好了所有术语：`console.log`、`const`、函数、Promise、字节、HTTP 状态码、token、tool calling、RAG、embedding……每个词的解释只用到它前面出现过的词，不会出现"用 A 解释 B、又用 B 解释 A"。

遇到不认识的符号，先在里面搜一下，比问搜索引擎快。

## 七个 Zone / 34 关

| Zone | 主题 | 关卡 | 你会真的做出来的东西 |
|---|---|---|---|
| 0 · 预备营 | 零基础起点 | 12 | 就是把 JS/Python 的基础练到不手生：字符串、数组、函数、async、报错、字节、流、JSON、模块、class、异常 |
| 1 · 服务端地基 | 没有框架遮挡 | 4 + BOSS | 手写 HTTP 服务、SSE 流、不用 SDK 调 LLM、配置与密钥边界 → **流式 LLM 代理端点** |
| 2 · 工具契约 | 让模型真的能调你的代码 | 3 + BOSS | JSON Schema 生成、参数校验、tool calling 循环、流式工具调用 → **能查库的 Agent 端点** |
| 3 · 检索术 | 给它没见过的资料 | 3 + BOSS | 切块、向量化与余弦检索、带引用回答 → **可溯源的文档问答** |
| 4 · 编排者 | 多步、分支、恢复 | 2 + BOSS | 状态机编排、检查点恢复 → **带人工审批与失败隔离的跑批** |
| 5 · 上线之路 | 能观测、能评测、能被调用 | 2 + BOSS | span 轨迹、MCP server → **评测集 + 回归门禁** |
| 6 · Python 工坊 | 同一套道理换个语言 | 3 | dataclass + 运行时校验、asyncio 并发与限流、标准库检索与引用 |

总计 **2210 XP**，分 7 个等级。

**解锁规则分三种：**

- **Zone 0 和 Zone 1 从一开始就是开的**（预备营不是门槛，是备用入口）。
- 主线 Zone 1→5 是**线性**的：一个 Zone 全部通关，下一个才开。
- **Python 工坊是独立支线**，只要过了前一关就能继续，**不要求你先通关 19 个 TypeScript 关**。刚打开就能直接做 `z6-n1`。

任何时候都能 `npm run check z3-n1 --all` 跳着做——只是跳着做不计进主进度。

### 三条学习路线

不同起点该从哪里进，差别很大：

| 你的情况 | 从哪开始 | 说明 |
|---|---|---|
| 没系统学过 JS / Python，看到代码发怵 | **`z0-n1`** | 老老实实 12 关走完，再进 Zone 1。别跳，Zone 0 的坑在 Zone 1 会全部复发 |
| 会写 JS，但没做过服务端 | **`z1-n1`** | Zone 0 当速查表用：哪一关卡住，回头做对应的那个（`z0-n4` async、`z0-n7` 流最常需要回炉） |
| 写过 Agent，只是想补齐细节 | **`z3-n2` 或 `z5-n2`** | 用 `npm run check --all` 跳过解锁，挑不熟的做；`z6` 三关值得单独看一遍 |

## 命令

| 命令 | 作用 |
|---|---|
| `npm run dojo` | 仪表盘：进度、等级、下一步建议 |
| `npm run try z0-n1` | **把这一关的文件跑一遍，只给你看输出**（不验收、不计分） |
| `npm run try zone-0` | 把一个 Zone 的所有文件都跑一遍 |
| `npm run report` | 生成 `data/report.html`：自包含的进度报告，双击就开 |
| `npm run check` | 跑当前所有已解锁的关 |
| `npm run check z2-n3` | 只跑一关 |
| `npm run check zone-2` | 跑一个 Zone |
| `npm run check -- --all` | 忽略解锁顺序全跑 |
| `npm run check -- --retry` | 只重跑上次没过的 |
| `npm run solution z1-n1` | 卡死了？拷参考实现进去并立刻验收 |
| `npm run solution z1-n1 -- --peek` | 只看答案，不覆盖你的文件 |
| `npm run solution z1-n1 -- --diff` | 看你的实现和答案的差异 |
| `npm run reset z1-n1` | 把这一关重置回起始骨架 |
| `npm run reset zone-6` | 重置整个 Zone（Python 三关一起） |
| `npm run mock:llm` | 单独起本地假模型服务，用 curl 手探协议 |
| `npm run typecheck` | 语法检查（.ts 与 .py 都查；装了 tsc 会额外做严格类型检查） |

`try` 和 `check` 是两个不同的动作，别混：`try` 回答"它现在跑出来什么"，`check` 回答"它做对了没有"。零基础的练法是从 `try` 开始的。

### 关于"抄答案"

参考实现放在 `solutions/`，起始骨架放在 `templates/`。如果 `npm run check` 发现你的文件和 `solutions/` 逐字节相同，会判为 **`⊙ 通过但不计 XP`**——跑通了，但没学到。TypeScript 和 Python 文件都会被检查。

`npm run reset z1-n1` 永远能把你拉回干净的骨架。

### 在哪里写代码

直接打开 `zone-*/` 下对应的那个文件改就行。骨架里已经留好了 `TODO 1..4`，每个 TODO 上面写着这一步要做什么、容易踩什么坑。

```bash
# 1. 编辑器里打开 zone-1/z1-n1/server.ts，把 TODO 填掉
# 2. 验收
npm run check z1-n1
# 3. 看哪条没过，回去改，再跑
```

三个目录别搞混：

| 目录 | 是什么 | 你要动它吗 |
|---|---|---|
| `zone-*/` | 你的作业区（起始是带 TODO 的骨架） | ✅ 就在这里写 |
| `templates/` | 骨架的原始备份，`npm run reset` 从这里覆盖 | ❌ 别动 |
| `solutions/` | 参考实现 | ❌ 别动（见上面「抄答案」） |

最顺的用法是用编辑器打开整个文件夹、终端里跑 `check`，改完按上箭头重跑。不需要在浏览器里写代码——这不是个 Web 应用。

**Zone 0 的骨架和别的不太一样**：它不是"全是 TODO 的空壳"，而是**能跑但结果不对的完整代码**。所以流程是「先 `npm run try` 看它错在哪 → 再改 → 再 `check`」，而不是面对一个空函数发呆。

### 为什么不做成网页

这个项目的核心动作是**写代码 → 跑命令 → 读报错**，界面的自然形态是「编辑器 + 终端」，不是浏览器。强行做成网页只有两个结果：要么你得在浏览器里写代码（离真实工作环境更远），要么你在两个窗口间来回切（更慢）。而且会引入构建步骤，直接破坏「零依赖、不需要 npm install」。

但终端里的输出看完就滚没了，也没法存档。所以补了 `npm run report`：生成的是一份**静态快照**，不是应用——

- **单个 HTML 文件，全部内联**（CSS、数据都嵌在里面），没有任何外部请求。双击就能开，断网、换机器、发给别人都一样能看
- 每关可展开，能看到验收点、要改的文件、卡住时的提示，以及**最近一次失败的具体缺口**（含"期望 200 / 实际 500 / 响应体是什么"）
- 支持深浅色，`Ctrl+P` 能直接打成 PDF
- 生成在 `data/report.html`，已被 gitignore 排除——不会把你的进度提交到仓库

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

Python 三关不调模型，只用标准库，同样零依赖、零 key。

## 目录结构

```
zone-0/ … zone-6/       ← 你要改的地方（起始是骨架，带 TODO）
  z0-n1/hello.ts            Zone 0：能跑但结果不对，先 try 再改
  z1-n1/server.ts           单文件一关，文件名就是交付物
  z1-boss/proxy.ts
  z6-n1/validate.py         从 z6 开始是 Python
solutions/              ← 参考实现（与 zone-* 同结构）
templates/              ← 起始骨架备份（npm run reset 从这里覆盖）
shared/
  mock-llm.ts              本地假模型（含流式、tool_calls、429）
  http.ts                  零依赖 HTTP 工具（读 body / SSE / 逐块吐）
scripts/
  check.ts                 验收 CLI
  try.ts                   「跑一遍看看」：只执行、不判定
  report.ts                生成自包含 HTML 报告
  lib/checker.ts           断言引擎（起服务、比对、超时、失败信息）
  lib/py.ts                Python 探针执行器（生成临时脚本、跨进程跑断言）
  lib/registry.ts          考点注册表 + 解锁逻辑
  lib/progress.ts          进度存档 + 等级算法
  checks/zone-0..6.ts      每关的验收断言
GLOSSARY.md             ← 术语表：第一次见到的名词去这里查
data/progress.json      ← 你的存档（gitignore）
data/report.html        ← 生成的报告（gitignore）
```

## 每关长什么样

打开 `zone-2/z2-n2/loop.ts` 或 `zone-6/z6-n2/gather.py`，文件头会写清：

1. **这一关在做什么**（一句话说清为什么它值得练）
2. **验收点清单**（哪几条断言在等你）
3. **最容易漏的那个细节**（比如"tool_call_id 必须原样回填"、"Semaphore 要在任务内部拿"）
4. `TODO 1..4` 的骨架 + 每步该做什么

跑 `npm run check z2-n2` 之后，失败的断言会告诉你**期望什么、实际什么、大概哪里错了**，而不是甩一段 `AssertionError` 堆栈。

Zone 0 的文件头多一段「这一关只学一件事」，因为那里是第一次见这些东西，得先把"为什么值得学"讲清楚。

## Python 那三关是怎么验收的

Node 里没法 `import` 一个 `.py`，所以 `scripts/lib/py.ts` 的做法是：把你的文件路径 + 一段探针代码拼成一个临时脚本，交给 `python` 执行，结果用哨兵行回传。

探针里能用的东西（写在 `lib/py.ts` 里）：

```
mod                已经 import 好的你的模块
ok(c, msg)         断言
eq(a, b, msg)      相等断言（失败时同时打 repr(期望) 和 repr(实际)）
raises(fn, ValueError, msg)   断言抛指定异常，返回那个异常对象
log(value)         记录中间值（跨进程比对用，见 z6-n3 那条 hash 陷阱）
```

两个必须处理的坑已经处理好了：Windows 控制台默认 GBK 会炸中文（强制 `PYTHONIOENCODING=utf-8`），以及命令行传参的引号会被 shell 吃掉（改用临时文件）。

## 设计上的几个取舍

**不用框架。** 没有一个依赖。这不是清高——是你必须知道 `req` 是流、SSE 是 `\n\n` 分隔、`tool_call_id` 要回填。框架帮你藏起来的正是面试会问的部分。

**用本地哈希向量而不是真 embedding。** 目的是让你看清"检索排序"是怎么回事：为什么必须归一化、为什么纯向量会漏精确术语、为什么 `score > 0` 是个假筛子。换成真 embedding 只改 `embed()` 一个函数。

**断言写得比产品还刁。** `SELECT 1; DROP TABLE`、`ftp://github.com`、`"3"` 当数字、被切碎的 `{"ci`、`bool("false")`、内置 `hash()`。这些都是真实事故的形态，不是教学玩具。

**失败信息必须可执行。** 每个断言失败时都在告诉你"去改哪儿"，而不是"你错了"。

**Python 轨道是独立支线。** 它不该被"先通关 19 个 TypeScript 关"挡住，所以用显式的 `requires` 前置而不是 zone 线性顺序。同一套概念换语言重做一遍，比重做一遍 TypeScript 更有价值——坑完全不一样。

**Zone 0 的骨架是「能跑但错」，不是「空的」。** 让初学者面对一个全是 `throw new Error("还没实现")` 的空函数是最糟的设计：他不知道该写什么、也没法验证自己理解得对不对。给一段真的能跑、只是算错的代码，他改一个数字就能看到结果变化——这才是学习发生的时刻。这也是为什么 `z0-*` 的骨头里没有一句 `throw`，只有明确的 `TODO` 说明和**上一行已经在跑的错实现**。

**Zone 0 不设 BOSS，也不挡 Zone 1。** 它不是关卡，是入口。有人需要走完，有人只需要查两关。强行设成门槛，只会让"其实会写 JS"的人浪费一晚上。

## 和课程的关系

课程是 5 个 Zone、24+ 个节点、53 节正文；训练场 34 个考点。两边是**多对多**，不是一一对应。下面这张表说明每个课程节点有没有对应的实操：

| 课程节点 | 训练场考点 | 状态 |
|---|---|---|
| （课程没讲的基础：字符串/数组/函数/async/报错/字节/流/JSON/模块） | `z0-n1` … `z0-n9` | 🆕 训练场补的，课程里没有 |
| （Python 语法地基：缩进/def/None/class/raise/except） | `z0-n10` … `z0-n12` | 🆕 训练场补的，课程直接进 py-types，中间这一层原本是空的 |
| z1-n1 手写 HTTP | `z1-n1` | ✅ 有实操 |
| z1-n2 SSE 流式 | `z1-n2` | ✅ 有实操 |
| z1-n3 调 LLM | `z1-n3` | ✅ 有实操 |
| z1-n4 配置与密钥 | `z1-n4` | ✅ 有实操 |
| z2-n1 工具契约 | `z2-n1` | ✅ 有实操 |
| z2-n2 tool calling 循环 | `z2-n2` | ✅ 有实操 |
| z2-n3 流式工具调用 | `z2-n3` | ✅ 有实操 |
| z3-n1 切块 | `z3-n1` | ✅ 有实操 |
| z3-n2 向量与余弦 | `z3-n2` | ✅ 有实操 |
| z3-n3 带引用问答 | `z3-n3` | ✅ 有实操 |
| z4-n1 状态机编排 | `z4-n1` | ✅ 有实操 |
| z4-n2 中断恢复 | `z4-n2` | ✅ 有实操 |
| z5-n1 可观测性 | `z5-n1` | ✅ 有实操（含成本核算 `estimateCost`） |
| z5-n2 MCP server | `z5-n2` | ✅ 有实操（曾缺失，已补） |
| py-types 类型与校验 | `z6-n1` | ✅ 有实操（曾缺失，已补） |
| py-async 并发与超时 | `z6-n2` | ✅ 有实操（曾缺失，已补） |
| py-rag 标准库检索 | `z6-n3` | ✅ 有实操（曾缺失，已补） |
| 部署与上线（进程、健康检查、灰度） | — | ⬜ 只有阅读，无实操 |
| 配额与限流（真实账单、配额系统） | — | ⬜ 只有阅读，无实操 |
| 多 Agent 协作（角色分工、消息传递） | — | ⬜ 只有阅读，无实操 |

标 ⬜ 的三块是**已知缺口**，不是遗漏：它们需要外部依赖（真实部署环境、真实账单、多进程编排），无法在零依赖的前提下"真跑起来"验收。硬做成纯断言就退化成背概念了，那反而有害。

`npm run dojo` 里每个考点都标了 id，可以直接拿去课程里对照那一节。

### 为什么 Zone 0 在课程里没有对应节点

因为那是课程的**假设**出了问题：它默认你已经在写 JS 了，直接开讲 `req` 是流。而实际情况是很多人第一次看到 `for await (const chunk of req)` 就卡住了——不是这个概念难，是缺了中间十层。

Zone 0 就是补这十层。它不替代课程任何一节，它是课程的**前置**。

---

MIT License. 只依赖 Node 标准库与 Python 标准库。
