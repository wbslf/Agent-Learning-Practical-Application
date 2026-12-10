# -*- coding: utf-8 -*-
"""
z6-n2 · asyncio 并发、超时与限流（Python）

参考实现。

要写的是一个"批量执行器"：给你一堆待办项和一个异步函数，要求
  - 真的并发（总耗时接近最慢的那一项，而不是所有项相加）
  - 但并发数有上限（不能一次开一万个连接把上游打挂）
  - 单条超时 / 单条异常必须被隔离，不能拖垮整批

Python 特有的坑：
  1. `asyncio.gather` 默认行为是"一个抛错全崩"。要么用 return_exceptions=True，
     要么在每条任务内部自己 try/except —— 后者更好，因为你能给每条错误附上位置。
  2. `asyncio.wait_for` 在 3.11+ 抛的是**内置** TimeoutError（asyncio.TimeoutError
     已经是它的别名）。只 catch asyncio.TimeoutError 在旧代码里能跑，但语义要对齐。
  3. Semaphore 要在**任务内部**抢，不是在 gather 外面抢。写在外面等于没限流。
"""
import asyncio


async def fetch_all(items, fn, *, concurrency=4, timeout=5.0):
    """并发执行 fn(item)，返回与 items 等长的结果列表。

    每项结果是：
      {"ok": True,  "value": <返回值>}
      {"ok": False, "error": "<人能看懂的原因>"}

    顺序必须与 items 一致 —— 调用方按下标取结果，顺序错了就是静默数据错位。
    """
    items = list(items)
    if not items:
        return []
    if concurrency < 1:
        raise ValueError("concurrency 必须 >= 1，实际 %r" % (concurrency,))

    semaphore = asyncio.Semaphore(concurrency)
    results = [None] * len(items)

    async def run_one(index, item):
        # 信号量必须在任务内部拿：放到 gather 之前拿，等于把整批串行化
        async with semaphore:
            try:
                value = await asyncio.wait_for(fn(item), timeout)
            except (asyncio.TimeoutError, TimeoutError):
                results[index] = {
                    "ok": False,
                    "error": "第 %d 项超时（上限 %ss）" % (index, timeout),
                }
            except Exception as exc:
                # 单条失败只记录，不往外抛 —— 抛出去整批都没了
                results[index] = {
                    "ok": False,
                    "error": "%s: %s" % (type(exc).__name__, exc),
                }
            else:
                results[index] = {"ok": True, "value": value}

    await asyncio.gather(*(run_one(i, item) for i, item in enumerate(items)))
    return results
