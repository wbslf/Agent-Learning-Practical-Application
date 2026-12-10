# -*- coding: utf-8 -*-
"""
z6-n2 · asyncio 并发、超时与限流（Python）

目标：写一个批量执行器。给你一堆待办项和一个异步函数，要求
  - 真的并发（总耗时接近最慢的那一项，而不是所有项相加）
  - 但并发数有上限（不能一次开一万个连接把上游打挂）
  - 单条超时 / 单条异常必须被隔离，不能拖垮整批

验收点（`npm run check z6-n2`）：
  1. 结果顺序与输入一致（不是完成顺序）
  2. 并发上限被尊重，而且真的并发了
  3. 单条超时被隔离成 error，其他项照常完成
  4. 单条异常被隔离，且原因可读
  5. 总耗时接近最慢那项，不是所有项相加
  6. 空列表返回空列表；concurrency=1 时严格串行

四个必须知道的 asyncio 坑：
  - `asyncio.gather` 默认「一个抛错全崩」。要么 return_exceptions=True，
    要么在每条任务内部自己 try/except —— 后者更好，能给每条错误附上位置。
  - Semaphore 要在**任务内部** `async with`，不是在 gather 外面抢。
    写在外面等于没限流。
  - `asyncio.wait_for` 在 3.11+ 抛的是**内置** TimeoutError
    （asyncio.TimeoutError 已经是它的别名）。
  - 结果列表要**预先分配长度再按下标写**，不能 append ——
    append 出来的顺序是「完成顺序」，不是输入顺序，数据会静默错位。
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
