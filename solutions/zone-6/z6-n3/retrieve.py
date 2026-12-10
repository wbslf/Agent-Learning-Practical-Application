# -*- coding: utf-8 -*-
"""
z6-n3 · 用标准库做检索与引用（Python）

参考实现。

不装任何依赖：向量用哈希技巧生成，相似度用余弦，引用靠原文片段。
目的是让你看清"检索"这件事的本质 —— 它没有魔法，就是分桶 + 算角度。

Python 特有的坑：
  1. **内置 hash() 跨进程不稳定**。CPython 默认给 str 的哈希加了随机盐
     （PYTHONHASHSEED），所以同一段文字在两次运行里会落到不同的桶，
     向量完全不同、检索结果飘。持久化的索引绝不能用内置 hash()。
     正确做法是 hashlib / zlib.crc32 这类确定性摘要。
  2. 中文没有空格，不能 split()。真实项目要上分词器，但"按字切"已经能让
     绝大多数关键词命中，而且零依赖 —— 先跑通再优化。
  3. 归一化必须在**存进去之前**做。存了未归一化的向量，后面每次算余弦都要
     重新求模长，既慢又容易出现"忘了归一化所以长文档总是赢"的经典 bug。
"""
import hashlib
import math
import re

_CJK = re.compile(r"[\u4e00-\u9fa5]")
_WORD = re.compile(r"[a-z0-9_]+")

DEFAULT_DIM = 1024


def tokenize(text):
    """切词。英文/数字按词切，中文按字切。

    先 lower() 再切 —— 要不然 "HTTP" 和 "http" 会变成两个无关的词。
    """
    text = (text or "").lower()
    return _WORD.findall(text) + _CJK.findall(text)


def embed(text, dim=DEFAULT_DIM):
    """把一个词序列打成定长向量，并做 L2 归一化。

    用摘要而不是内置 hash()：内置 hash() 每个进程的种子不同，
    今天建好的索引明天就检索不到了。
    """
    vec = [0.0] * dim
    for token in tokenize(text):
        digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
        slot = int.from_bytes(digest, "big") % dim
        vec[slot] += 1.0

    norm = math.sqrt(sum(value * value for value in vec))
    if norm == 0.0:
        # 空文本：返回零向量，别除零崩溃
        return vec
    return [value / norm for value in vec]


def cosine(left, right):
    """余弦相似度。范围 [-1, 1]，两边都归一化时就是点积。"""
    if len(left) != len(right):
        raise ValueError("维度不同：%d vs %d" % (len(left), len(right)))

    dot = 0.0
    norm_left = 0.0
    norm_right = 0.0
    for a, b in zip(left, right):
        dot += a * b
        norm_left += a * a
        norm_right += b * b

    if norm_left <= 0.0 or norm_right <= 0.0:
        return 0.0
    return dot / (math.sqrt(norm_left) * math.sqrt(norm_right))


def build_index(docs, dim=DEFAULT_DIM):
    """docs: {id: 文本} → {id: {"text": 原文, "vector": 归一化向量}}"""
    return {
        doc_id: {"text": text, "vector": embed(text, dim)}
        for doc_id, text in docs.items()
    }


def search(index, query, top_k=3, dim=DEFAULT_DIM):
    """返回 [(id, score)]，按分数从高到低。分数为 0 的直接丢掉。

    0 分意味着"一个字都不重合"。把它留在结果里，等于给每个查询都配了一堆
    不相关的引用 —— 用户会以为模型在编。
    """
    query_vec = embed(query, dim)
    scored = []
    for doc_id, doc in index.items():
        score = cosine(query_vec, doc["vector"])
        if score > 0.0:
            scored.append((doc_id, score))

    # 分数相同时按 id 排，避免"结果顺序随机"这种难复现的问题
    scored.sort(key=lambda pair: (-pair[1], pair[0]))
    return scored[:top_k]


def answer(index, query, *, threshold=0.15, top_k=3, quote_len=40, dim=DEFAULT_DIM):
    """带引用的回答。没有足够依据时**必须**说不知道。

    threshold 不是可选装饰：它是"宁可说不知道，也不许编"的开关。
    低于阈值还硬答，就是幻觉。
    """
    hits = [
        (doc_id, score)
        for doc_id, score in search(index, query, top_k, dim)
        if score >= threshold
    ]

    if not hits:
        return {
            "answer": "资料里没有相关内容，我不知道。",
            "citations": [],
            "grounded": False,
        }

    citations = []
    for doc_id, score in hits:
        text = index[doc_id]["text"]
        citations.append(
            {
                "id": doc_id,
                "score": round(score, 4),
                # 引用必须是原文片段。转述过的"引用"没法核对，等于没有引用。
                "quote": text[:quote_len],
            }
        )

    best = citations[0]
    return {
        "answer": "根据《%s》：%s" % (best["id"], best["quote"]),
        "citations": citations,
        "grounded": True,
    }
