# -*- coding: utf-8 -*-
"""
z6-n2 · asyncio 并发、超时与限流（Python）

══════════════════════════════════════════════════════════════════
【这一关在做什么，用大白话说】

z0-n4 你在 JS 里练过「串行 vs 并发」。这一关用 Python 的 asyncio 做同一件事，
但要求更多：除了并发，还要**限流**和**失败隔离**。

为什么限流：不加限制地并发 5000 个请求，你不是在提高性能，你是在打自己上游。
真实结果是被对方限流（429）、或者把你自己的连接池耗尽。
所以"并发"这个词在工程里永远是「有上限的并发」。

为什么失败隔离：批量任务里一条失败，不能连累其他 4999 条。
这叫「一条坏鱼不能弄腥一锅汤」，是所有跑批系统的基本要求。

══════════════════════════════════════════════════════════════════
【先认识本文件里出现的每个陌生名字】

  asyncio              Python 的"等待"机制，对应 JS 的 async/await。
                       概念一模一样：等的时候进程不傻站着，可以去做别的。
                       区别是 Python 需要 asyncio.run(main()) 显式启动一个"事件循环"，
                       JS 的主线程本身就是事件循环，不用启动。

  协程 / coroutine      async def 定义的函数。调用它不会执行，只会返回一个协程对象。
                        必须 await 它（或者交给 asyncio.run / gather）才真的跑。

  事件循环 / event loop
                        那个"谁该跑了"的调度器。（GLOSSARY 第 7 类 · asyncio 三个坑）

  ⚠️ asyncio.gather 默认「一个抛错全崩」
                        这是本关第一个坑。要么传 return_exceptions=True，
                        要么在每条任务内部自己 try/except —— 后者更好，
                        因为能给每条错误附上"是第几条出的错"。

  ⚠️ Semaphore 的位置
                        Semaphore（信号量）是"最多允许 N 个同时进行"的闸机。
                        **必须在每个任务内部 async with**。
                        写在 gather 外面 = 一次只放一个进去 = 整批串行（看着像限流，其实是取消并发）。
                        压根不写 = 没有限流。

  ⚠️ asyncio.wait_for 在 3.11+ 抛内置 TimeoutError
                        asyncio.TimeoutError 现在只是它的别名。
                        所以 except 里要两个都接，或者接 TimeoutError（3.11+ 足够）。

  ⚠️ 预分配结果列表
                        必须 results = [None] * len(items)，然后按下标写。
                        不能 append —— append 的顺序是**完成顺序**，不是输入顺序，
                        调用方按下标取值就会静默拿到别人的结果。这类 bug 不报错，只是数错。

  timeout / 超时        等太久就放弃。timeout 参数的粒度是**每一条**，不是整批。

  concurrency          并发上限。默认 4 是个保守值，真实项目常按上游配额定。

  return_exceptions     让 gather 把异常当成结果返回，而不是抛出来。

══════════════════════════════════════════════════════════════════
【验收点】（`npm run check z6-n2`）
  1. 结果顺序与输入一致（不是完成顺序）
  2. 并发上限被尊重，而且真的并发了
  3. 单条超时被隔离成 error，其他项照常完成
  4. 单条异常被隔离，且原因可读
  5. 总耗时接近最慢那项，不是所有项相加
  6. 空列表返回空列表；concurrency=1 时严格串行

══════════════════════════════════════════════════════════════════
【做完这一关你应该能回答】
  · Semaphore 放在 gather 外面和放在任务内部，行为差别在哪？
  · 用 append 收集结果，什么时候会出错？（完成顺序 ≠ 输入顺序时，而且不报错）
  · concurrency=1 的语义是什么？（严格串行，等价于 for 循环里 await）
"""
import asyncio


async def fetch_all(items, fn, *, concurrency=4, timeout=5.0):
    """并发执行 fn(item)，返回与 items 等长的结果列表。

    每项结果必须是这两种形状之一：
        {"ok": True,  "value": <返回值>}
        {"ok": False, "error": "<人能看懂的原因>"}

    顺序必须与 items 一致 —— 调用方按下标取结果，顺序错了就是静默数据错位。
    """
    # TODO 1: 先处理边界：items 空 → 直接返回 []；concurrency < 1 → raise ValueError
    # TODO 2: 建 asyncio.Semaphore(concurrency) 和 results = [None] * len(items)
    # TODO 3: 写内部协程 run_one(index, item)，在**内部** async with semaphore，
    #         然后 await asyncio.wait_for(fn(item), timeout)：
    #           成功 → {"ok": True, "value": ...}
    #           超时 → {"ok": False, "error": "第 N 项超时（上限 Xs）"}
    #           其它异常 → {"ok": False, "error": "类型: 原因"}
    # TODO 4: await asyncio.gather(*(run_one(i, x) for i, x in enumerate(items)))，返回 results
    raise NotImplementedError("还没实现 fetch_all")
