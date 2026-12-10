# -*- coding: utf-8 -*-
"""
z6-n3 · 用标准库做检索与引用（Python）

目标：不装任何依赖做一遍 RAG 的检索段。向量用哈希技巧生成，相似度用余弦，
引用靠原文片段。目的是让你看清「检索」没有魔法：就是分桶 + 算夹角。

验收点（`npm run check z6-n3`）：
  1. embed 输出做了 L2 归一化，空文本不崩
  2. 同一文本在两个独立进程里向量完全相同（不能用内置 hash）
  3. cosine 自比为 1、正交为 0、零向量不崩
  4. search 让精确术语命中排第一，且不返回 0 分条目
  5. 没有依据时说不知道，绝不拿不相关文档充数
  6. 有依据时引用必须是原文片段，能核对

四个必须知道的坑：
  - **内置 hash() 跨进程不稳定**。CPython 默认给字符串哈希加了随机盐
    （PYTHONHASHSEED），同一段文字在两次运行里落到不同的桶，索引就废了。
    持久化索引必须用 hashlib / zlib.crc32 这类确定性摘要。
  - 中文没有空格，不能 split()。按字切（或 bigram）零依赖且够用。
  - 归一化必须在**存进去之前**做。存原始向量的话长文档模长更大，
    余弦会系统性地偏向长文档 —— 这是最经典的「检索结果总是那几篇长文」的成因。
  - search 里分数为 0 的必须丢掉。留着它等于给每个查询都配一堆不相关引用，
    用户会以为你在编。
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
