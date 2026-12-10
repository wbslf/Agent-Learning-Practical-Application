/**
 * Python 轨道的验收断言。
 *
 * 和 TypeScript 那几个 Zone 的区别只有一个：断言不在本进程里跑，
 * 而是生成一段临时 python 脚本交给解释器执行（见 scripts/lib/py.ts）。
 * 原因很简单：你不能 import 一个 .py 到 Node 里。
 *
 * 每条断言都在刻意撞 Python 特有的坑：bool 是 int 的子类、bool("false") 是 True、
 * 内置 hash() 跨进程不稳定、Semaphore 放错位置等于没限流。
 */
import { expect, type CheckDefinition } from "../lib/checker.ts";

const PY_TYPES = "zone-6/z6-n1/validate.py";
const PY_ASYNC = "zone-6/z6-n2/gather.py";
const PY_RAG = "zone-6/z6-n3/retrieve.py";

const z6n1: CheckDefinition = {
  id: "z6-n1",
  node: "agent/py/p1-types",
  zone: 6,
  kind: "exercise",
  xp: 60,
  title: "类型标注 + dataclass + 运行时校验（Python）",
  brief:
    "同一个「工具契约」问题，换成 Python 的解法：用 dataclass 装契约，用显式 coerce 把模型给的字符串转成真类型，校验时一次报全所有问题。",
  requires: [],
  files: [PY_TYPES],
  hints: [
    "bool 是 int 的子类：isinstance(True, int) 是 True。转整数前必须先挡 bool，否则 True 会静悄悄变成 1。",
    "bool(\"false\") 是 True（非空字符串都真）。字符串转布尔必须查白名单，不能直接 bool()。",
    "dataclass 写 `properties: dict = {}` 会在类定义时就抛 ValueError，必须用 field(default_factory=dict)。",
    "校验要在第一个错误处继续往下走，把问题收集起来一起报 —— 否则用户要改 N 次、付 N 次模型调用费。",
  ],
  goals: [
    {
      text: "coerce 能把字符串转成数字，且不会被 bool 蒙混过去",
      async test(ctx) {
        await ctx.py(
          PY_TYPES,
          [
            `eq(mod.coerce("3", "integer"), 3, '字符串 "3" 应该转成整数 3')`,
            `eq(mod.coerce(" 42 ", "integer"), 42, "两侧有空格也要能转")`,
            `eq(mod.coerce("3.5", "number"), 3.5, '"3.5" 应该转成浮点 3.5')`,
            `raises(lambda: mod.coerce(True, "integer"), ValueError,`,
            `       "True 是 bool，而 bool 是 int 的子类 —— 必须显式挡住。否则 True 会静悄悄变成 1，` +
              `看起来完全正常，但下游拿到的是一个语义错误的值")`,
          ].join("\n"),
        );
      },
    },
    {
      text: 'coerce("false", "boolean") 必须是 False，不能是 True',
      async test(ctx) {
        await ctx.py(
          PY_TYPES,
          [
            `ok(mod.coerce("false", "boolean") is False,`,
            `   '"false" 必须是 False。注意 bool("false") 是 True —— 非空字符串都真，这是最经典的 Python 坑')`,
            `ok(mod.coerce("0", "boolean") is False, '"0" 必须是 False')`,
            `ok(mod.coerce("yes", "boolean") is True, '"yes" 应该是 True')`,
            `ok(mod.coerce("TRUE", "boolean") is True, "大小写不敏感")`,
            `ok(mod.coerce(0, "boolean") is False, "整数 0 转布尔是 False")`,
            `ok(mod.coerce(True, "boolean") is True, "本来就是布尔，原样返回")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "转不了的时候抛 ValueError，而不是返回 None",
      async test(ctx) {
        await ctx.py(
          PY_TYPES,
          [
            `bad_cases = [("abc", "integer"), ("3.5", "integer"), ("maybe", "boolean"), ("", "number")]`,
            `for value, target in bad_cases:`,
            `    try:`,
            `        got = mod.coerce(value, target)`,
            `    except ValueError:`,
            `        continue`,
            `    raise AssertionError(`,
            `        "coerce(%r, %r) 应该抛 ValueError，实际返回了 %r。返回 None 会让「参数没给」和「参数给错了」"`,
            `        "变成同一个现象 —— 线上你只能看到「工具没被调用」，查不出为什么" % (value, target, got))`,
            `raises(lambda: mod.coerce(3, "datetime"), ValueError, "未知类型要抛 ValueError")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "build_spec 缺字段时把所有缺失字段都列出来",
      async test(ctx) {
        await ctx.py(
          PY_TYPES,
          [
            `err = raises(lambda: mod.build_spec({"name": "run_sql"}), ValueError,`,
            `             "缺 description 和 properties 必须报错")`,
            `msg = str(err)`,
            `ok("description" in msg, "要把缺失的 description 列出来，实际：" + msg)`,
            `ok("properties" in msg, "要把缺失的 properties 列出来，实际：" + msg)`,
            `raw = {"name": "t", "description": "d", "properties": {"a": {"type": "string"}}, "required": "a"}`,
            `try:`,
            `    spec = mod.build_spec(raw)`,
            `except ValueError:`,
            `    pass  # 直接拒绝字符串形式的 required 也可以`,
            `else:`,
            `    ok(tuple(spec.required) == ("a",),`,
            `       "required 写成字符串时不能逐字符拆开，实际得到 %r —— 把字符串当可迭代对象是 Python 里` +
              `最高频的事故之一（'abc' 会被拆成 'a','b','c'）" % (tuple(spec.required),))`,
          ].join("\n"),
        );
      },
    },
    {
      text: "to_schema 结构正确，required 是工具级数组",
      async test(ctx) {
        await ctx.py(
          PY_TYPES,
          [
            `spec = mod.build_spec({`,
            `    "name": "run_sql",`,
            `    "description": "执行只读 SQL",`,
            `    "properties": {`,
            `        "sql": {"type": "string"},`,
            `        "limit": {"type": "integer", "minimum": 1, "maximum": 100},`,
            `    },`,
            `    "required": ["sql"],`,
            `})`,
            `schema = spec.to_schema()`,
            `eq(schema.get("type"), "function", "顶层 type 必须是 function")`,
            `fn = schema.get("function") or {}`,
            `eq(fn.get("name"), "run_sql", "function.name 要透传")`,
            `params = fn.get("parameters") or {}`,
            `eq(params.get("type"), "object", "parameters.type 必须是 object")`,
            `ok(isinstance(params.get("required"), list),`,
            `   "required 必须是**工具级**的一个数组，不是每个参数各带一个 required: true")`,
            `eq(sorted(params.get("required") or []), ["sql"], "required 里应该只有 sql")`,
            `ok(isinstance(params.get("properties"), dict) and "limit" in params["properties"],`,
            `   "properties 要包含所有参数，实际：" + repr(params.get("properties")))`,
          ].join("\n"),
        );
      },
    },
    {
      text: "validate 一次报全所有问题，并把合法参数转换好",
      async test(ctx) {
        await ctx.py(
          PY_TYPES,
          [
            `spec = mod.ToolSpec(`,
            `    name="run_sql",`,
            `    description="执行只读 SQL",`,
            `    properties={"sql": {"type": "string"}, "limit": {"type": "integer", "minimum": 1, "maximum": 100}},`,
            `    required=("sql",),`,
            `)`,
            `try:`,
            `    spec.validate({"limit": "abc", "extra": 1})`,
            `except ValueError as exc:`,
            `    msg = str(exc)`,
            `    ok("sql" in msg, "缺少必填参数 sql 要报出来，实际：" + msg)`,
            `    ok("limit" in msg, "limit 转不了整数要报出来，实际：" + msg)`,
            `    ok("extra" in msg, "未知参数 extra 要报出来，实际：" + msg)`,
            `else:`,
            `    raise AssertionError("三个问题同时存在时必须抛 ValueError，并且一次全报出来")`,
            `try:`,
            `    spec.validate({"sql": "select 1", "limit": 500})`,
            `except ValueError as exc:`,
            `    ok("limit" in str(exc), "limit=500 超过 maximum=100 必须报错，实际：" + str(exc))`,
            `else:`,
            `    raise AssertionError("limit=500 超过 maximum=100 必须报错")`,
            `out = spec.validate({"sql": "select 1", "limit": "10"})`,
            `eq(out.get("sql"), "select 1", "合法参数要原样保留")`,
            `eq(out.get("limit"), 10, '"10" 要转成整数 10，不能把字符串直接透传给数据库')`,
          ].join("\n"),
        );
      },
    },
    {
      text: "ToolSpec 是 frozen，且两个实例不共享同一个 dict",
      async test(ctx) {
        await ctx.py(
          PY_TYPES,
          [
            `a = mod.ToolSpec(name="a", description="d")`,
            `b = mod.ToolSpec(name="b", description="d")`,
            `ok(a.properties is not b.properties,`,
            `   "两个实例的 properties 不能是同一个 dict —— 改一个会污染另一个。要用 field(default_factory=dict)")`,
            `raises(lambda: setattr(a, "name", "changed"), Exception,`,
            `       "ToolSpec 应该是 frozen 的：校验过的契约被下游偷偷改掉，是很难查的事故")`,
          ].join("\n"),
        );
      },
    },
  ],
};

const z6n2: CheckDefinition = {
  id: "z6-n2",
  node: "agent/py/p2-async",
  zone: 6,
  kind: "exercise",
  xp: 70,
  title: "asyncio 并发、超时与限流（Python）",
  brief:
    "写一个批量执行器：真的并发（总耗时接近最慢那项）、但并发数有上限、单条超时或异常必须被隔离。asyncio 的坑在于「看起来并发了其实没有」和「一个抛错全崩」。",
  requires: ["z6-n1"],
  files: [PY_ASYNC],
  hints: [
    "asyncio.gather 默认是「一个抛错全崩」。要么 return_exceptions=True，要么在每条任务内部 try/except —— 后者更好，因为能给每条错误附上位置。",
    "Semaphore 要在**任务内部** async with，不是在 gather 外面抢。写在外面等于没限流。",
    "asyncio.wait_for 在 3.11+ 抛的是内置 TimeoutError（asyncio.TimeoutError 已是它的别名）。",
    "结果列表要预先分配好长度再按下标写，不能 append —— 那样顺序就变成「完成顺序」了。",
  ],
  goals: [
    {
      text: "结果顺序与输入一致（不是完成顺序）",
      async test(ctx) {
        await ctx.py(
          PY_ASYNC,
          [
            `import asyncio`,
            `async def main():`,
            `    async def fn(x):`,
            `        # 故意让第 1 项最慢：如果按完成顺序收集，结果会被倒过来`,
            `        await asyncio.sleep(0.01 * (5 - x))`,
            `        return x * 10`,
            `    out = await mod.fetch_all([1, 2, 3], fn, concurrency=3, timeout=2)`,
            `    eq(len(out), 3, "结果数量要与输入一致")`,
            `    for index, item in enumerate([1, 2, 3]):`,
            `        row = out[index]`,
            `        ok(isinstance(row, dict), "每项结果应该是 dict，实际 %r" % (row,))`,
            `        ok(row.get("ok") is True, "第 %d 项应该成功，实际 %r" % (index, row))`,
            `        eq(row.get("value"), item * 10,`,
            `           "第 %d 项的结果放错位置了 —— 顺序必须与输入一致。调用方按下标取值，顺序错了就是静默的数据错位" % index)`,
            `asyncio.run(main())`,
          ].join("\n"),
        );
      },
    },
    {
      text: "并发上限被尊重，而且真的并发了",
      async test(ctx) {
        await ctx.py(
          PY_ASYNC,
          [
            `import asyncio`,
            `async def main():`,
            `    state = {"inflight": 0, "peak": 0}`,
            `    async def fn(x):`,
            `        state["inflight"] += 1`,
            `        state["peak"] = max(state["peak"], state["inflight"])`,
            `        try:`,
            `            await asyncio.sleep(0.05)`,
            `            return x`,
            `        finally:`,
            `            state["inflight"] -= 1`,
            `    out = await mod.fetch_all(list(range(8)), fn, concurrency=2, timeout=3)`,
            `    eq(len(out), 8, "8 项都要有结果")`,
            `    ok(all(r.get("ok") for r in out), "全部应该成功")`,
            `    ok(state["peak"] <= 2,`,
            `       "并发上限被突破了：同时最多 %d 个在跑，限制是 2。Semaphore 必须在任务内部 acquire —— ` +
              `放在 gather 外面拿等于把整批串行化，放在外面不放等于没限流" % state["peak"])`,
            `    ok(state["peak"] >= 2,`,
            `       "同时只有 %d 个在跑，说明根本没有并发（8 项各 50ms，串行要 400ms）" % state["peak"])`,
            `asyncio.run(main())`,
          ].join("\n"),
        );
      },
    },
    {
      text: "单条超时被隔离成 error，其他项照常完成",
      async test(ctx) {
        await ctx.py(
          PY_ASYNC,
          [
            `import asyncio`,
            `async def main():`,
            `    async def fn(x):`,
            `        if x == "slow":`,
            `            await asyncio.sleep(1.0)`,
            `            return "never"`,
            `        return "fast-" + str(x)`,
            `    out = await mod.fetch_all(["a", "slow", "b"], fn, concurrency=3, timeout=0.2)`,
            `    eq(len(out), 3, "超时的那项也要在结果里占位，不能少一条 —— 少一条会让后面全部错位")`,
            `    ok(out[0].get("ok") is True, "第 1 项应该成功，实际 %r" % (out[0],))`,
            `    ok(out[1].get("ok") is False, "第 2 项必须被标成失败（超时），实际 %r" % (out[1],))`,
            `    ok(out[1].get("error"), "超时要给出 error 说明，实际 %r" % (out[1],))`,
            `    ok(out[2].get("ok") is True and out[2].get("value") == "fast-b",`,
            `       "一条超时不能影响其他项，实际 %r" % (out[2],))`,
            `asyncio.run(main())`,
          ].join("\n"),
        );
      },
    },
    {
      text: "单条异常被隔离，且原因可读",
      async test(ctx) {
        await ctx.py(
          PY_ASYNC,
          [
            `import asyncio`,
            `async def main():`,
            `    async def fn(x):`,
            `        if x == 2:`,
            `            raise RuntimeError("上游炸了")`,
            `        return x`,
            `    out = await mod.fetch_all([1, 2, 3], fn, concurrency=3, timeout=2)`,
            `    ok(out[1].get("ok") is False, "第 2 项抛异常必须标失败，实际 %r" % (out[1],))`,
            `    ok("上游炸了" in str(out[1].get("error", "")),`,
            `       "error 里要带原始异常信息，实际 %r —— 只说「出错了」等于没报错，排查时毫无线索" % (out[1],))`,
            `    ok(out[0].get("ok") is True and out[2].get("ok") is True,`,
            `       "一条炸不能影响其他项（gather 默认行为是一个抛错全崩），实际 %r" % (out,))`,
            `asyncio.run(main())`,
          ].join("\n"),
        );
      },
    },
    {
      text: "总耗时接近最慢的那一项，而不是所有项相加",
      async test(ctx) {
        await ctx.py(
          PY_ASYNC,
          [
            `import asyncio`,
            `import time`,
            `async def main():`,
            `    async def fn(x):`,
            `        await asyncio.sleep(0.1)`,
            `        return x`,
            `    started = time.monotonic()`,
            `    out = await mod.fetch_all([1, 2, 3, 4], fn, concurrency=4, timeout=3)`,
            `    elapsed = (time.monotonic() - started) * 1000`,
            `    ok(all(r.get("ok") for r in out), "4 项都该成功")`,
            `    ok(elapsed < 280,`,
            `       "4 项各 100ms、并发上限 4，总耗时应该接近 100~150ms，实际 %.0fms —— 说明实际上是串行的" % elapsed)`,
            `    ok(elapsed >= 90, "总耗时 %.0fms 比单项还短，结果不可信" % elapsed)`,
            `asyncio.run(main())`,
          ].join("\n"),
        );
      },
    },
    {
      text: "空列表直接返回空列表；concurrency=1 时严格串行",
      async test(ctx) {
        await ctx.py(
          PY_ASYNC,
          [
            `import asyncio`,
            `async def main():`,
            `    eq(await mod.fetch_all([], lambda x: None, concurrency=2, timeout=1), [],`,
            `       "空列表要直接返回空列表，不能因为创建信号量或 gather 空参数就报错")`,
            `    state = {"inflight": 0, "peak": 0}`,
            `    async def fn(x):`,
            `        state["inflight"] += 1`,
            `        state["peak"] = max(state["peak"], state["inflight"])`,
            `        try:`,
            `            await asyncio.sleep(0.02)`,
            `            return x`,
            `        finally:`,
            `            state["inflight"] -= 1`,
            `    out = await mod.fetch_all([1, 2, 3], fn, concurrency=1, timeout=2)`,
            `    ok(all(r.get("ok") for r in out), "concurrency=1 时也要全部成功")`,
            `    eq(state["peak"], 1, "concurrency=1 必须严格串行，实际同时有 %d 个在跑" % state["peak"])`,
            `asyncio.run(main())`,
          ].join("\n"),
        );
      },
    },
  ],
};

const z6n3: CheckDefinition = {
  id: "z6-n3",
  node: "agent/py/p3-rag",
  zone: 6,
  kind: "exercise",
  xp: 70,
  title: "用标准库做检索与引用（Python）",
  brief:
    "不装任何依赖做 RAG：哈希向量 + 余弦 + 引用。重点不是算法，是两件事——向量必须归一化，没有依据时必须说不知道。",
  requires: ["z6-n2"],
  files: [PY_RAG],
  hints: [
    "内置 hash() 跨进程不稳定（CPython 默认给字符串哈希加了随机盐）。持久化索引必须用 hashlib / zlib.crc32，否则今天建好的库明天就检索不到。",
    "中文没有空格，不能 split()。按字切或按 bigram 切，零依赖且够用。",
    "归一化要在存进去之前做。存原始向量的话，长文档模长更大，余弦会系统性偏向长文档。",
    "search 里分数为 0 的必须丢掉。留着它等于给每个查询都配一堆不相关引用，用户会以为你在编。",
  ],
  goals: [
    {
      text: "embed 输出做了 L2 归一化，空文本不崩",
      async test(ctx) {
        await ctx.py(
          PY_RAG,
          [
            `import math`,
            `vec = mod.embed("红烧肉的做法很简单")`,
            `eq(len(vec), mod.DEFAULT_DIM, "向量长度应该等于 DEFAULT_DIM")`,
            `norm = math.sqrt(sum(v * v for v in vec))`,
            `ok(abs(norm - 1.0) < 1e-9,`,
            `   "L2 范数必须是 1，实际 %.12f —— 不归一化的话长文档模长更大，余弦相似度会系统性地偏向长文档" % norm)`,
            `zero = mod.embed("")`,
            `eq(math.sqrt(sum(v * v for v in zero)), 0.0, "空文本要返回零向量，不能除零崩溃")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "同一文本在两个独立进程里向量完全相同（不能用内置 hash）",
      async test(ctx) {
        const probe = `log(list(mod.embed("红烧肉的做法")))`;
        // 用两个不同的哈希种子跑两次。内置 hash() 会跟着种子变，确定性摘要不会。
        const first = await ctx.py(PY_RAG, probe, { env: { PYTHONHASHSEED: "0" } });
        const second = await ctx.py(PY_RAG, probe, { env: { PYTHONHASHSEED: "12345" } });

        expect.ok(first.logs.length > 0 && second.logs.length > 0, "探针没有回传向量");
        expect.deepEqual(
          first.logs[0],
          second.logs[0],
          "同一段文字在两个独立进程里必须得到**完全相同**的向量。不一致说明用了内置 hash() —— " +
            "CPython 给字符串哈希加了随机盐（PYTHONHASHSEED），索引存下来明天就跑不对了。改用 hashlib 或 zlib.crc32。",
        );
      },
    },
    {
      text: "cosine 自比为 1、正交为 0、零向量不崩",
      async test(ctx) {
        await ctx.py(
          PY_RAG,
          [
            `a = mod.embed("苹果 香蕉")`,
            `b = mod.embed("苹果 香蕉")`,
            `ok(abs(mod.cosine(a, b) - 1.0) < 1e-9, "自己和自己应该是 1，实际 %.12f" % mod.cosine(a, b))`,
            `eq(mod.cosine([1.0, 0.0], [0.0, 1.0]), 0.0, "正交向量余弦是 0")`,
            `eq(mod.cosine([0.0, 0.0], [1.0, 0.0]), 0.0, "零向量不能除零，应该返回 0")`,
          ].join("\n"),
        );
      },
    },
    {
      text: "search 让精确术语命中排第一，且不返回 0 分条目",
      async test(ctx) {
        await ctx.py(
          PY_RAG,
          [
            `docs = {`,
            `    "d1": "红烧肉要小火慢炖两个小时，中途不要开盖。",`,
            `    "d2": "把项目依赖升级到最新版本，然后跑测试。",`,
            `    "d3": "炖肉的时候加一点冰糖可以让颜色更亮。",`,
            `}`,
            `index = mod.build_index(docs)`,
            `hits = mod.search(index, "红烧肉", top_k=3)`,
            `ok(len(hits) >= 1, "至少应该命中一条，实际 %r" % (hits,))`,
            `ids = [h[0] if isinstance(h, (tuple, list)) else h.get("id") for h in hits]`,
            `scores = [h[1] if isinstance(h, (tuple, list)) else h.get("score") for h in hits]`,
            `eq(ids[0], "d1", "「红烧肉」应该让 d1 排第一，实际顺序 %r" % (ids,))`,
            `ok(all(s > 0 for s in scores),`,
            `   "分数为 0 的条目不该出现在结果里，实际 %r —— 留着它等于给每个查询都配一堆不相关引用" % (scores,))`,
          ].join("\n"),
        );
      },
    },
    {
      text: "没有依据时说不知道，绝不拿不相关文档充数",
      async test(ctx) {
        await ctx.py(
          PY_RAG,
          [
            `docs = {`,
            `    "d1": "红烧肉要小火慢炖两个小时。",`,
            `    "d2": "Git 提交前记得先跑一遍单元测试。",`,
            `}`,
            `index = mod.build_index(docs)`,
            `res = mod.answer(index, "量子计算机的退相干时间", threshold=0.3)`,
            `ok(isinstance(res, dict), "answer 要返回 dict，实际 %r" % (res,))`,
            `ok(res.get("grounded") is False,`,
            `   "资料里没有相关内容时 grounded 必须是 False，实际 %r —— 「有依据才答」是这一关的全部意义" % (res.get("grounded"),))`,
            `eq(res.get("citations"), [], "没依据时 citations 必须是空列表，不能拿不相关文档充数")`,
            `text = str(res.get("answer", ""))`,
            `ok(text != "", "answer 不能是空字符串，要明说不知道")`,
            `ok(("没有" in text) or ("不知道" in text) or ("没找到" in text) or ("无法" in text),`,
            `   "answer 要明说不知道，实际内容：%r" % (text,))`,
          ].join("\n"),
        );
      },
    },
    {
      text: "有依据时引用必须是原文片段，能核对",
      async test(ctx) {
        await ctx.py(
          PY_RAG,
          [
            `docs = {`,
            `    "cook-1": "红烧肉要小火慢炖两个小时，中途不要开盖。",`,
            `    "cook-2": "炖肉时加冰糖可以让颜色更亮。",`,
            `    "git-1": "提交前先跑一遍单元测试。",`,
            `}`,
            `index = mod.build_index(docs)`,
            `res = mod.answer(index, "红烧肉要炖多久", threshold=0.2, top_k=2)`,
            `ok(res.get("grounded") is True, "有明显依据时必须 grounded=True，实际 %r" % (res,))`,
            `cits = res.get("citations") or []`,
            `ok(isinstance(cits, list) and len(cits) >= 1, "要有至少一条引用，实际 %r" % (cits,))`,
            `first = cits[0]`,
            `ok(isinstance(first, dict), "引用条目应该是 dict，实际 %r" % (first,))`,
            `eq(first.get("id"), "cook-1", "最相关的应该是 cook-1，实际 %r" % (first.get("id"),))`,
            `quote = first.get("quote") or ""`,
            `ok(quote and quote in docs["cook-1"],`,
            `   "quote 必须是**原文片段**，能直接在源文档里找到。转述过的引用没法核对，等于没有引用。实际：%r" % (quote,))`,
          ].join("\n"),
        );
      },
    },
  ],
};

export const defs: CheckDefinition[] = [z6n1, z6n2, z6n3];
