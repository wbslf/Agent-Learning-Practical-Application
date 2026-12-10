# -*- coding: utf-8 -*-
"""
z6-n3 · 用标准库做检索与引用（Python）

══════════════════════════════════════════════════════════════════
【这一关在做什么，用大白话说】

z3-n2 你在 TypeScript 里做过向量检索。这一关用 Python 标准库重做一遍，
**且不装任何依赖**（不用 numpy、不用 sklearn）。

为什么要重做：Python 这边有一个 TS 完全没有的坑 ——
**内置的 hash() 每次运行结果都不一样。** 这不是 bug，是设计
（防止有人用哈希做拒绝服务攻击）。但如果你拿它做索引，
今天建好的库明天就检索不对了，而且现象是"有时候能搜到有时候搜不到"。

除掉这个坑，其他都一样：分桶 + 算夹角 + 归一化。

══════════════════════════════════════════════════════════════════
【先认识本文件里出现的每个陌生名字】

  ⚠️ 内置 hash() 跨进程不稳定
                        CPython 默认给字符串哈希加了随机盐（PYTHONHASHSEED）。
                        同一段文字在两次运行里落到不同的桶。
                        持久化索引必须用 hashlib / zlib.crc32 这类**确定性摘要**。
                        （GLOSSARY 第 7 类 · asyncio 三坑旁边那条）
                        本关第 2 条验收会用两个不同的哈希种子跑两次来检测这件事。

  hashlib             Python 的摘要库（md5/sha256/blake2b…）。
                        "摘要"就是"给定同样输入，永远得到同样输出的一串字节"。
                        这里用 blake2b，取 8 字节，转成整数当哈希用。

  ⚠️ 中文没法 split()  中文句子没有空格。split() 会把整句当一个词。
                        零依赖的做法是按字切，或者按 bigram（相邻两字）切。
                        （和 z3-n2 的 2-gram 是同一个思路）

  L2 归一化            把向量长度调整成 1。（z3-n2 详细讲过原因）
                        ⚠️ 必须在**存进去之前**做。存原始向量的话长文档模长更大，
                        余弦会系统性地偏向长文档 —— 这就是"检索结果总是那几篇长文"的成因。

  cosine / 余弦        （z3-n2 讲过）归一化之后就是点积。

  ⚠️ 分数为 0 要丢掉  留着它等于给每个查询都配一堆不相关引用。
                        用户看到"参考资料：[3 篇]" 点开全是无关的，会认为你在编。

  grounded / 有依据     （z3-n3 讲过）资料里没有就说没有。

  quote / 引用片段      必须是**原文子串**，能直接在源文档里 find 到。
                        转述过的引用没法核对，等于没有引用。

  threshold / 阈值      相关度分数线。低于它就算"没找到"。

  DEFAULT_DIM         向量维度。本关用 1024（维度太低容易哈希碰撞出假命中）。

══════════════════════════════════════════════════════════════════
【验收点】（`npm run check z6-n3`）
  1. embed 输出做了 L2 归一化，空文本不崩
  2. 同一文本在两个独立进程里向量完全相同（不能用内置 hash）
  3. cosine 自比为 1、正交为 0、零向量不崩
  4. search 让精确术语命中排第一，且不返回 0 分条目
  5. 没有依据时说不知道，绝不拿不相关文档充数
  6. 有依据时引用必须是原文片段，能核对

══════════════════════════════════════════════════════════════════
【做完这一关你应该能回答】
  · 为什么不能直接用 hash("红烧肉") 当索引？（每次运行结果都不同）
  · 为什么"分数为 0 的条目"必须丢掉，而不是留着当"补充参考"？
  · 引用为什么必须是原文子串？（否则用户无法核对，引用的全部价值就没了）
"""
import hashlib
import math
import re

_CJK = re.compile(r"[\u4e00-\u9fa5]")
_WORD = re.compile(r"[a-z0-9_]+")

# 向量维度。定值，别改 —— 索引里所有向量必须同维。
DEFAULT_DIM = 1024


def tokenize(text):
    """切词。英文/数字按词切，中文按字切，全部转小写。"""
    # TODO 1: text 可能是 None，先兜底成 ""；lower() 之后用 _WORD 抓英文数字词、
    #         用 _CJK 抓中文字，拼成一个 list 返回
    raise NotImplementedError("还没实现 tokenize")


def embed(text):
    """把一个词序列打成定长向量，并做 L2 归一化。

    用摘要而不是内置 hash()：内置 hash() 每个进程的种子不同，
    今天建好的索引明天就检索不到了。
    """
    # TODO 2: vec = [0.0] * DEFAULT_DIM
    #         每个 token 用 hashlib 取 8 字节摘要，转成整数后 % DEFAULT_DIM 当桶号，vec[桶号] += 1.0
    #         最后求 L2 范数并逐元素相除；范数为 0（空文本）就直接返回零向量，别除零
    raise NotImplementedError("还没实现 embed")


def cosine(left, right):
    """余弦相似度。范围 [-1, 1]，两边都归一化时就是点积。"""
    # TODO 3: 维度不同要 raise ValueError；任一范数为 0 返回 0.0；否则 dot / (|a| * |b|)
    raise NotImplementedError("还没实现 cosine")


def build_index(docs):
    """docs: {id: 文本} → {id: {"text": 原文, "vector": 归一化向量}}"""
    # TODO 4: 字典推导，text 保留原文（引用要用），vector 用 embed(text)
    raise NotImplementedError("还没实现 build_index")


def search(index, query, top_k=3):
    """返回 [(id, score)]，按分数从高到低。分数为 0 的直接丢掉。

    0 分意味着「一个字都不重合」。把它留在结果里，等于给每个查询都配了
    一堆不相关的引用。分数相同时按 id 排，避免结果顺序随机。
    """
    # TODO 5: query 向量化，遍历 index 算 cosine，只留 score > 0，
    #         按 (-score, id) 排序后取前 top_k
    raise NotImplementedError("还没实现 search")


def answer(index, query, *, threshold=0.15, top_k=3, quote_len=40):
    """带引用的回答。没有足够依据时**必须**说不知道。

    返回 {"answer": str, "citations": [{"id", "score", "quote"}], "grounded": bool}

    threshold 不是可选装饰：它是「宁可说不知道，也不许编」的开关。
    """
    # TODO 6: search 之后用 score >= threshold 过滤。
    #         过滤完为空 → grounded=False、citations=[]、answer 里明说不知道。
    #         否则逐条构造 citations，quote 必须取自原文（text[:quote_len]），
    #         answer 里带上最相关那条的 id 和片段。
    raise NotImplementedError("还没实现 answer")
